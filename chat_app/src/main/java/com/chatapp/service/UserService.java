package com.chatapp.service;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.entity.Enums.RequestStatus;
import com.chatapp.entity.FriendRequest;
import com.chatapp.entity.User;
import com.chatapp.exception.BadRequestException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.FriendRequestRepository;
import com.chatapp.repository.UserRepository;
import com.chatapp.support.Text;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class UserService {
    private final UserRepository users;
    private final CurrentUserService current;
    private final DtoMapper mapper;
    private final FriendService friends;
    private final FriendRequestRepository requests;
    private final PasswordEncoder encoder;

    public UserService(UserRepository users, CurrentUserService current, DtoMapper mapper, FriendService friends,
                       FriendRequestRepository requests, PasswordEncoder encoder) {
        this.users = users;
        this.current = current;
        this.mapper = mapper;
        this.friends = friends;
        this.requests = requests;
        this.encoder = encoder;
    }

    public ProfileDto me(Authentication auth) { return mapper.profile(current.get(auth)); }

    public UserDto get(Long id) { return mapper.user(current.byId(id)); }

    /**
     * Search with relationship state and mutual-friend counts. Runs a fixed number of queries
     * (users, friendship graph, pending requests) instead of several per result row.
     */
    @Transactional(readOnly = true)
    public List<SearchUserDto> search(String keyword, Authentication auth) {
        String q = Text.trimToNull(keyword);
        if (q == null) return List.of();
        User viewer = current.get(auth);
        List<User> found = users.search(viewer.getId(), Text.likeEscape(q.toLowerCase()), q, PageRequest.of(0, 30)).getContent();
        return decorate(viewer, found);
    }

    /** "People you may know": friends of friends ranked by number of mutual friends. */
    @Transactional(readOnly = true)
    public List<SearchUserDto> suggestions(Authentication auth) {
        User viewer = current.get(auth);
        Set<Long> mine = friends.friendIds(viewer.getId());
        if (mine.isEmpty()) return List.of();
        Map<Long, Set<Long>> graph = friends.adjacency(mine);
        Map<Long, Integer> score = new HashMap<>();
        for (Long friend : mine) {
            for (Long candidate : graph.getOrDefault(friend, Set.of())) {
                if (!candidate.equals(viewer.getId()) && !mine.contains(candidate)) score.merge(candidate, 1, Integer::sum);
            }
        }
        List<Long> ranked = score.entrySet().stream()
                .sorted(Map.Entry.<Long, Integer>comparingByValue().reversed()).limit(12).map(Map.Entry::getKey).toList();
        if (ranked.isEmpty()) return List.of();
        Map<Long, User> byId = new HashMap<>();
        users.findByIdIn(ranked).forEach(u -> byId.put(u.getId(), u));
        List<User> ordered = ranked.stream().map(byId::get).filter(Objects::nonNull).toList();
        return decorate(viewer, ordered).stream().filter(s -> "NONE".equals(s.friendshipStatus())).toList();
    }

    @Transactional
    public ProfileDto update(ProfileUpdateRequest request, Authentication auth) {
        User user = current.get(auth);
        user.setDisplayName(request.displayName().trim());
        user.setAvatarUrl(Text.trimToNull(request.avatarUrl()));
        user.setBio(Text.trimToNull(request.bio()));
        return mapper.profile(user);
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request, Authentication auth) {
        User user = current.get(auth);
        if (!encoder.matches(request.currentPassword(), user.getPassword()))
            throw new BadRequestException("Your current password is incorrect.");
        if (request.currentPassword().equals(request.newPassword()))
            throw new BadRequestException("Choose a password you have not used here before.");
        user.setPassword(encoder.encode(request.newPassword()));
        // JWT "iat" has second precision; truncating keeps a token issued right after this call valid.
        user.setPasswordChangedAt(Instant.now().truncatedTo(ChronoUnit.SECONDS));
    }

    private List<SearchUserDto> decorate(User viewer, List<User> people) {
        if (people.isEmpty()) return List.of();
        List<Long> ids = new ArrayList<>(people.stream().map(User::getId).toList());
        ids.add(viewer.getId());
        Map<Long, Set<Long>> graph = friends.adjacency(ids);
        Set<Long> myFriends = graph.getOrDefault(viewer.getId(), Set.of());
        Map<Long, FriendRequest> sent = new HashMap<>(), received = new HashMap<>();
        for (FriendRequest r : requests.findPendingInvolving(viewer.getId(), RequestStatus.PENDING)) {
            if (r.getSender().getId().equals(viewer.getId())) sent.put(r.getReceiver().getId(), r);
            else received.put(r.getSender().getId(), r);
        }
        return people.stream().map(user -> {
            String status = "NONE";
            Long requestId = null;
            if (myFriends.contains(user.getId())) status = "FRIENDS";
            else if (sent.containsKey(user.getId())) { status = "SENT"; requestId = sent.get(user.getId()).getId(); }
            else if (received.containsKey(user.getId())) { status = "RECEIVED"; requestId = received.get(user.getId()).getId(); }
            Set<Long> theirs = graph.getOrDefault(user.getId(), Set.of());
            int mutual = (int) theirs.stream().filter(myFriends::contains).count();
            return new SearchUserDto(user.getId(), user.getUsername(), user.getDisplayName(), user.getAvatarUrl(),
                    user.getStatus(), status, requestId, mutual);
        }).toList();
    }
}
