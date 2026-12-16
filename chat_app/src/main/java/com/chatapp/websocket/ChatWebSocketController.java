package com.chatapp.websocket;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.exception.BadRequestException;
import com.chatapp.exception.ForbiddenException;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.exception.TooManyRequestsException;
import com.chatapp.service.MessageService;
import com.chatapp.support.Events;
import com.chatapp.support.RealtimePublisher;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;

import java.security.Principal;
import java.time.Instant;
import java.util.List;

@Controller
public class ChatWebSocketController {
    private static final Logger log = LoggerFactory.getLogger(ChatWebSocketController.class);
    private final MessageService messages;

    public ChatWebSocketController(MessageService messages) { this.messages = messages; }

    @MessageMapping("/chat")
    public void chat(@Valid ChatRequest request, Principal principal) {
        messages.send(request.conversationId(),
                new SendMessageRequest(request.content(), request.replyToId(), request.attachmentId(), request.clientId()),
                auth(principal));
    }

    @MessageMapping("/typing")
    public void typing(@Valid TypingRequest request, Principal principal) {
        messages.typing(request.conversationId(), request.typing(), auth(principal));
    }

    /** Errors are delivered to the sender only, on the same event queue the client already listens to. */
    @MessageExceptionHandler
    @SendToUser(destinations = RealtimePublisher.DESTINATION, broadcast = false)
    public RealtimeEvent handle(Exception ex) {
        String message = switch (ex) {
            case BadRequestException e -> e.getMessage();
            case ForbiddenException e -> e.getMessage();
            case ResourceNotFoundException e -> e.getMessage();
            case TooManyRequestsException e -> e.getMessage();
            default -> {
                log.warn("STOMP handler failed", ex);
                yield "Message could not be delivered.";
            }
        };
        return new RealtimeEvent(Events.ERROR, null, new ErrorDto(message), Instant.now());
    }

    private static Authentication auth(Principal principal) {
        if (principal == null) throw new ForbiddenException("Authentication required.");
        return new UsernamePasswordAuthenticationToken(principal.getName(), null, List.of());
    }
}
