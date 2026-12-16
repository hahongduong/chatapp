package com.chatapp.repository;

import com.chatapp.entity.MessageReaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MessageReactionRepository extends JpaRepository<MessageReaction, Long> {
    Optional<MessageReaction> findByMessageIdAndUserIdAndEmoji(Long messageId, Long userId, String emoji);

    /** Rows of [messageId, emoji, userId] ordered for deterministic rendering. */
    @Query("select r.message.id, r.emoji, r.user.id from MessageReaction r where r.message.id in :ids order by r.createdAt")
    List<Object[]> findCompactByMessageIds(@Param("ids") Collection<Long> ids);

    void deleteByMessageId(Long messageId);
}
