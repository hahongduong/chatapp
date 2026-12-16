package com.chatapp.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Metadata for an uploaded blob. The id is a random UUID, so the download URL is not guessable. */
@Entity
@Table(name = "stored_files", indexes = @Index(name = "idx_file_owner", columnList = "owner_id"))
@Getter
@Setter
@NoArgsConstructor
public class StoredFile {
    @Id
    @Column(length = 36)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private User owner;

    @Column(name = "original_name", nullable = false, length = 255)
    private String originalName;

    @Column(name = "content_type", nullable = false, length = 128)
    private String contentType;

    @Column(name = "size_bytes", nullable = false)
    private long size;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() { createdAt = Instant.now(); }

    public boolean isImage() {
        return contentType.startsWith("image/") && !contentType.contains("svg");
    }
}
