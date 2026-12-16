package com.chatapp.service;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.entity.Conversation;
import com.chatapp.entity.ConversationMember;
import com.chatapp.entity.Enums.ConversationType;
import com.chatapp.entity.Enums.MemberRole;
import com.chatapp.entity.Enums.MessageType;
import com.chatapp.entity.Message;
import com.chatapp.entity.User;
import com.chatapp.exception.BadRequestException;
import com.chatapp.exception.ForbiddenException;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.ConversationMemberRepository;
import com.chatapp.repository.ConversationRepository;
import com.chatapp.repository.MessageRepository;
import com.chatapp.repository.UserRepository;
import com.chatapp.support.Events;
import com.chatapp.support.RealtimePublisher;
import com.chatapp.support.Text;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class ConversationService {
    public static final int MAX_GROUP_SIZE = 100;

    private final ConversationRepository conversations;
    private final ConversationMemberRepository members;
    private final MessageRepository messages;
    private final UserRepository users;
    private final CurrentUserService current;
    private final FriendService friends;
    private final DtoMapper mapper;
    private final MessageAssembler assembler;
    private final SystemMessages system;
    private final RealtimePublisher realtime;

    public ConversationService(ConversationRepository conversations, ConversationMemberRepository members,
                               MessageRepository messages, UserRepository users, CurrentUserService current,
                               FriendService friends, DtoMapper mapper, MessageAssembler assembler,
                               SystemMessages system, RealtimePublisher realtime) {
        this.conversations = conversations;
        this.members = members;
        this.messages = messages;
        this.users = users;
        this.current = current;
        this.friends = friends;
        this.mapper = mapper;
        this.assembler = assembler;
        this.system = system;
        this.realtime = realtime;
    }

    // ------------------------------------------------------------------ creation

    @Transactional
    public ConversationDto createPrivate(Long otherId, Authentication auth) {
        User me = current.get(auth);
        if (me.getId().equals(otherId)) throw new BadRequestException("You cannot start a conversation with yourself.");
        User other = current.byId(otherId);
        if (!friends.areFriends(me.getId(), otherId)) throw new ForbiddenException("You can only start conversations with friends.");
        String key = Math.min(me.getId(), otherId) + ":" + Math.max(me.getId(), otherId);
        Optional<Conversation> existing = conversations.findByPrivateKey(key);
        if (existing.isPresent()) return summary(existing.get().getId(), me.getId());

        Conversation created = new Conversation();
        created.setType(ConversationType.PRIVATE);
        created.setPrivateKey(key);
        created.setCreatedBy(me);
        created = conversations.save(created);
        addMember(created, me, MemberRole.MEMBER, 0L);
        addMember(created, other, MemberRole.MEMBER, 0L);
        members.flush();
        realtime.toUser(other.getUsername(), Events.CONVERSATION_UPSERTED, created.getId(), summary(created.getId(), other.getId()));
        return summary(created.getId(), me.getId());
    }

    @Transactional
    public ConversationDto createGroup(CreateGroupRequest request, Authentication auth) {
        User me = current.get(auth);
        String name = Text.trimToNull(request.name());
        if (name == null) throw new BadRequestException("Group name is required.");
        List<User> invitees = resolveInvitees(me, new LinkedHashSet<>(request.memberIds()), Set.of());
        if (invitees.isEmpty()) throw new BadRequestException("Add at least one friend to the group.");
        if (invitees.size() + 1 > MAX_GROUP_SIZE) throw new BadRequestException("Groups are limited to " + MAX_GROUP_SIZE + " members.");

        Conversation draft = new Conversation();
        draft.setType(ConversationType.GROUP);
        draft.setName(name);
        draft.setCreatedBy(me);
        Conversation group = conversations.save(draft);
        addMember(group, me, MemberRole.OWNER, 0L);
        invitees.forEach(u -> addMember(group, u, MemberRole.MEMBER, 0L));
        members.flush();

        List<String> recipients = usernames(group.getId());
        system.post(group, me, "GROUP_CREATED", Map.of("name", name), recipients);
        broadcastSummary(group.getId());
        return summary(group.getId(), me.getId());
    }

    // ------------------------------------------------------------------ queries

    @Transactional(readOnly = true)
    public List<ConversationDto> list(Authentication auth) {
        Long userId = current.get(auth).getId();
        return summaries(members.findAllForUser(userId), userId);
    }

    @Transactional(readOnly = true)
    public ConversationDto summary(Long conversationId, Long userId) {
        ConversationMember mine = members.findByConversationIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ForbiddenException("You do not have access to this conversation."));
        return summaries(List.of(mine), userId).get(0);
    }

    @Transactional(readOnly = true)
    public ConversationDetailDto detail(Long id, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireMember(id, me.getId());
        Conversation c = mine.getConversation();
        List<MemberDto> participants = members.findByConversationId(id).stream()
                .sorted(Comparator.comparing((ConversationMember m) -> m.getRole().ordinal())
                        .thenComparing(m -> m.getUser().getDisplayName(), String.CASE_INSENSITIVE_ORDER))
                .map(mapper::member).toList();
        return new ConversationDetailDto(c.getId(), c.getType(), c.getName(), c.getDescription(), c.getAvatarUrl(),
                participants, mine.getRole(), mine.isMuted(), mine.getPinnedAt() != null, c.getCreatedAt(), c.getUpdatedAt());
    }

    @Transactional(readOnly = true)
    public MessageSliceDto history(Long id, Long before, int size, Authentication auth) {
        requireMember(id, current.get(auth).getId());
        int safeSize = Math.min(100, Math.max(1, size));
        List<Message> page = new ArrayList<>(messages.findSlice(id, before, PageRequest.of(0, safeSize + 1)));
        boolean hasMore = page.size() > safeSize;
        if (hasMore) page = page.subList(0, safeSize);
        Collections.reverse(page); // oldest -> newest for rendering
        Long cursor = page.isEmpty() ? null : page.get(0).getId();
        return new MessageSliceDto(assembler.toDtos(page), hasMore, hasMore ? cursor : null);
    }

    @Transactional(readOnly = true)
    public List<MessageDto> pinned(Long id, Authentication auth) {
        requireMember(id, current.get(auth).getId());
        return assembler.toDtos(messages.findPinned(id));
    }

    @Transactional(readOnly = true)
    public List<MessageDto> media(Long id, int limit, Authentication auth) {
        requireMember(id, current.get(auth).getId());
        return assembler.toDtos(messages.findWithAttachments(id, PageRequest.of(0, Math.min(200, Math.max(1, limit)))));
    }

    // ------------------------------------------------------------------ group management

    @Transactional
    public ConversationDetailDto updateGroup(Long id, UpdateGroupRequest request, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireManager(id, me.getId());
        Conversation group = mine.getConversation();
        Map<String, Object> changes = new LinkedHashMap<>();
        if (request.name() != null) {
            String name = Text.trimToNull(request.name());
            if (name == null) throw new BadRequestException("Group name is required.");
            if (!name.equals(group.getName())) { group.setName(name); changes.put("name", name); }
        }
        if (request.description() != null) {
            group.setDescription(Text.trimToNull(request.description()));
            changes.put("description", true);
        }
        if (request.avatarUrl() != null) {
            group.setAvatarUrl(Text.trimToNull(request.avatarUrl()));
            changes.put("avatar", true);
        }
        if (!changes.isEmpty()) {
            system.post(group, me, "GROUP_UPDATED", changes, usernames(id));
            broadcastSummary(id);
        }
        return detail(id, auth);
    }

    @Transactional
    public ConversationDetailDto addMembers(Long id, AddMembersRequest request, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireManager(id, me.getId());
        Conversation group = mine.getConversation();
        Set<Long> existing = members.findByConversationId(id).stream().map(m -> m.getUser().getId()).collect(Collectors.toSet());
        List<User> invitees = resolveInvitees(me, new LinkedHashSet<>(request.userIds()), existing);
        if (invitees.isEmpty()) throw new BadRequestException("Everyone selected is already in the group.");
        if (existing.size() + invitees.size() > MAX_GROUP_SIZE) throw new BadRequestException("Groups are limited to " + MAX_GROUP_SIZE + " members.");
        Long maxId = Optional.ofNullable(messages.findMaxId(id)).orElse(0L);
        invitees.forEach(u -> addMember(group, u, MemberRole.MEMBER, maxId));
        members.flush();
        system.post(group, me, "MEMBERS_ADDED", Map.of("targets", invitees.stream().map(User::getDisplayName).toList()), usernames(id));
        broadcastSummary(id);
        return detail(id, auth);
    }

    /** Leave (when userId is the caller) or remove someone else (requires admin rights). */
    @Transactional
    public void removeMember(Long id, Long userId, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireMember(id, me.getId());
        Conversation group = mine.getConversation();
        if (!group.isGroup()) throw new BadRequestException("You cannot leave a private conversation.");
        boolean leaving = me.getId().equals(userId);
        ConversationMember target = leaving ? mine : members.findByConversationIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Member not found."));

        if (!leaving) {
            if (!mine.getRole().canManage()) throw new ForbiddenException("Only group admins can remove members.");
            if (target.getRole() == MemberRole.OWNER) throw new ForbiddenException("The group owner cannot be removed.");
            if (target.getRole() == MemberRole.ADMIN && mine.getRole() != MemberRole.OWNER)
                throw new ForbiddenException("Only the owner can remove an admin.");
        }

        String removedUsername = target.getUser().getUsername();
        String removedName = target.getUser().getDisplayName();
        boolean wasOwner = target.getRole() == MemberRole.OWNER;
        members.delete(target);
        members.flush();

        List<ConversationMember> remaining = members.findByConversationId(id);
        if (wasOwner && !remaining.isEmpty()) {
            ConversationMember heir = remaining.stream()
                    .min(Comparator.comparing((ConversationMember m) -> m.getRole() == MemberRole.ADMIN ? 0 : 1)
                            .thenComparing(ConversationMember::getJoinedAt))
                    .orElseThrow();
            heir.setRole(MemberRole.OWNER);
        }
        realtime.toUser(removedUsername, Events.CONVERSATION_REMOVED, id, Map.of("conversationId", id));
        if (!remaining.isEmpty()) {
            List<String> recipients = remaining.stream().map(m -> m.getUser().getUsername()).toList();
            system.post(group, me, leaving ? "MEMBER_LEFT" : "MEMBER_REMOVED", Map.of("targetName", removedName), recipients);
            broadcastSummary(id);
        }
    }

    @Transactional
    public ConversationDetailDto changeRole(Long id, Long userId, MemberRole role, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireMember(id, me.getId());
        if (!mine.getConversation().isGroup()) throw new BadRequestException("Roles only apply to group conversations.");
        if (mine.getRole() != MemberRole.OWNER) throw new ForbiddenException("Only the group owner can change roles.");
        if (me.getId().equals(userId)) throw new BadRequestException("Transfer ownership to someone else instead.");
        ConversationMember target = members.findByConversationIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Member not found."));
        target.setRole(role);
        if (role == MemberRole.OWNER) mine.setRole(MemberRole.ADMIN);
        system.post(mine.getConversation(), me, "ROLE_CHANGED",
                Map.of("targetName", target.getUser().getDisplayName(), "role", role.name()), usernames(id));
        broadcastSummary(id);
        return detail(id, auth);
    }

    @Transactional
    public ConversationDto updateSettings(Long id, ConversationSettingsRequest request, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireMember(id, me.getId());
        if (request.muted() != null) mine.setMuted(request.muted());
        if (request.pinned() != null) mine.setPinnedAt(request.pinned() ? Instant.now() : null);
        members.flush();
        ConversationDto dto = summary(id, me.getId());
        realtime.toUser(me.getUsername(), Events.CONVERSATION_UPSERTED, id, dto);
        return dto;
    }

    // ------------------------------------------------------------------ read state

    @Transactional
    public ReadStateDto markRead(Long id, Long messageId, Authentication auth) {
        User me = current.get(auth);
        ConversationMember mine = requireMember(id, me.getId());
        Long maxId = messages.findMaxId(id);
        if (maxId == null) return new ReadStateDto(id, me.getId(), mine.getLastReadMessageId());
        long target = messageId == null ? maxId : Math.min(messageId, maxId);
        if (target > mine.readPointer()) {
            mine.setLastReadMessageId(target);
            ReadStateDto state = new ReadStateDto(id, me.getId(), target);
            realtime.toUsers(usernames(id), Events.READ, id, state);
            return state;
        }
        return new ReadStateDto(id, me.getId(), mine.getLastReadMessageId());
    }

    // ------------------------------------------------------------------ helpers shared with MessageService

    public ConversationMember requireMember(Long conversationId, Long userId) {
        return members.findByConversationIdAndUserId(conversationId, userId).orElseThrow(() -> {
            if (!conversations.existsById(conversationId)) return new ResourceNotFoundException("Conversation not found.");
            return new ForbiddenException("You do not have access to this conversation.");
        });
    }

    public List<String> usernames(Long conversationId) {
        return members.findByConversationId(conversationId).stream().map(m -> m.getUser().getUsername()).toList();
    }

    /** Sends each member their personalised summary (unread count, role and pin state differ per member). */
    public void broadcastSummary(Long conversationId) {
        members.flush();
        for (ConversationMember m : members.findByConversationId(conversationId)) {
            realtime.toUser(m.getUser().getUsername(), Events.CONVERSATION_UPSERTED, conversationId,
                    summary(conversationId, m.getUser().getId()));
        }
    }

    private ConversationMember requireManager(Long id, Long userId) {
        ConversationMember mine = requireMember(id, userId);
        if (!mine.getConversation().isGroup()) throw new BadRequestException("This action is only available in groups.");
        if (!mine.getRole().canManage()) throw new ForbiddenException("Only group admins can do that.");
        return mine;
    }

    private void addMember(Conversation conversation, User user, MemberRole role, Long lastRead) {
        ConversationMember member = new ConversationMember();
        member.setConversation(conversation);
        member.setUser(user);
        member.setRole(role);
        member.setLastReadMessageId(lastRead);
        members.save(member);
    }

    private List<User> resolveInvitees(User me, Set<Long> requested, Set<Long> exclude) {
        requested.remove(me.getId());
        requested.removeAll(exclude);
        if (requested.isEmpty()) return List.of();
        Set<Long> myFriends = friends.friendIds(me.getId());
        List<Long> notFriends = requested.stream().filter(id -> !myFriends.contains(id)).toList();
        if (!notFriends.isEmpty()) throw new ForbiddenException("You can only add friends to a group.");
        List<User> found = users.findByIdIn(requested);
        if (found.size() != requested.size()) throw new ResourceNotFoundException("User not found.");
        return found;
    }

    /** Builds inbox rows with a constant number of queries regardless of how many conversations exist. */
    private List<ConversationDto> summaries(List<ConversationMember> mine, Long userId) {
        if (mine.isEmpty()) return List.of();
        List<Long> ids = mine.stream().map(m -> m.getConversation().getId()).toList();
        Map<Long, List<ConversationMember>> membersByConversation = members.findWithUsersByConversationIdIn(ids).stream()
                .collect(Collectors.groupingBy(m -> m.getConversation().getId()));
        List<Message> lastMessages = messages.findLastMessages(ids);
        Map<Long, MessageDto> lastByConversation = new HashMap<>();
        assembler.toDtos(lastMessages).forEach(dto -> lastByConversation.put(dto.conversationId(), dto));
        Map<Long, Long> unread = new HashMap<>();
        for (Object[] row : messages.countUnreadByConversation(userId, MessageType.SYSTEM)) unread.put((Long) row[0], (Long) row[1]);

        List<ConversationDto> result = new ArrayList<>();
        for (ConversationMember membership : mine) {
            Conversation c = membership.getConversation();
            List<ConversationMember> participants = membersByConversation.getOrDefault(c.getId(), List.of());
            UserDto other = c.isGroup() ? null : participants.stream().map(ConversationMember::getUser)
                    .filter(u -> !u.getId().equals(userId)).findFirst().map(mapper::user).orElse(null);
            MessageDto last = lastByConversation.get(c.getId());
            result.add(new ConversationDto(c.getId(), c.getType(), c.isGroup() ? c.getName() : (other == null ? null : other.displayName()),
                    c.isGroup() ? c.getAvatarUrl() : (other == null ? null : other.avatarUrl()), other, participants.size(), last,
                    unread.getOrDefault(c.getId(), 0L), membership.isMuted(), membership.getPinnedAt() != null,
                    membership.getRole(), last != null ? last.createdAt() : c.getUpdatedAt()));
        }
        result.sort(Comparator.comparing(ConversationDto::pinned).reversed()
                .thenComparing(ConversationDto::updatedAt, Comparator.nullsLast(Comparator.reverseOrder())));
        return result;
    }
}
