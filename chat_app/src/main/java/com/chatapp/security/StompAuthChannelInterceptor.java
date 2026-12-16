package com.chatapp.security;

import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Authenticates the STOMP CONNECT frame with the same JWT rules as HTTP and whitelists
 * the destinations a client may publish or subscribe to.
 */
@Component
public class StompAuthChannelInterceptor implements ChannelInterceptor {
    private static final Set<String> SEND_DESTINATIONS = Set.of("/app/chat", "/app/typing");
    private static final Set<String> SUBSCRIBE_DESTINATIONS = Set.of("/user/queue/events");

    private final TokenAuthenticator tokens;

    public StompAuthChannelInterceptor(TokenAuthenticator tokens) { this.tokens = tokens; }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) return message;
        StompCommand command = accessor.getCommand();
        switch (command) {
            case CONNECT -> accessor.setUser(tokens.authenticate(accessor.getFirstNativeHeader("Authorization"))
                    .orElseThrow(() -> new IllegalArgumentException("Invalid or expired token.")));
            case SEND -> {
                if (accessor.getUser() == null || !SEND_DESTINATIONS.contains(accessor.getDestination()))
                    throw new IllegalArgumentException("Not authorized.");
            }
            case SUBSCRIBE -> {
                if (accessor.getUser() == null || !SUBSCRIBE_DESTINATIONS.contains(accessor.getDestination()))
                    throw new IllegalArgumentException("Not authorized.");
            }
            default -> { /* DISCONNECT, UNSUBSCRIBE, ACK... */ }
        }
        return message;
    }
}
