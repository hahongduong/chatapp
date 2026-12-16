package com.chatapp.mapper;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.entity.*;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class DtoMapper {
    public static final String FILE_URL_PREFIX = "/api/files/";

    public UserDto user(User user) {
        return new UserDto(user.getId(), user.getUsername(), user.getDisplayName(), user.getAvatarUrl(), user.getBio(),
                user.getStatus(), user.getLastSeenAt(), user.getCreatedAt());
    }

    public ProfileDto profile(User user) {
        return new ProfileDto(user.getId(), user.getUsername(), user.getEmail(), user.getDisplayName(), user.getAvatarUrl(),
                user.getBio(), user.getStatus(), user.getLastSeenAt(), user.getCreatedAt());
    }

    public FriendRequestDto request(FriendRequest request) {
        return new FriendRequestDto(request.getId(), user(request.getSender()), user(request.getReceiver()),
                request.getStatus(), request.getCreatedAt());
    }

    public AttachmentDto attachment(StoredFile file) {
        if (file == null) return null;
        return new AttachmentDto(file.getId(), FILE_URL_PREFIX + file.getId(), file.getOriginalName(), file.getContentType(),
                file.getSize(), file.isImage());
    }

    public MemberDto member(ConversationMember member) {
        return new MemberDto(user(member.getUser()), member.getRole(), member.getLastReadMessageId(), member.getJoinedAt());
    }

    public MessageDto message(Message m, List<ReactionDto> reactions) {
        User sender = m.getSender();
        boolean deleted = m.isDeleted();
        return new MessageDto(m.getId(), m.getConversation().getId(), sender.getId(), sender.getUsername(),
                sender.getDisplayName(), sender.getAvatarUrl(), deleted ? "" : m.getContent(), m.getMessageType(),
                deleted ? null : attachment(m.getAttachment()), reply(m.getReplyTo()), deleted ? List.of() : reactions,
                m.getEditedAt() != null, deleted, m.getPinnedAt() != null && !deleted, m.getCreatedAt(), m.getEditedAt(), null);
    }

    private ReplyPreviewDto reply(Message r) {
        if (r == null) return null;
        String preview = r.isDeleted() ? "" : r.getContent();
        if (preview.length() > 160) preview = preview.substring(0, 160) + "…";
        return new ReplyPreviewDto(r.getId(), r.getSender().getId(), r.getSender().getDisplayName(), preview,
                r.getMessageType(), r.isDeleted());
    }
}
