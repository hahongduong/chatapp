package com.chatapp;

import com.chatapp.support.RateLimiter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

import java.lang.reflect.Type;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:chatapp;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop", "spring.jpa.show-sql=false",
        "jwt.secret=integration-test-secret-key-at-least-32-bytes", "jwt.expiration=86400000",
        "chat.storage.dir=target/test-uploads"})
@AutoConfigureMockMvc
class ChatApplicationIntegrationTest {
    private static final String[] TABLES = {"message_reactions", "messages", "stored_files", "conversation_members",
            "conversations", "friendships", "friend_requests", "users"};

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired RateLimiter rateLimiter;
    @LocalServerPort int port;

    @BeforeEach
    void cleanDatabase() {
        rateLimiter.clear();
        jdbc.execute("SET REFERENTIAL_INTEGRITY FALSE");
        for (String table : TABLES) jdbc.execute("TRUNCATE TABLE " + table);
        jdbc.execute("SET REFERENTIAL_INTEGRITY TRUE");
    }

    // ------------------------------------------------------------------ auth

    @Test
    void registrationLoginAndDuplicateCredentialsAreValidated() throws Exception {
        mvc.perform(get("/")).andExpect(status().is3xxRedirection());
        String payload = "{\"username\":\"alice\",\"email\":\"alice@example.com\",\"displayName\":\"Alice\",\"password\":\"Password123\"}";
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.user.password").doesNotExist())
                .andExpect(jsonPath("$.expiresIn").value(86400));
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"alicia\",\"email\":\"alice@example.com\",\"displayName\":\"Alicia\",\"password\":\"Password123\"}"))
                .andExpect(status().isBadRequest());
        login("alice@example.com", "Password123").andExpect(status().isOk()).andExpect(jsonPath("$.token").isNotEmpty());
        login("alice", "wrong-password").andExpect(status().isUnauthorized());
    }

    @Test
    void repeatedFailedLoginsAreThrottled() throws Exception {
        register("alice", "alice@example.com", "Alice");
        for (int i = 0; i < 5; i++) login("alice", "wrong-password").andExpect(status().isUnauthorized());
        // Even the correct password is refused while the window is closed.
        login("alice", "Password123").andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
    }

    @Test
    void changingPasswordRevokesOlderTokens() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Thread.sleep(1100); // JWT iat has second precision
        mvc.perform(put("/api/users/me/password").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"nope\",\"newPassword\":\"NewPassword456\"}")).andExpect(status().isBadRequest());
        mvc.perform(put("/api/users/me/password").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"Password123\",\"newPassword\":\"NewPassword456\"}")).andExpect(status().isNoContent());
        mvc.perform(get("/api/users/me").header("Authorization", alice.auth())).andExpect(status().isUnauthorized());
        login("alice", "NewPassword456").andExpect(status().isOk());
    }

    @Test
    void usersCanOnlyUpdateTheirOwnProfile() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        mvc.perform(put("/api/users/me").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"Alice A\",\"avatarUrl\":\"https://example.com/a.png\",\"bio\":\"Coffee first\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Alice A"))
                .andExpect(jsonPath("$.bio").value("Coffee first")).andExpect(jsonPath("$.email").value("alice@example.com"));
        mvc.perform(get("/api/users/me").header("Authorization", bob.auth())).andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Bob"));
    }

    // ------------------------------------------------------------------ friends

    @Test
    void friendRequestsCanBeRejectedCancelledAndFriendshipsRemoved() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        Account charlie = register("charlie", "charlie@example.com", "Charlie");
        mvc.perform(post("/api/friend-requests/" + alice.id()).header("Authorization", alice.auth())).andExpect(status().isBadRequest());
        mvc.perform(post("/api/friend-requests/" + bob.id()).header("Authorization", alice.auth())).andExpect(status().isCreated());
        long id = firstReceivedRequest(bob);
        mvc.perform(put("/api/friend-requests/" + id + "/accept").header("Authorization", charlie.auth())).andExpect(status().isNotFound());
        mvc.perform(delete("/api/friend-requests/" + id).header("Authorization", charlie.auth())).andExpect(status().isNotFound());
        mvc.perform(delete("/api/friend-requests/" + id).header("Authorization", alice.auth())).andExpect(status().isNoContent());
        mvc.perform(delete("/api/friend-requests/" + id).header("Authorization", alice.auth())).andExpect(status().isBadRequest());

        mvc.perform(post("/api/friend-requests/" + bob.id()).header("Authorization", alice.auth())).andExpect(status().isCreated());
        mvc.perform(put("/api/friend-requests/" + firstReceivedRequest(bob) + "/reject").header("Authorization", bob.auth())).andExpect(status().isOk());
        mvc.perform(get("/api/friends").header("Authorization", alice.auth())).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());

        befriend(alice, bob);
        mvc.perform(delete("/api/friends/" + bob.id()).header("Authorization", alice.auth())).andExpect(status().isNoContent());
        mvc.perform(delete("/api/friends/" + bob.id()).header("Authorization", charlie.auth())).andExpect(status().isNotFound());
    }

    @Test
    void searchReportsRelationshipAndSuggestionsRankMutualFriends() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        Account carol = register("carol", "carol@example.com", "Carol");
        Account dave = register("dave", "dave@example.com", "Dave");
        befriend(alice, bob);
        befriend(alice, carol);
        befriend(bob, dave);
        befriend(carol, dave);
        mvc.perform(get("/api/users/search").param("keyword", "dave").header("Authorization", alice.auth()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].friendshipStatus").value("NONE"))
                .andExpect(jsonPath("$[0].mutualFriends").value(2)).andExpect(jsonPath("$[0].email").doesNotExist());
        mvc.perform(get("/api/users/suggestions").header("Authorization", alice.auth()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].username").value("dave"));
        mvc.perform(get("/api/users/search").param("keyword", "%").header("Authorization", alice.auth()))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
    }

    // ------------------------------------------------------------------ private chat

    @Test
    void privateConversationEnforcesMembershipAndTracksReadPointers() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        Account mallory = register("mallory", "mallory@example.com", "Mallory");
        mvc.perform(post("/api/conversations/private/" + bob.id()).header("Authorization", alice.auth())).andExpect(status().isForbidden());
        befriend(alice, bob);

        long conversationId = privateConversation(alice, bob);
        mvc.perform(post("/api/conversations/private/" + bob.id()).header("Authorization", alice.auth()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(conversationId));
        long first = send(alice, conversationId, "{\"content\":\"Hello Bob\"}").get("id").asLong();
        send(alice, conversationId, "{\"content\":\"Are you there?\"}");

        mvc.perform(get("/api/conversations/" + conversationId + "/messages").header("Authorization", mallory.auth())).andExpect(status().isForbidden());
        mvc.perform(get("/api/conversations").header("Authorization", bob.auth()))
                .andExpect(jsonPath("$[0].unreadCount").value(2)).andExpect(jsonPath("$[0].otherUser.username").value("alice"))
                .andExpect(jsonPath("$[0].lastMessage.content").value("Are you there?"));
        mvc.perform(get("/api/conversations").header("Authorization", alice.auth())).andExpect(jsonPath("$[0].unreadCount").value(0));

        mvc.perform(put("/api/messages/" + first + "/read").header("Authorization", bob.auth()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.lastReadMessageId").value(first));
        mvc.perform(get("/api/conversations").header("Authorization", bob.auth())).andExpect(jsonPath("$[0].unreadCount").value(1));
        mvc.perform(put("/api/conversations/" + conversationId + "/read").header("Authorization", bob.auth())).andExpect(status().isOk());
        mvc.perform(get("/api/conversations").header("Authorization", bob.auth())).andExpect(jsonPath("$[0].unreadCount").value(0));
        mvc.perform(get("/api/conversations/" + conversationId).header("Authorization", alice.auth()))
                .andExpect(jsonPath("$.members[?(@.user.username=='bob')].lastReadMessageId").value(hasItem(greaterThan((int) first))));

        // Unfriending blocks new private messages but keeps history readable.
        mvc.perform(delete("/api/friends/" + bob.id()).header("Authorization", alice.auth())).andExpect(status().isNoContent());
        mvc.perform(post("/api/conversations/" + conversationId + "/messages").header("Authorization", alice.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"hi\"}")).andExpect(status().isForbidden());
        mvc.perform(get("/api/conversations/" + conversationId + "/messages").header("Authorization", bob.auth())).andExpect(status().isOk());
    }

    @Test
    void historyUsesKeysetPagination() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        befriend(alice, bob);
        long conversationId = privateConversation(alice, bob);
        for (int i = 1; i <= 5; i++) send(alice, conversationId, "{\"content\":\"m" + i + "\"}");

        JsonNode newest = body(mvc.perform(get("/api/conversations/" + conversationId + "/messages").param("size", "3").header("Authorization", bob.auth())));
        assertEquals(List.of("m3", "m4", "m5"), contents(newest.get("items")));
        assertTrue(newest.get("hasMore").asBoolean());
        JsonNode older = body(mvc.perform(get("/api/conversations/" + conversationId + "/messages").param("size", "3")
                .param("before", newest.get("nextCursor").asText()).header("Authorization", bob.auth())));
        assertEquals(List.of("m1", "m2"), contents(older.get("items")));
        assertFalse(older.get("hasMore").asBoolean());
    }

    @Test
    void messagesSupportRepliesEditsReactionsPinsSearchAndUnsend() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        befriend(alice, bob);
        long conversationId = privateConversation(alice, bob);
        long original = send(alice, conversationId, "{\"content\":\"Lunch at noon?\"}").get("id").asLong();
        JsonNode reply = send(bob, conversationId, "{\"content\":\"Sounds good\",\"replyToId\":" + original + "}");
        assertEquals(original, reply.get("replyTo").get("id").asLong());
        assertEquals("Lunch at noon?", reply.get("replyTo").get("content").asText());

        mvc.perform(patch("/api/messages/" + original).header("Authorization", bob.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"hacked\"}")).andExpect(status().isForbidden());
        mvc.perform(patch("/api/messages/" + original).header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"Lunch at 12:30?\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.edited").value(true));

        mvc.perform(post("/api/messages/" + original + "/reactions").header("Authorization", bob.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"emoji\":\"👍\"}")).andExpect(jsonPath("$.reactions[0].emoji").value("👍")).andExpect(jsonPath("$.reactions[0].count").value(1));
        mvc.perform(post("/api/messages/" + original + "/reactions").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"emoji\":\"👍\"}")).andExpect(jsonPath("$.reactions[0].count").value(2));
        mvc.perform(post("/api/messages/" + original + "/reactions").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"emoji\":\"👍\"}")).andExpect(jsonPath("$.reactions[0].count").value(1));
        mvc.perform(post("/api/messages/" + original + "/reactions").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"emoji\":\"<script>\"}")).andExpect(status().isBadRequest());

        mvc.perform(put("/api/messages/" + original + "/pin").header("Authorization", bob.auth())).andExpect(jsonPath("$.pinned").value(true));
        mvc.perform(get("/api/conversations/" + conversationId + "/pinned").header("Authorization", alice.auth()))
                .andExpect(jsonPath("$[0].id").value(original));

        mvc.perform(get("/api/messages/search").param("q", "12:30").header("Authorization", bob.auth()))
                .andExpect(jsonPath("$[0].message.id").value(original)).andExpect(jsonPath("$[0].conversationName").value("Alice"));

        mvc.perform(delete("/api/messages/" + original).header("Authorization", bob.auth())).andExpect(status().isForbidden());
        mvc.perform(delete("/api/messages/" + original).header("Authorization", alice.auth()))
                .andExpect(jsonPath("$.deleted").value(true)).andExpect(jsonPath("$.content").value(""))
                .andExpect(jsonPath("$.reactions").isEmpty()).andExpect(jsonPath("$.pinned").value(false));
        mvc.perform(get("/api/messages/search").param("q", "12:30").header("Authorization", bob.auth())).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get("/api/conversations/" + conversationId + "/messages").header("Authorization", bob.auth()))
                .andExpect(jsonPath("$.items[?(@.id==" + reply.get("id").asLong() + ")].replyTo.deleted").value(hasItem(true)));
    }

    @Test
    void attachmentsAreUploadedSentAndServedSafely() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        befriend(alice, bob);
        long conversationId = privateConversation(alice, bob);

        MockMultipartFile png = new MockMultipartFile("file", "photo.png", "image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G', 1, 2, 3});
        JsonNode image = body(mvc.perform(multipart("/api/files").file(png).header("Authorization", alice.auth())).andExpect(status().isCreated()));
        assertTrue(image.get("image").asBoolean());
        mvc.perform(post("/api/conversations/" + conversationId + "/messages").header("Authorization", bob.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"attachmentId\":\"" + image.get("id").asText() + "\"}")).andExpect(status().isForbidden());
        send(alice, conversationId, "{\"content\":\"\",\"attachmentId\":\"" + image.get("id").asText() + "\"}");
        mvc.perform(get("/api/conversations/" + conversationId + "/media").header("Authorization", bob.auth()))
                .andExpect(jsonPath("$[0].messageType").value("IMAGE")).andExpect(jsonPath("$[0].attachment.name").value("photo.png"));
        mvc.perform(get(image.get("url").asText())).andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png")).andExpect(header().string("X-Content-Type-Options", "nosniff"));

        MockMultipartFile html = new MockMultipartFile("file", "../../evil.html", "text/html", "<script>alert(1)</script>".getBytes());
        JsonNode doc = body(mvc.perform(multipart("/api/files").file(html).header("Authorization", alice.auth())).andExpect(status().isCreated()));
        assertEquals("evil.html", doc.get("name").asText());
        mvc.perform(get(doc.get("url").asText())).andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/octet-stream"))
                .andExpect(header().string("Content-Disposition", startsWith("attachment")));
        mvc.perform(get("/api/files/not-a-uuid")).andExpect(status().isNotFound());
    }

    // ------------------------------------------------------------------ groups

    @Test
    void groupLifecycleEnforcesRoles() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        Account carol = register("carol", "carol@example.com", "Carol");
        Account dave = register("dave", "dave@example.com", "Dave");
        befriend(alice, bob);
        befriend(alice, carol);

        mvc.perform(post("/api/conversations/groups").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Team\",\"memberIds\":[" + bob.id() + "," + dave.id() + "]}")).andExpect(status().isForbidden());
        JsonNode group = body(mvc.perform(post("/api/conversations/groups").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Team\",\"memberIds\":[" + bob.id() + "]}")).andExpect(status().isCreated()));
        long groupId = group.get("id").asLong();
        assertEquals("OWNER", group.get("myRole").asText());
        assertEquals(2, group.get("memberCount").asInt());

        mvc.perform(patch("/api/conversations/" + groupId).header("Authorization", bob.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Mine now\"}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/conversations/" + groupId + "/members").header("Authorization", alice.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"userIds\":[" + carol.id() + "]}")).andExpect(status().isOk()).andExpect(jsonPath("$.members.length()").value(3));
        mvc.perform(get("/api/conversations/" + groupId + "/messages").header("Authorization", dave.auth())).andExpect(status().isForbidden());

        send(bob, groupId, "{\"content\":\"hi team\"}");
        send(bob, groupId, "{\"content\":\"standup?\"}");
        mvc.perform(get("/api/conversations").header("Authorization", carol.auth()))
                .andExpect(jsonPath("$[0].type").value("GROUP")).andExpect(jsonPath("$[0].unreadCount").value(2));

        mvc.perform(put("/api/conversations/" + groupId + "/members/" + bob.id() + "/role").header("Authorization", alice.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ADMIN\"}")).andExpect(status().isOk());
        mvc.perform(patch("/api/conversations/" + groupId).header("Authorization", bob.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Core team\"}")).andExpect(jsonPath("$.name").value("Core team"));
        mvc.perform(delete("/api/conversations/" + groupId + "/members/" + alice.id()).header("Authorization", bob.auth())).andExpect(status().isForbidden());
        mvc.perform(delete("/api/conversations/" + groupId + "/members/" + carol.id()).header("Authorization", bob.auth())).andExpect(status().isNoContent());

        // Owner leaves: the admin inherits ownership.
        mvc.perform(delete("/api/conversations/" + groupId + "/members/" + alice.id()).header("Authorization", alice.auth())).andExpect(status().isNoContent());
        mvc.perform(get("/api/conversations/" + groupId).header("Authorization", bob.auth())).andExpect(jsonPath("$.myRole").value("OWNER"));
        JsonNode timeline = body(mvc.perform(get("/api/conversations/" + groupId + "/messages").header("Authorization", bob.auth())));
        List<String> events = new java.util.ArrayList<>();
        timeline.get("items").forEach(m -> { if ("SYSTEM".equals(m.get("messageType").asText())) events.add(m.get("content").asText()); });
        assertTrue(events.stream().anyMatch(e -> e.contains("GROUP_CREATED")));
        assertTrue(events.stream().anyMatch(e -> e.contains("MEMBER_LEFT")));

        mvc.perform(put("/api/conversations/" + groupId + "/settings").header("Authorization", bob.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"muted\":true,\"pinned\":true}")).andExpect(jsonPath("$.muted").value(true)).andExpect(jsonPath("$.pinned").value(true));
    }

    // ------------------------------------------------------------------ realtime

    @Test
    void stompDeliversTypedEventsToConversationMembers() throws Exception {
        Account alice = register("alice", "alice@example.com", "Alice");
        Account bob = register("bob", "bob@example.com", "Bob");
        befriend(alice, bob);
        long conversationId = privateConversation(alice, bob);

        BlockingQueue<Map<?, ?>> bobEvents = new LinkedBlockingQueue<>();
        BlockingQueue<Map<?, ?>> aliceEvents = new LinkedBlockingQueue<>();
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        client.setMessageConverter(new MappingJackson2MessageConverter());
        StompSession bobSession = connect(client, bob, bobEvents);
        StompSession aliceSession = connect(client, alice, aliceEvents);
        Thread.sleep(300); // let both subscriptions register

        aliceSession.send("/app/typing", Map.of("conversationId", conversationId, "typing", true));
        Map<?, ?> typing = next(bobEvents, "TYPING");
        assertEquals(Boolean.TRUE, ((Map<?, ?>) typing.get("payload")).get("typing"));

        aliceSession.send("/app/chat", Map.of("conversationId", conversationId, "content", "Hello Bob", "clientId", "tmp-1"));
        Map<?, ?> created = (Map<?, ?>) next(bobEvents, "MESSAGE_CREATED").get("payload");
        assertEquals("Hello Bob", created.get("content"));
        assertEquals(alice.id(), ((Number) created.get("senderId")).longValue());
        assertEquals("tmp-1", ((Map<?, ?>) next(aliceEvents, "MESSAGE_CREATED").get("payload")).get("clientId"));

        mvc.perform(put("/api/conversations/" + conversationId + "/read").header("Authorization", bob.auth())).andExpect(status().isOk());
        Map<?, ?> read = (Map<?, ?>) next(aliceEvents, "READ").get("payload");
        assertEquals(bob.id(), ((Number) read.get("userId")).longValue());

        aliceSession.send("/app/chat", Map.of("conversationId", 999999, "content", "nope"));
        assertNotNull(next(aliceEvents, "ERROR"));

        aliceSession.disconnect();
        bobSession.disconnect();
        client.stop();
    }

    // ------------------------------------------------------------------ helpers

    private Map<?, ?> next(BlockingQueue<Map<?, ?>> queue, String type) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            Map<?, ?> event = queue.poll(500, TimeUnit.MILLISECONDS);
            if (event != null && type.equals(event.get("type"))) return event;
        }
        fail("Expected a " + type + " event");
        return null;
    }

    private StompSession connect(WebSocketStompClient client, Account account, BlockingQueue<Map<?, ?>> received) throws Exception {
        StompHeaders connectHeaders = new StompHeaders();
        connectHeaders.add("Authorization", account.auth());
        StompSessionHandlerAdapter handler = new StompSessionHandlerAdapter() {
            @Override
            public void afterConnected(StompSession session, StompHeaders headers) {
                session.subscribe("/user/queue/events", new StompFrameHandler() {
                    @Override public Type getPayloadType(StompHeaders headers) { return Map.class; }
                    @Override public void handleFrame(StompHeaders headers, Object payload) { received.offer((Map<?, ?>) payload); }
                });
            }
        };
        return client.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), connectHeaders, handler).get(10, TimeUnit.SECONDS);
    }

    private ResultActions login(String identifier, String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("identifier", identifier, "password", password))));
    }

    private Account register(String username, String email, String displayName) throws Exception {
        String payload = json.writeValueAsString(Map.of("username", username, "email", email, "displayName", displayName, "password", "Password123"));
        JsonNode result = body(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isCreated()));
        return new Account(result.get("user").get("id").asLong(), username, result.get("token").asText());
    }

    private void befriend(Account from, Account to) throws Exception {
        mvc.perform(post("/api/friend-requests/" + to.id()).header("Authorization", from.auth())).andExpect(status().isCreated());
        mvc.perform(put("/api/friend-requests/" + firstReceivedRequest(to) + "/accept").header("Authorization", to.auth())).andExpect(status().isOk());
    }

    private long firstReceivedRequest(Account account) throws Exception {
        return body(mvc.perform(get("/api/friend-requests/received").header("Authorization", account.auth()))).get(0).get("id").asLong();
    }

    private long privateConversation(Account a, Account b) throws Exception {
        return body(mvc.perform(post("/api/conversations/private/" + b.id()).header("Authorization", a.auth())).andExpect(status().isCreated())).get("id").asLong();
    }

    private JsonNode send(Account sender, long conversationId, String payload) throws Exception {
        return body(mvc.perform(post("/api/conversations/" + conversationId + "/messages").header("Authorization", sender.auth())
                .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isCreated()));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    private static List<String> contents(JsonNode items) {
        List<String> out = new java.util.ArrayList<>();
        items.forEach(i -> out.add(i.get("content").asText()));
        return out;
    }

    private record Account(long id, String username, String token) {
        String auth() { return "Bearer " + token; }
    }
}
