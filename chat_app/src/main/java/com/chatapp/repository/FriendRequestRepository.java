package com.chatapp.repository;

import com.chatapp.entity.Enums.RequestStatus;
import com.chatapp.entity.FriendRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface FriendRequestRepository extends JpaRepository<FriendRequest, Long> {
    boolean existsBySenderIdAndReceiverIdAndStatus(Long senderId, Long receiverId, RequestStatus status);

    @Query("select r from FriendRequest r join fetch r.sender join fetch r.receiver where r.receiver.id = :userId and r.status = :status order by r.createdAt desc")
    List<FriendRequest> findReceived(@Param("userId") Long userId, @Param("status") RequestStatus status);

    @Query("select r from FriendRequest r join fetch r.sender join fetch r.receiver where r.sender.id = :userId and r.status = :status order by r.createdAt desc")
    List<FriendRequest> findSent(@Param("userId") Long userId, @Param("status") RequestStatus status);

    @Query("select r from FriendRequest r join fetch r.sender join fetch r.receiver where (r.sender.id = :userId or r.receiver.id = :userId) and r.status = :status")
    List<FriendRequest> findPendingInvolving(@Param("userId") Long userId, @Param("status") RequestStatus status);

    Optional<FriendRequest> findByIdAndReceiverId(Long id, Long receiverId);

    Optional<FriendRequest> findByIdAndSenderId(Long id, Long senderId);
}
