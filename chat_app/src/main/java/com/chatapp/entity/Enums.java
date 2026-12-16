package com.chatapp.entity;

public final class Enums {
    private Enums() {}

    public enum UserStatus { ONLINE, OFFLINE }

    public enum RequestStatus { PENDING, ACCEPTED, REJECTED, CANCELLED }

    public enum ConversationType { PRIVATE, GROUP }

    public enum MessageType { TEXT, IMAGE, FILE, SYSTEM }

    public enum MemberRole {
        OWNER, ADMIN, MEMBER;

        public boolean canManage() { return this == OWNER || this == ADMIN; }
    }
}
