package com.chatapp.controller;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.service.AuthService;
import com.chatapp.service.CurrentUserService;
import com.chatapp.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@Tag(name = "Auth")
@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService auth;
    private final UserService users;
    private final CurrentUserService current;

    public AuthController(AuthService auth, UserService users, CurrentUserService current) {
        this.auth = auth;
        this.users = users;
        this.current = current;
    }

    @Operation(summary = "Create an account and receive a JWT")
    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        return ResponseEntity.status(HttpStatus.CREATED).body(auth.register(request, http.getRemoteAddr()));
    }

    @Operation(summary = "Sign in with username or email; repeated failures are throttled (HTTP 429)")
    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        return auth.login(request, http.getRemoteAddr());
    }

    @Operation(summary = "Exchange a valid token for a fresh one (sliding session)")
    @PostMapping("/refresh")
    public AuthResponse refresh(Authentication authentication) { return auth.refresh(current.get(authentication)); }

    @GetMapping("/me")
    public ProfileDto me(Authentication authentication) { return users.me(authentication); }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout() { return ResponseEntity.noContent().build(); }
}
