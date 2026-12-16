package com.chatapp.support;

public final class Text {
    private Text() {}

    /** Escapes LIKE wildcards using '!' as the escape character (see repository queries). */
    public static String likeEscape(String raw) {
        return raw.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    public static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
