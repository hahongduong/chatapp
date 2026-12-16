package com.chatapp.service;

import com.chatapp.dto.ApiDtos.UserDto;
import com.chatapp.entity.Enums.UserStatus;
import com.chatapp.entity.Friendship;
import com.chatapp.entity.User;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.FriendshipRepository;
import com.chatapp.support.Events;
import com.chatapp.support.RealtimePublisher;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class FriendService {
    private final FriendshipRepository friends;
    private final CurrentUserService current;
    private final DtoMapper mapper;
    private final RealtimePublisher realtime;

    public FriendService(FriendshipRepository friends, CurrentUserService current, DtoMapper mapper, RealtimePublisher realtime) {
        this.friends = friends;
        this.current = current;
        this.mapper = mapper;
        this.realtime = realtime;
    }

    /** Friends sorted online-first, then alphabetically. */
    @Transactional(readOnly = true)
    public List<UserDto> list(Authentication auth) {
        Long id = current.get(auth).getId();
        return friends.findAllForUser(id).stream()
                .map(f -> other(f, id))
                .sorted(Comparator.comparing((User u) -> u.getStatus() == UserStatus.ONLINE ? 0 : 1)
                        .thenComparing(User::getDisplayName, String.CASE_INSENSITIVE_ORDER))
                .map(mapper::user).toList();
    }

    @Transactional
    public void remove(Long userId, Authentication auth) {
        User me = current.get(auth);
        if (friends.deletePair(me.getId(), userId) == 0) throw new ResourceNotFoundException("Friendship not found.");
        User other = current.byId(userId);
        realtime.toUser(me.getUsername(), Events.FRIENDSHIP_CHANGED, null, Map.of("userId", userId, "friends", false));
        realtime.toUser(other.getUsername(), Events.FRIENDSHIP_CHANGED, null, Map.of("userId", me.getId(), "friends", false));
    }

    public boolean areFriends(Long a, Long b) { return !friends.findPair(a, b).isEmpty(); }

    @Transactional(readOnly = true)
    public Set<Long> friendIds(Long userId) {
        Set<Long> ids = new HashSet<>();
        for (Object[] edge : friends.findEdgesTouching(List.of(userId))) {
            Long a = (Long) edge[0], b = (Long) edge[1];
            ids.add(a.equals(userId) ? b : a);
        }
        return ids;
    }

    /** Adjacency for a set of users, computed with a single query. */
    @Transactional(readOnly = true)
    public Map<Long, Set<Long>> adjacency(Collection<Long> userIds) {
        Map<Long, Set<Long>> graph = new HashMap<>();
        if (userIds.isEmpty()) return graph;
        for (Object[] edge : friends.findEdgesTouching(userIds)) {
            Long a = (Long) edge[0], b = (Long) edge[1];
            graph.computeIfAbsent(a, k -> new HashSet<>()).add(b);
            graph.computeIfAbsent(b, k -> new HashSet<>()).add(a);
        }
        return graph;
    }

    @Transactional(readOnly = true)
    public List<String> friendUsernames(Long userId) {
        return friends.findAllForUser(userId).stream().map(f -> other(f, userId).getUsername()).toList();
    }

    private static User other(Friendship f, Long me) { return f.getUser1().getId().equals(me) ? f.getUser2() : f.getUser1(); }
}
