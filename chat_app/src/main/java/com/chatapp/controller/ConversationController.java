package com.chatapp.controller;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.service.ConversationService;
import com.chatapp.service.MessageService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Conversations")
@RestController
@RequestMapping("/api/conversations")
public class ConversationController {
    private final ConversationService conversations;
    private final MessageService messages;

    public ConversationController(ConversationService conversations, MessageService messages) {
        this.conversations = conversations;
        this.messages = messages;
    }

    @Operation(summary = "Open (or reuse) the private conversation with a friend")
    @PostMapping("/private/{userId}")
    public ResponseEntity<ConversationDto> createPrivate(@PathVariable Long userId, Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(conversations.createPrivate(userId, auth));
    }

    @Operation(summary = "Create a group with friends; the caller becomes OWNER")
    @PostMapping("/groups")
    public ResponseEntity<ConversationDto> createGroup(@Valid @RequestBody CreateGroupRequest request, Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(conversations.createGroup(request, auth));
    }

    @Operation(summary = "Inbox: conversations with last message and unread counts (pinned first)")
    @GetMapping
    public List<ConversationDto> list(Authentication auth) { return conversations.list(auth); }

    @GetMapping("/{conversationId}")
    public ConversationDetailDto detail(@PathVariable Long conversationId, Authentication auth) {
        return conversations.detail(conversationId, auth);
    }

    @Operation(summary = "Rename a group or change its description/avatar (admins)")
    @PatchMapping("/{conversationId}")
    public ConversationDetailDto update(@PathVariable Long conversationId, @Valid @RequestBody UpdateGroupRequest request, Authentication auth) {
        return conversations.updateGroup(conversationId, request, auth);
    }

    @Operation(summary = "Per-user settings: mute notifications, pin to top")
    @PutMapping("/{conversationId}/settings")
    public ConversationDto settings(@PathVariable Long conversationId, @RequestBody ConversationSettingsRequest request, Authentication auth) {
        return conversations.updateSettings(conversationId, request, auth);
    }

    @PostMapping("/{conversationId}/members")
    public ConversationDetailDto addMembers(@PathVariable Long conversationId, @Valid @RequestBody AddMembersRequest request, Authentication auth) {
        return conversations.addMembers(conversationId, request, auth);
    }

    @Operation(summary = "Remove a member, or leave when userId is yourself")
    @DeleteMapping("/{conversationId}/members/{userId}")
    public ResponseEntity<Void> removeMember(@PathVariable Long conversationId, @PathVariable Long userId, Authentication auth) {
        conversations.removeMember(conversationId, userId, auth);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Change a member's role (owner only); OWNER transfers ownership")
    @PutMapping("/{conversationId}/members/{userId}/role")
    public ConversationDetailDto changeRole(@PathVariable Long conversationId, @PathVariable Long userId, @Valid @RequestBody RoleRequest request, Authentication auth) {
        return conversations.changeRole(conversationId, userId, request.role(), auth);
    }

    @Operation(summary = "Keyset-paginated history: pass the returned nextCursor as 'before' to load older messages")
    @GetMapping("/{conversationId}/messages")
    public MessageSliceDto messages(@PathVariable Long conversationId, @RequestParam(required = false) Long before,
                                    @RequestParam(defaultValue = "30") int size, Authentication auth) {
        return conversations.history(conversationId, before, size, auth);
    }

    @PostMapping("/{conversationId}/messages")
    public ResponseEntity<MessageDto> send(@PathVariable Long conversationId, @Valid @RequestBody SendMessageRequest request, Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(messages.send(conversationId, request, auth));
    }

    @GetMapping("/{conversationId}/pinned")
    public List<MessageDto> pinned(@PathVariable Long conversationId, Authentication auth) {
        return conversations.pinned(conversationId, auth);
    }

    @Operation(summary = "Shared images and files")
    @GetMapping("/{conversationId}/media")
    public List<MessageDto> media(@PathVariable Long conversationId, @RequestParam(defaultValue = "60") int limit, Authentication auth) {
        return conversations.media(conversationId, limit, auth);
    }

    @Operation(summary = "Advance the caller's read pointer (defaults to the newest message)")
    @PutMapping("/{conversationId}/read")
    public ReadStateDto markRead(@PathVariable Long conversationId, @RequestBody(required = false) ReadRequest request, Authentication auth) {
        return conversations.markRead(conversationId, request == null ? null : request.messageId(), auth);
    }
}
