package com.chatapp.dto;

import com.chatapp.entity.Enums.*;
import jakarta.validation.constraints.*;

import java.time.Instant;
import java.util.List;

public final class ApiDtos {
    private ApiDtos() {}

    // ---------- Auth & profile ----------
    public record RegisterRequest(
            @NotBlank @Size(min = 3, max = 32) @Pattern(regexp = "[A-Za-z0-9_]+", message = "Username may contain letters, numbers, and underscores") String username,
            @NotBlank @Email @Size(max = 190) String email,
            @NotBlank @Size(max = 80) String displayName,
            @NotBlank @Size(min = 8, max = 72) String password) {}

    public record LoginRequest(@NotBlank String identifier, @NotBlank String password) {}

    public record ProfileUpdateRequest(@NotBlank @Size(max = 80) String displayName,
                                       @Size(max = 2048) String avatarUrl,
                                       @Size(max = 280) String bio) {}

    public record ChangePasswordRequest(@NotBlank String currentPassword,
                                        @NotBlank @Size(min = 8, max = 72) String newPassword) {}

    public record UserDto(Long id, String username, String displayName, String avatarUrl, String bio,
                          UserStatus status, Instant lastSeenAt, Instant createdAt) {}

    public record ProfileDto(Long id, String username, String email, String displayName, String avatarUrl, String bio,
                             UserStatus status, Instant lastSeenAt, Instant createdAt) {}

    public record SearchUserDto(Long id, String username, String displayName, String avatarUrl, UserStatus status,
                                String friendshipStatus, Long friendRequestId, int mutualFriends) {}

    public record AuthResponse(String token, String tokenType, long expiresIn, UserDto user) {}

    // ---------- Friends ----------
    public record FriendRequestDto(Long id, UserDto sender, UserDto receiver, RequestStatus status, Instant createdAt) {}

    // ---------- Files ----------
    public record AttachmentDto(String id, String url, String name, String contentType, long size, boolean image) {}

    // ---------- Messages ----------
    public record SendMessageRequest(@Size(max = 4000) String content, Long replyToId, @Size(max = 36) String attachmentId,
                                     @Size(max = 64) String clientId) {}

    /** STOMP payload for /app/chat. */
    public record ChatRequest(@NotNull Long conversationId, @Size(max = 4000) String content, Long replyToId,
                              @Size(max = 36) String attachmentId, @Size(max = 64) String clientId) {}

    public record TypingRequest(@NotNull Long conversationId, boolean typing) {}

    public record EditMessageRequest(@NotBlank @Size(max = 4000) String content) {}

    public record ReactionRequest(@NotBlank @Size(max = 32) String emoji) {}

    public record ReadRequest(Long messageId) {}

    public record ReplyPreviewDto(Long id, Long senderId, String senderName, String content, MessageType messageType,
                                  boolean deleted) {}

    public record ReactionDto(String emoji, int count, List<Long> userIds) {}

    public record MessageDto(Long id, Long conversationId, Long senderId, String senderUsername, String senderName,
                             String senderAvatarUrl, String content, MessageType messageType, AttachmentDto attachment,
                             ReplyPreviewDto replyTo, List<ReactionDto> reactions, boolean edited, boolean deleted,
                             boolean pinned, Instant createdAt, Instant editedAt, String clientId) {
        public MessageDto withClientId(String value) {
            return new MessageDto(id, conversationId, senderId, senderUsername, senderName, senderAvatarUrl, content,
                    messageType, attachment, replyTo, reactions, edited, deleted, pinned, createdAt, editedAt, value);
        }
    }

    public record MessageSliceDto(List<MessageDto> items, boolean hasMore, Long nextCursor) {}

    public record MessageSearchHit(MessageDto message, Long conversationId, ConversationType conversationType,
                                   String conversationName) {}

    // ---------- Conversations ----------
    public record CreateGroupRequest(@NotBlank @Size(max = 100) String name,
                                     @NotEmpty @Size(max = 99) List<@NotNull Long> memberIds) {}

    public record UpdateGroupRequest(@Size(max = 100) String name, @Size(max = 500) String description,
                                     @Size(max = 2048) String avatarUrl) {}

    public record AddMembersRequest(@NotEmpty @Size(max = 99) List<@NotNull Long> userIds) {}

    public record RoleRequest(@NotNull MemberRole role) {}

    public record ConversationSettingsRequest(Boolean muted, Boolean pinned) {}

    public record MemberDto(UserDto user, MemberRole role, Long lastReadMessageId, Instant joinedAt) {}

    public record ConversationDto(Long id, ConversationType type, String name, String avatarUrl, UserDto otherUser,
                                  int memberCount, MessageDto lastMessage, long unreadCount, boolean muted,
                                  boolean pinned, MemberRole myRole, Instant updatedAt) {}

    public record ConversationDetailDto(Long id, ConversationType type, String name, String description,
                                        String avatarUrl, List<MemberDto> members, MemberRole myRole, boolean muted,
                                        boolean pinned, Instant createdAt, Instant updatedAt) {}

    // ---------- Realtime payloads ----------
    public record RealtimeEvent(String type, Long conversationId, Object payload, Instant timestamp) {}

    public record ReadStateDto(Long conversationId, Long userId, Long lastReadMessageId) {}

    public record TypingDto(Long conversationId, Long userId, String displayName, boolean typing) {}

    public record PresenceDto(Long userId, UserStatus status, Instant lastSeenAt) {}

    public record MessageRemovedDto(Long conversationId, Long messageId) {}

    public record ErrorDto(String message) {}
}
