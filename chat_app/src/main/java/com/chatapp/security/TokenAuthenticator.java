package com.chatapp.security;

import com.chatapp.entity.User;
import com.chatapp.repository.UserRepository;
import io.jsonwebtoken.Claims;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;

/** Shared by the HTTP filter and the STOMP interceptor so both enforce identical token rules. */
@Component
public class TokenAuthenticator {
    private final JwtService jwt;
    private final UserRepository users;

    public TokenAuthenticator(JwtService jwt, UserRepository users) {
        this.jwt = jwt;
        this.users = users;
    }

    public Optional<UsernamePasswordAuthenticationToken> authenticate(String bearerHeader) {
        if (bearerHeader == null || !bearerHeader.startsWith("Bearer ")) return Optional.empty();
        try {
            Claims claims = jwt.parse(bearerHeader.substring(7).trim());
            Optional<User> user = users.findByUsernameIgnoreCaseOrEmailIgnoreCase(claims.getSubject(), claims.getSubject());
            if (user.isEmpty()) return Optional.empty();
            // Tokens minted before the last password change are revoked.
            if (user.get().getPasswordChangedAt() != null && claims.getIssuedAt() != null
                    && claims.getIssuedAt().toInstant().isBefore(user.get().getPasswordChangedAt())) return Optional.empty();
            return Optional.of(new UsernamePasswordAuthenticationToken(user.get().getUsername(), null,
                    List.of(new SimpleGrantedAuthority("USER"))));
        } catch (RuntimeException ex) {
            return Optional.empty();
        }
    }
}
