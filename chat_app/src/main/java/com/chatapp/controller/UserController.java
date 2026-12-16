package com.chatapp.controller;

import com.chatapp.dto.ApiDtos.*;
import com.chatapp.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Users")
@RestController
@RequestMapping("/api/users")
public class UserController {
    private final UserService users;

    public UserController(UserService users) { this.users = users; }

    @GetMapping("/me")
    public ProfileDto me(Authentication auth) { return users.me(auth); }

    @PutMapping("/me")
    public ProfileDto update(@Valid @RequestBody ProfileUpdateRequest body, Authentication auth) { return users.update(body, auth); }

    @Operation(summary = "Change password; every previously issued token is revoked")
    @PutMapping("/me/password")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest body, Authentication auth) {
        users.changePassword(body, auth);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/search")
    public List<SearchUserDto> search(@RequestParam(required = false) String keyword, Authentication auth) { return users.search(keyword, auth); }

    @Operation(summary = "People you may know, ranked by mutual friends")
    @GetMapping("/suggestions")
    public List<SearchUserDto> suggestions(Authentication auth) { return users.suggestions(auth); }

    @GetMapping("/{id}")
    public UserDto get(@PathVariable Long id) { return users.get(id); }
}
