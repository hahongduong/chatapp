package com.chatapp.service;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.entity.Enums.UserStatus;
import com.chatapp.entity.User;
import com.chatapp.exception.BadRequestException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.UserRepository;
import com.chatapp.security.JwtService;
import com.chatapp.support.RateLimiter;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.Locale;

@Service
public class AuthService {
    private static final int MAX_FAILED_LOGINS = 5;
    private static final Duration LOCKOUT_WINDOW = Duration.ofMinutes(15);

    private final UserRepository users;
    private final org.springframework.security.crypto.password.PasswordEncoder encoder;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwt;
    private final DtoMapper mapper;
    private final RateLimiter rateLimiter;

    public AuthService(UserRepository users, org.springframework.security.crypto.password.PasswordEncoder encoder,
                       AuthenticationManager authenticationManager, JwtService jwt, DtoMapper mapper, RateLimiter rateLimiter) {
        this.users = users;
        this.encoder = encoder;
        this.authenticationManager = authenticationManager;
        this.jwt = jwt;
        this.mapper = mapper;
        this.rateLimiter = rateLimiter;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request, String clientIp) {
        rateLimiter.acquire("register:" + clientIp, 10, Duration.ofHours(1), "Too many accounts created from this network. Try again later.");
        String username = request.username().trim();
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (users.existsByUsernameIgnoreCase(username)) throw new BadRequestException("That username is already in use.");
        if (users.existsByEmailIgnoreCase(email)) throw new BadRequestException("That email is already registered.");
        User user = new User();
        user.setUsername(username);
        user.setEmail(email);
        user.setPassword(encoder.encode(request.password()));
        user.setDisplayName(request.displayName().trim());
        user.setStatus(UserStatus.OFFLINE);
        users.save(user);
        return new AuthResponse(jwt.generate(user.getUsername()), "Bearer", jwt.expirationSeconds(), mapper.user(user));
    }

    /**
     * Failed attempts are counted per (IP, identifier) so that one attacker cannot lock out a victim
     * from every network, and a credential-stuffing run from one IP is throttled quickly.
     */
    public AuthResponse login(LoginRequest request, String clientIp) {
        String identifier = request.identifier().trim();
        String key = "login:" + clientIp + ":" + identifier.toLowerCase(Locale.ROOT);
        rateLimiter.check(key, MAX_FAILED_LOGINS, LOCKOUT_WINDOW, "Too many failed sign-in attempts. Try again later.");
        try {
            authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(identifier, request.password()));
        } catch (AuthenticationException ex) {
            rateLimiter.record(key);
            throw new BadCredentialsException("Invalid credentials");
        }
        rateLimiter.reset(key);
        User user = users.findByUsernameIgnoreCaseOrEmailIgnoreCase(identifier, identifier).orElseThrow();
        return new AuthResponse(jwt.generate(user.getUsername()), "Bearer", jwt.expirationSeconds(), mapper.user(user));
    }

    public AuthResponse refresh(User user) {
        return new AuthResponse(jwt.generate(user.getUsername()), "Bearer", jwt.expirationSeconds(), mapper.user(user));
    }
}
