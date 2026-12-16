package com.chatapp.service;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.entity.*;
import com.chatapp.entity.Enums.MessageType;
import com.chatapp.exception.BadRequestException;
import com.chatapp.exception.ForbiddenException;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.repository.ConversationMemberRepository;
import com.chatapp.repository.MessageReactionRepository;
import com.chatapp.repository.MessageRepository;
import com.chatapp.repository.StoredFileRepository;
import com.chatapp.support.Events;
import com.chatapp.support.RateLimiter;
import com.chatapp.support.RealtimePublisher;
import com.chatapp.support.Text;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class MessageService {
    public static final Set<String> ALLOWED_REACTIONS = Set.of("👍", "❤️", "😂", "😮", "😢", "😡", "🙏", "🔥", "🎉", "👏");
    private static final int SEND_LIMIT = 30;
    private static final Duration SEND_WINDOW = Duration.ofSeconds(10);

    private final MessageRepository messages;
    private final MessageReactionRepository reactions;
    private final StoredFileRepository files;
    private final ConversationMemberRepository members;
    private final ConversationService conversations;
    private final FriendService friends;
    private final CurrentUserService current;
    private final MessageAssembler assembler;
    private final SystemMessages system;
    private final RealtimePublisher realtime;
    private final RateLimiter rateLimiter;

    public MessageService(MessageRepository messages, MessageReactionRepository reactions, StoredFileRepository files,
                          ConversationMemberRepository members, ConversationService conversations, FriendService friends,
                          CurrentUserService current, MessageAssembler assembler, SystemMessages system,
                          RealtimePublisher realtime, RateLimiter rateLimiter) {
        this.messages = messages;
        this.reactions = reactions;
        this.files = files;
        this.members = members;
        this.conversations = conversations;
        this.friends = friends;
        this.current = current;
        this.assembler = assembler;
        this.system = system;
        this.realtime = realtime;
        this.rateLimiter = rateLimiter;
    }

    @Transactional
    public MessageDto send(Long conversationId, SendMessageRequest request, Authentication auth) {
        User sender = current.get(auth);
        rateLimiter.acquire("send:" + sender.getId(), SEND_LIMIT, SEND_WINDOW, "You are sending messages too quickly.");
        ConversationMember membership = conversations.requireMember(conversationId, sender.getId());
        Conversation conversation = membership.getConversation();
        if (!conversation.isGroup()) {
            Long otherId = members.findByConversationId(conversationId).stream().map(m -> m.getUser().getId())
                    .filter(id -> !id.equals(sender.getId())).findFirst().orElse(null);
            if (otherId == null || !friends.areFriends(sender.getId(), otherId))
                throw new ForbiddenException("You can only message friends.");
        }

        String content = request.content() == null ? "" : request.content().trim();
        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(sender);
        message.setMessageType(MessageType.TEXT);

        if (request.attachmentId() != null) {
            StoredFile file = files.findById(request.attachmentId())
                    .orElseThrow(() -> new BadRequestException("Attachment not found."));
            if (!file.getOwner().getId().equals(sender.getId())) throw new ForbiddenException("You can only send your own uploads.");
            message.setAttachment(file);
            message.setMessageType(file.isImage() ? MessageType.IMAGE : MessageType.FILE);
        } else if (content.isEmpty()) {
            throw new BadRequestException("Message cannot be empty.");
        }
        message.setContent(content);

        if (request.replyToId() != null) {
            Message replyTo = messages.findById(request.replyToId())
                    .filter(m -> m.getConversation().getId().equals(conversationId))
                    .orElseThrow(() -> new BadRequestException("The message you replied to is not in this conversation."));
            message.setReplyTo(replyTo);
        }

        message = messages.save(message);
        conversation.setUpdatedAt(Instant.now());
        membership.setLastReadMessageId(message.getId()); // your own message is read by you

        MessageDto dto = assembler.toDto(message).withClientId(request.clientId());
        realtime.toUsers(conversations.usernames(conversationId), Events.MESSAGE_CREATED, conversationId, dto);
        return dto;
    }

    @Transactional
    public MessageDto edit(Long messageId, String content, Authentication auth) {
        User me = current.get(auth);
        Message message = load(messageId, me);
        if (!message.getSender().getId().equals(me.getId())) throw new ForbiddenException("You can only edit your own messages.");
        if (message.isDeleted() || message.getMessageType() == MessageType.SYSTEM) throw new BadRequestException("This message can no longer be edited.");
        String clean = content.trim();
        if (clean.isEmpty()) throw new BadRequestException("Message cannot be empty.");
        if (!clean.equals(message.getContent())) {
            message.setContent(clean);
            message.setEditedAt(Instant.now());
        }
        return publishUpdate(message);
    }

    @Transactional
    public MessageDto delete(Long messageId, Authentication auth) {
        User me = current.get(auth);
        Message message = load(messageId, me);
        if (message.isDeleted()) return assembler.toDto(message);
        boolean own = message.getSender().getId().equals(me.getId());
        if (!own) {
            ConversationMember mine = conversations.requireMember(message.getConversation().getId(), me.getId());
            if (!message.getConversation().isGroup() || !mine.getRole().canManage())
                throw new ForbiddenException("You can only delete your own messages.");
        }
        if (message.getMessageType() == MessageType.SYSTEM) throw new BadRequestException("System messages cannot be deleted.");
        message.setDeletedAt(Instant.now());
        message.setContent("");
        message.setAttachment(null);
        message.setPinnedAt(null);
        message.setPinnedBy(null);
        reactions.deleteByMessageId(messageId);
        return publishUpdate(message);
    }

    /** Toggles the caller's reaction: adds it if missing, removes it if present. */
    @Transactional
    public MessageDto react(Long messageId, String emoji, Authentication auth) {
        User me = current.get(auth);
        String clean = emoji.trim();
        if (!ALLOWED_REACTIONS.contains(clean)) throw new BadRequestException("Unsupported reaction.");
        Message message = load(messageId, me);
        if (message.isDeleted() || message.getMessageType() == MessageType.SYSTEM) throw new BadRequestException("You cannot react to this message.");
        reactions.findByMessageIdAndUserIdAndEmoji(messageId, me.getId(), clean).ifPresentOrElse(reactions::delete, () -> {
            MessageReaction reaction = new MessageReaction();
            reaction.setMessage(message);
            reaction.setUser(me);
            reaction.setEmoji(clean);
            reactions.save(reaction);
        });
        reactions.flush();
        return publishUpdate(message);
    }

    @Transactional
    public MessageDto setPinned(Long messageId, boolean pinned, Authentication auth) {
        User me = current.get(auth);
        Message message = load(messageId, me);
        if (message.isDeleted() || message.getMessageType() == MessageType.SYSTEM) throw new BadRequestException("This message cannot be pinned.");
        boolean changed = pinned != (message.getPinnedAt() != null);
        if (!changed) return assembler.toDto(message);
        message.setPinnedAt(pinned ? Instant.now() : null);
        message.setPinnedBy(pinned ? me : null);
        MessageDto dto = publishUpdate(message);
        String preview = message.getContent().length() > 80 ? message.getContent().substring(0, 80) + "…" : message.getContent();
        system.post(message.getConversation(), me, pinned ? "MESSAGE_PINNED" : "MESSAGE_UNPINNED",
                Map.of("messageId", messageId, "preview", preview), conversations.usernames(message.getConversation().getId()));
        return dto;
    }

    @Transactional
    public ReadStateDto markRead(Long messageId, Authentication auth) {
        User me = current.get(auth);
        Message message = load(messageId, me);
        return conversations.markRead(message.getConversation().getId(), messageId, auth);
    }

    @Transactional(readOnly = true)
    public List<MessageSearchHit> search(String query, Long conversationId, Authentication auth) {
        User me = current.get(auth);
        String q = Text.trimToNull(query);
        if (q == null || q.length() < 2) return List.of();
        if (conversationId != null) conversations.requireMember(conversationId, me.getId());
        List<Message> found = messages.search(me.getId(), conversationId, Text.likeEscape(q.toLowerCase()), MessageType.SYSTEM, PageRequest.of(0, 40));
        if (found.isEmpty()) return List.of();

        Set<Long> privateIds = found.stream().map(Message::getConversation).filter(c -> !c.isGroup()).map(Conversation::getId).collect(Collectors.toSet());
        Map<Long, String> privateNames = new HashMap<>();
        if (!privateIds.isEmpty()) {
            members.findWithUsersByConversationIdIn(privateIds).stream()
                    .filter(m -> !m.getUser().getId().equals(me.getId()))
                    .forEach(m -> privateNames.put(m.getConversation().getId(), m.getUser().getDisplayName()));
        }
        List<MessageDto> dtos = assembler.toDtos(found);
        List<MessageSearchHit> hits = new ArrayList<>();
        for (int i = 0; i < found.size(); i++) {
            Conversation c = found.get(i).getConversation();
            hits.add(new MessageSearchHit(dtos.get(i), c.getId(), c.getType(), c.isGroup() ? c.getName() : privateNames.get(c.getId())));
        }
        return hits;
    }

    /** Broadcasts typing state to the other members; nothing is persisted. */
    @Transactional(readOnly = true)
    public void typing(Long conversationId, boolean typing, Authentication auth) {
        User me = current.get(auth);
        conversations.requireMember(conversationId, me.getId());
        List<String> others = conversations.usernames(conversationId).stream().filter(u -> !u.equals(me.getUsername())).toList();
        realtime.toUsers(others, Events.TYPING, conversationId, new TypingDto(conversationId, me.getId(), me.getDisplayName(), typing));
    }

    private Message load(Long messageId, User me) {
        Message message = messages.findDetailed(messageId).orElseThrow(() -> new ResourceNotFoundException("Message not found."));
        conversations.requireMember(message.getConversation().getId(), me.getId());
        return message;
    }

    private MessageDto publishUpdate(Message message) {
        messages.flush();
        MessageDto dto = assembler.toDto(message);
        Long conversationId = message.getConversation().getId();
        realtime.toUsers(conversations.usernames(conversationId), Events.MESSAGE_UPDATED, conversationId, dto);
        return dto;
    }
}
