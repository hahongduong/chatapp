package com.chatapp.entity;

import com.chatapp.entity.Enums.MemberRole;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "conversation_members",
        uniqueConstraints = @UniqueConstraint(name = "uk_conversation_member", columnNames = {"conversation_id", "user_id"}),
        indexes = {
                @Index(name = "idx_member_conversation", columnList = "conversation_id"),
                @Index(name = "idx_member_user", columnList = "user_id")
        })
@Getter
@Setter
@NoArgsConstructor
public class ConversationMember {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    /** Nullable so that rows created before roles existed keep working; null means MEMBER. */
    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private MemberRole role;

    /** Read pointer: every message with id <= this value has been seen by this member. */
    @Column(name = "last_read_message_id")
    private Long lastReadMessageId;

    @Column(name = "muted")
    private Boolean muted;

    @Column(name = "pinned_at")
    private Instant pinnedAt;

    @Column(name = "joined_at", nullable = false, updatable = false)
    private Instant joinedAt;

    @PrePersist
    void onCreate() { joinedAt = Instant.now(); }

    public MemberRole getRole() { return role == null ? MemberRole.MEMBER : role; }

    public boolean isMuted() { return Boolean.TRUE.equals(muted); }

    public long readPointer() { return lastReadMessageId == null ? 0L : lastReadMessageId; }
}
