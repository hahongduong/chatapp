package com.chatapp.support;

import com.chatapp.exception.TooManyRequestsException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory sliding-window rate limiter. Good enough for a single instance;
 * swap for a Redis-backed implementation when running more than one replica.
 */
@Component
public class RateLimiter {
    private final ConcurrentHashMap<String, Deque<Long>> windows = new ConcurrentHashMap<>();
    private final Clock clock;

    public RateLimiter() { this(Clock.systemUTC()); }

    RateLimiter(Clock clock) { this.clock = clock; }

    /** Records a hit and throws when more than {@code limit} hits happened inside {@code window}. */
    public void acquire(String key, int limit, Duration window, String message) {
        long now = clock.millis();
        long cutoff = now - window.toMillis();
        Deque<Long> hits = windows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (hits) {
            while (!hits.isEmpty() && hits.peekFirst() <= cutoff) hits.pollFirst();
            if (hits.size() >= limit) {
                long retryAfter = Math.max(1, (hits.peekFirst() + window.toMillis() - now) / 1000);
                throw new TooManyRequestsException(message, retryAfter);
            }
            hits.addLast(now);
        }
    }

    /** Checks without recording a hit (used for failed-login lockouts). */
    public void check(String key, int limit, Duration window, String message) {
        Deque<Long> hits = windows.get(key);
        if (hits == null) return;
        long now = clock.millis();
        synchronized (hits) {
            while (!hits.isEmpty() && hits.peekFirst() <= now - window.toMillis()) hits.pollFirst();
            if (hits.size() >= limit) {
                long retryAfter = Math.max(1, (hits.peekFirst() + window.toMillis() - now) / 1000);
                throw new TooManyRequestsException(message, retryAfter);
            }
        }
    }

    public void record(String key) {
        Deque<Long> hits = windows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (hits) { hits.addLast(clock.millis()); }
    }

    public void reset(String key) { windows.remove(key); }

    /** Drops every window (used by tests and admin tooling). */
    public void clear() { windows.clear(); }

    @Scheduled(fixedDelay = 300_000)
    void evictIdle() {
        long cutoff = clock.millis() - Duration.ofHours(1).toMillis();
        windows.entrySet().removeIf(e -> {
            synchronized (e.getValue()) { return e.getValue().isEmpty() || e.getValue().peekLast() < cutoff; }
        });
    }
}
