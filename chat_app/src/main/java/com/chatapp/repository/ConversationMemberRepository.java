package com.chatapp.repository;

import com.chatapp.entity.ConversationMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ConversationMemberRepository extends JpaRepository<ConversationMember, Long> {
    boolean existsByConversationIdAndUserId(Long conversationId, Long userId);

    @Query("select m from ConversationMember m join fetch m.user where m.conversation.id = :conversationId order by m.joinedAt")
    List<ConversationMember> findByConversationId(@Param("conversationId") Long conversationId);

    @Query("select m from ConversationMember m join fetch m.user where m.conversation.id in :ids")
    List<ConversationMember> findWithUsersByConversationIdIn(@Param("ids") Collection<Long> ids);

    @Query("select m from ConversationMember m join fetch m.conversation c join fetch m.user where c.id = :conversationId and m.user.id = :userId")
    Optional<ConversationMember> findByConversationIdAndUserId(@Param("conversationId") Long conversationId, @Param("userId") Long userId);

    @Query("select m from ConversationMember m join fetch m.conversation c where m.user.id = :userId order by c.updatedAt desc")
    List<ConversationMember> findAllForUser(@Param("userId") Long userId);

    long countByConversationId(Long conversationId);

    /** Usernames of everyone who shares at least one conversation with the given user. */
    @Query("select distinct u.username from ConversationMember a join ConversationMember b on b.conversation = a.conversation join b.user u where a.user.id = :userId and u.id <> :userId")
    List<String> findCoMemberUsernames(@Param("userId") Long userId);

    /** One-time backfill for rows created before read pointers existed: treat history as read. */
    @Modifying
    @Query("update ConversationMember cm set cm.lastReadMessageId = (select max(m.id) from Message m where m.conversation = cm.conversation) where cm.lastReadMessageId is null")
    int backfillReadPointers();
}
