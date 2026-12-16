package com.chatapp.repository;

import com.chatapp.entity.Enums.MessageType;
import com.chatapp.entity.Message;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MessageRepository extends JpaRepository<Message, Long> {
    String WITH_RELATIONS = " join fetch m.sender left join fetch m.attachment left join fetch m.replyTo r left join fetch r.sender ";

    /** Keyset pagination: newest first, strictly older than the cursor. Stable under concurrent inserts. */
    @Query("select m from Message m" + WITH_RELATIONS + "where m.conversation.id = :conversationId and (:before is null or m.id < :before) order by m.id desc")
    List<Message> findSlice(@Param("conversationId") Long conversationId, @Param("before") Long before, Pageable pageable);

    @Query("select m from Message m" + WITH_RELATIONS + "where m.id = :id")
    Optional<Message> findDetailed(@Param("id") Long id);

    /** Latest message of each conversation in a single round trip (avoids N+1 on the inbox). */
    @Query("select m from Message m" + WITH_RELATIONS + "where m.id in (select max(x.id) from Message x where x.conversation.id in :ids group by x.conversation.id)")
    List<Message> findLastMessages(@Param("ids") Collection<Long> ids);

    /** Unread counts for every conversation of a user, computed from the member's read pointer. */
    @Query("select m.conversation.id, count(m) from Message m, ConversationMember cm " +
            "where cm.conversation = m.conversation and cm.user.id = :userId " +
            "and m.id > coalesce(cm.lastReadMessageId, 0) and m.sender.id <> :userId " +
            "and m.deletedAt is null and m.messageType <> :system group by m.conversation.id")
    List<Object[]> countUnreadByConversation(@Param("userId") Long userId, @Param("system") MessageType system);

    @Query("select max(m.id) from Message m where m.conversation.id = :conversationId")
    Long findMaxId(@Param("conversationId") Long conversationId);

    @Query("select m from Message m" + WITH_RELATIONS + "where m.conversation.id = :conversationId and m.pinnedAt is not null and m.deletedAt is null order by m.pinnedAt desc")
    List<Message> findPinned(@Param("conversationId") Long conversationId);

    @Query("select m from Message m" + WITH_RELATIONS + "where m.conversation.id = :conversationId and m.attachment is not null and m.deletedAt is null order by m.id desc")
    List<Message> findWithAttachments(@Param("conversationId") Long conversationId, Pageable pageable);

    @Query("select m from Message m" + WITH_RELATIONS + "join fetch m.conversation c " +
            "where c.id in (select cm.conversation.id from ConversationMember cm where cm.user.id = :userId) " +
            "and (:conversationId is null or c.id = :conversationId) " +
            "and m.deletedAt is null and m.messageType <> :system " +
            "and lower(m.content) like lower(concat('%', :q, '%')) escape '!' order by m.id desc")
    List<Message> search(@Param("userId") Long userId, @Param("conversationId") Long conversationId,
                         @Param("q") String escapedQuery, @Param("system") MessageType system, Pageable pageable);
}
