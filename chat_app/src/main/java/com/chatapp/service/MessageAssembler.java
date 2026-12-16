package com.chatapp.service;

import com.chatapp.dto.ApiDtos.MessageDto;
import com.chatapp.dto.ApiDtos.ReactionDto;
import com.chatapp.entity.Message;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.MessageReactionRepository;
import org.springframework.stereotype.Component;

import java.util.*;

/** Converts messages to DTOs, loading reactions for the whole batch with one query. */
@Component
public class MessageAssembler {
    private final MessageReactionRepository reactions;
    private final DtoMapper mapper;

    public MessageAssembler(MessageReactionRepository reactions, DtoMapper mapper) {
        this.reactions = reactions;
        this.mapper = mapper;
    }

    public MessageDto toDto(Message message) { return toDtos(List.of(message)).get(0); }

    public List<MessageDto> toDtos(List<Message> messages) {
        if (messages.isEmpty()) return List.of();
        Map<Long, List<ReactionDto>> byMessage = reactionsFor(messages.stream().map(Message::getId).toList());
        return messages.stream().map(m -> mapper.message(m, byMessage.getOrDefault(m.getId(), List.of()))).toList();
    }

    private Map<Long, List<ReactionDto>> reactionsFor(List<Long> ids) {
        // messageId -> emoji -> userIds, preserving first-reaction order.
        Map<Long, LinkedHashMap<String, List<Long>>> grouped = new HashMap<>();
        for (Object[] row : reactions.findCompactByMessageIds(ids)) {
            grouped.computeIfAbsent((Long) row[0], k -> new LinkedHashMap<>())
                    .computeIfAbsent((String) row[1], k -> new ArrayList<>())
                    .add((Long) row[2]);
        }
        Map<Long, List<ReactionDto>> result = new HashMap<>();
        grouped.forEach((messageId, emojis) -> result.put(messageId, emojis.entrySet().stream()
                .map(e -> new ReactionDto(e.getKey(), e.getValue().size(), List.copyOf(e.getValue()))).toList()));
        return result;
    }
}
