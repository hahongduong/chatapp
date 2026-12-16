package com.chatapp.support;

import com.chatapp.dto.ApiDtos.RealtimeEvent;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

/**
 * Pushes typed events to users' private STOMP queues. When called inside a transaction,
 * delivery is deferred until after commit so clients never observe state that may roll back.
 */
@Component
public class RealtimePublisher {
    public static final String DESTINATION = "/queue/events";

    private final SimpMessagingTemplate messaging;

    public RealtimePublisher(SimpMessagingTemplate messaging) { this.messaging = messaging; }

    public void toUser(String username, String type, Long conversationId, Object payload) {
        toUsers(List.of(username), type, conversationId, payload);
    }

    public void toUsers(Collection<String> usernames, String type, Long conversationId, Object payload) {
        if (usernames.isEmpty()) return;
        RealtimeEvent event = new RealtimeEvent(type, conversationId, payload, Instant.now());
        List<String> targets = List.copyOf(usernames);
        Runnable send = () -> targets.forEach(user -> messaging.convertAndSendToUser(user, DESTINATION, event));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() { send.run(); }
            });
        } else {
            send.run();
        }
    }
}
