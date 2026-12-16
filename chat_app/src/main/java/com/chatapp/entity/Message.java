package com.chatapp.entity;

import com.chatapp.entity.Enums.MessageType;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "messages", indexes = {
        @Index(name = "idx_message_conversation_created", columnList = "conversation_id,created_at"),
        @Index(name = "idx_message_conversation_id", columnList = "conversation_id,id"),
        @Index(name = "idx_message_conversation_read", columnList = "conversation_id,is_read")
})
@Getter
@Setter
@NoArgsConstructor
public class Message {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sender_id", nullable = false)
    private User sender;

    /** Plain text for TEXT/IMAGE/FILE captions; a JSON event descriptor for SYSTEM messages. */
    @Column(nullable = false, length = 4000)
    private String content;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private MessageType messageType = MessageType.TEXT;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reply_to_id")
    private Message replyTo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "attachment_id")
    private StoredFile attachment;

    @Column(name = "edited_at")
    private Instant editedAt;

    /** Soft delete ("unsend for everyone"): content and attachment are cleared, the row stays for ordering. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "pinned_at")
    private Instant pinnedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pinned_by")
    private User pinnedBy;

    /**
     * Legacy column kept for schema compatibility with databases created by v1.
     * Read state now lives in {@link ConversationMember#getLastReadMessageId()}.
     */
    @Column(name = "is_read", nullable = false)
    private boolean isRead;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() { createdAt = Instant.now(); }

    public boolean isDeleted() { return deletedAt != null; }
}
