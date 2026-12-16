package com.chatapp.service;

import com.chatapp.dto.ApiDtos.MessageDto;
import com.chatapp.entity.Conversation;
import com.chatapp.entity.Enums.MessageType;
import com.chatapp.entity.Message;
import com.chatapp.entity.User;
import com.chatapp.repository.MessageRepository;
import com.chatapp.support.Events;
import com.chatapp.support.RealtimePublisher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Timeline entries such as "Alice added Bob". The content is a small JSON document
 * ({"event": "MEMBERS_ADDED", ...}) so that clients can localise the sentence.
 */
@Component
public class SystemMessages {
    private final MessageRepository messages;
    private final MessageAssembler assembler;
    private final RealtimePublisher realtime;
    private final ObjectMapper json;

    public SystemMessages(MessageRepository messages, MessageAssembler assembler, RealtimePublisher realtime, ObjectMapper json) {
        this.messages = messages;
        this.assembler = assembler;
        this.realtime = realtime;
        this.json = json;
    }

    public MessageDto post(Conversation conversation, User actor, String event, Map<String, Object> data,
                           Collection<String> recipients) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("event", event);
        body.put("actorId", actor.getId());
        body.put("actorName", actor.getDisplayName());
        body.putAll(data);
        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(actor);
        message.setMessageType(MessageType.SYSTEM);
        message.setContent(write(body));
        message = messages.save(message);
        conversation.setUpdatedAt(Instant.now());
        MessageDto dto = assembler.toDto(message);
        realtime.toUsers(recipients, Events.MESSAGE_CREATED, conversation.getId(), dto);
        return dto;
    }

    private String write(Map<String, Object> body) {
        try {
            return json.writeValueAsString(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
