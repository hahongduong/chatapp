package com.chatapp.controller;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.service.MessageService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Messages")
@RestController
@RequestMapping("/api/messages")
public class MessageController {
    private final MessageService messages;

    public MessageController(MessageService messages) { this.messages = messages; }

    @Operation(summary = "Full-text search across your conversations (optionally scoped to one)")
    @GetMapping("/search")
    public List<MessageSearchHit> search(@RequestParam String q, @RequestParam(required = false) Long conversationId, Authentication auth) {
        return messages.search(q, conversationId, auth);
    }

    @PatchMapping("/{messageId}")
    public MessageDto edit(@PathVariable Long messageId, @Valid @RequestBody EditMessageRequest request, Authentication auth) {
        return messages.edit(messageId, request.content(), auth);
    }

    @Operation(summary = "Unsend for everyone (author, or a group admin)")
    @DeleteMapping("/{messageId}")
    public MessageDto delete(@PathVariable Long messageId, Authentication auth) { return messages.delete(messageId, auth); }

    @Operation(summary = "Toggle an emoji reaction")
    @PostMapping("/{messageId}/reactions")
    public MessageDto react(@PathVariable Long messageId, @Valid @RequestBody ReactionRequest request, Authentication auth) {
        return messages.react(messageId, request.emoji(), auth);
    }

    @PutMapping("/{messageId}/pin")
    public MessageDto pin(@PathVariable Long messageId, Authentication auth) { return messages.setPinned(messageId, true, auth); }

    @DeleteMapping("/{messageId}/pin")
    public MessageDto unpin(@PathVariable Long messageId, Authentication auth) { return messages.setPinned(messageId, false, auth); }

    @PutMapping("/{messageId}/read")
    public ReadStateDto read(@PathVariable Long messageId, Authentication auth) { return messages.markRead(messageId, auth); }
}
