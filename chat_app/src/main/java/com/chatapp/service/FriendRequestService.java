package com.chatapp.service;

import com.chatapp.dto.ApiDtos.FriendRequestDto;
import com.chatapp.entity.Enums.RequestStatus;
import com.chatapp.entity.FriendRequest;
import com.chatapp.entity.Friendship;
import com.chatapp.entity.User;
import com.chatapp.exception.BadRequestException;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.FriendRequestRepository;
import com.chatapp.repository.FriendshipRepository;
import com.chatapp.support.Events;
import com.chatapp.support.RateLimiter;
import com.chatapp.support.RealtimePublisher;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@Service
public class FriendRequestService {
    private final FriendRequestRepository requests;
    private final FriendshipRepository friends;
    private final CurrentUserService current;
    private final DtoMapper mapper;
    private final RealtimePublisher realtime;
    private final RateLimiter rateLimiter;

    public FriendRequestService(FriendRequestRepository requests, FriendshipRepository friends, CurrentUserService current,
                                DtoMapper mapper, RealtimePublisher realtime, RateLimiter rateLimiter) {
        this.requests = requests;
        this.friends = friends;
        this.current = current;
        this.mapper = mapper;
        this.realtime = realtime;
        this.rateLimiter = rateLimiter;
    }

    @Transactional
    public FriendRequestDto send(Long receiverId, Authentication auth) {
        User sender = current.get(auth);
        if (sender.getId().equals(receiverId)) throw new BadRequestException("You cannot send a friend request to yourself.");
        rateLimiter.acquire("friend-request:" + sender.getId(), 30, Duration.ofHours(1), "You have sent too many friend requests. Try again later.");
        User receiver = current.byId(receiverId);
        if (!friends.findPair(sender.getId(), receiverId).isEmpty()) throw new BadRequestException("You are already friends.");
        if (requests.existsBySenderIdAndReceiverIdAndStatus(sender.getId(), receiverId, RequestStatus.PENDING))
            throw new BadRequestException("A friend request is already pending.");
        if (requests.existsBySenderIdAndReceiverIdAndStatus(receiverId, sender.getId(), RequestStatus.PENDING))
            throw new BadRequestException("This user has already sent you a request. Accept it from your received requests.");
        FriendRequest request = new FriendRequest();
        request.setSender(sender);
        request.setReceiver(receiver);
        request.setStatus(RequestStatus.PENDING);
        request.setPendingPairKey(Math.min(sender.getId(), receiverId) + ":" + Math.max(sender.getId(), receiverId));
        FriendRequestDto dto = mapper.request(requests.save(request));
        realtime.toUser(receiver.getUsername(), Events.FRIEND_REQUEST_RECEIVED, null, dto);
        return dto;
    }

    @Transactional(readOnly = true)
    public List<FriendRequestDto> received(Authentication auth) {
        return requests.findReceived(current.get(auth).getId(), RequestStatus.PENDING).stream().map(mapper::request).toList();
    }

    @Transactional(readOnly = true)
    public List<FriendRequestDto> sent(Authentication auth) {
        return requests.findSent(current.get(auth).getId(), RequestStatus.PENDING).stream().map(mapper::request).toList();
    }

    @Transactional
    public FriendRequestDto accept(Long id, Authentication auth) {
        Long me = current.get(auth).getId();
        FriendRequest request = requests.findByIdAndReceiverId(id, me).orElseThrow(() -> new ResourceNotFoundException("Friend request not found."));
        ensurePending(request);
        request.setStatus(RequestStatus.ACCEPTED);
        request.setPendingPairKey(null);
        User a = request.getSender(), b = request.getReceiver();
        if (friends.findPair(a.getId(), b.getId()).isEmpty()) {
            Friendship f = new Friendship();
            f.setUser1(a.getId() < b.getId() ? a : b);
            f.setUser2(a.getId() < b.getId() ? b : a);
            friends.save(f);
        }
        FriendRequestDto dto = mapper.request(request);
        realtime.toUser(a.getUsername(), Events.FRIEND_REQUEST_UPDATED, null, dto);
        realtime.toUser(a.getUsername(), Events.FRIENDSHIP_CHANGED, null, Map.of("userId", b.getId(), "friends", true));
        realtime.toUser(b.getUsername(), Events.FRIENDSHIP_CHANGED, null, Map.of("userId", a.getId(), "friends", true));
        return dto;
    }

    @Transactional
    public FriendRequestDto reject(Long id, Authentication auth) {
        FriendRequest request = requests.findByIdAndReceiverId(id, current.get(auth).getId())
                .orElseThrow(() -> new ResourceNotFoundException("Friend request not found."));
        ensurePending(request);
        request.setStatus(RequestStatus.REJECTED);
        request.setPendingPairKey(null);
        FriendRequestDto dto = mapper.request(request);
        realtime.toUser(request.getSender().getUsername(), Events.FRIEND_REQUEST_UPDATED, null, dto);
        return dto;
    }

    @Transactional
    public void cancel(Long id, Authentication auth) {
        FriendRequest request = requests.findByIdAndSenderId(id, current.get(auth).getId())
                .orElseThrow(() -> new ResourceNotFoundException("Friend request not found."));
        ensurePending(request);
        request.setStatus(RequestStatus.CANCELLED);
        request.setPendingPairKey(null);
        realtime.toUser(request.getReceiver().getUsername(), Events.FRIEND_REQUEST_UPDATED, null, mapper.request(request));
    }

    private void ensurePending(FriendRequest request) {
        if (request.getStatus() != RequestStatus.PENDING) throw new BadRequestException("This friend request is no longer pending.");
    }
}
