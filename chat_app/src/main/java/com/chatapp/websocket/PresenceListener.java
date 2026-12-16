package com.chatapp.websocket;

import com.chatapp.dto.ApiDtos.PresenceDto;
import com.chatapp.entity.Enums.UserStatus;
import com.chatapp.entity.User;
import com.chatapp.repository.ConversationMemberRepository;
import com.chatapp.repository.UserRepository;
import com.chatapp.service.FriendService;
import com.chatapp.support.Events;
import com.chatapp.support.RealtimePublisher;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.socket.messaging.SessionConnectEvent;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Tracks open STOMP sessions per user (multiple tabs/devices) and only flips presence on the
 * first connect / last disconnect. Changes are pushed to friends and conversation partners.
 */
@Component
public class PresenceListener implements CommandLineRunner {
    private final UserRepository users;
    private final ConversationMemberRepository members;
    private final FriendService friends;
    private final RealtimePublisher realtime;
    private final ConcurrentHashMap<String, AtomicInteger> sessions = new ConcurrentHashMap<>();

    public PresenceListener(UserRepository users, ConversationMemberRepository members, FriendService friends,
                            RealtimePublisher realtime) {
        this.users = users;
        this.members = members;
        this.friends = friends;
        this.realtime = realtime;
    }

    @Override
    @Transactional
    public void run(String... args) {
        users.findAll().forEach(user -> user.setStatus(UserStatus.OFFLINE));
        members.backfillReadPointers();
    }

    @EventListener
    @Transactional
    public void connected(SessionConnectEvent event) {
        Principal user = event.getUser();
        if (user == null) return;
        if (sessions.computeIfAbsent(user.getName(), k -> new AtomicInteger()).incrementAndGet() == 1)
            update(user.getName(), UserStatus.ONLINE);
    }

    @EventListener
    @Transactional
    public void disconnected(SessionDisconnectEvent event) {
        Principal user = event.getUser();
        if (user == null) return;
        sessions.computeIfPresent(user.getName(), (key, count) -> count.decrementAndGet() <= 0 ? null : count);
        if (!sessions.containsKey(user.getName())) update(user.getName(), UserStatus.OFFLINE);
    }

    public boolean isOnline(String username) { return sessions.containsKey(username); }

    private void update(String username, UserStatus status) {
        users.findByUsernameIgnoreCaseOrEmailIgnoreCase(username, username).ifPresent(user -> {
            user.setStatus(status);
            user.setLastSeenAt(Instant.now());
            notifyContacts(user);
        });
    }

    private void notifyContacts(User user) {
        Set<String> audience = new LinkedHashSet<>(friends.friendUsernames(user.getId()));
        audience.addAll(members.findCoMemberUsernames(user.getId()));
        realtime.toUsers(audience, Events.PRESENCE, null, new PresenceDto(user.getId(), user.getStatus(), user.getLastSeenAt()));
    }
}
