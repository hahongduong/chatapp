package com.chatapp.support;

/** Realtime event type names shared with the web client. */
public final class Events {
    private Events() {}

    public static final String MESSAGE_CREATED = "MESSAGE_CREATED";
    public static final String MESSAGE_UPDATED = "MESSAGE_UPDATED";
    public static final String READ = "READ";
    public static final String TYPING = "TYPING";
    public static final String PRESENCE = "PRESENCE";
    public static final String CONVERSATION_UPSERTED = "CONVERSATION_UPSERTED";
    public static final String CONVERSATION_REMOVED = "CONVERSATION_REMOVED";
    public static final String FRIEND_REQUEST_RECEIVED = "FRIEND_REQUEST_RECEIVED";
    public static final String FRIEND_REQUEST_UPDATED = "FRIEND_REQUEST_UPDATED";
    public static final String FRIENDSHIP_CHANGED = "FRIENDSHIP_CHANGED";
    public static final String ERROR = "ERROR";
}
