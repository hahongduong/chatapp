# Rinchat

Ứng dụng nhắn tin thời gian thực full-stack: **Spring Boot 3 / Java 21** + **WebSocket (STOMP)** + **MySQL**, frontend là **SPA thuần ES Modules** (không framework, không build step) với design system riêng, hỗ trợ sáng/tối và mobile.

```
Frontend_chat_app/   SPA tĩnh, phục vụ bởi Nginx (proxy /api, /ws, Swagger tới backend)
chat_app/            Backend Spring Boot: REST API, STOMP, JPA, JWT, lưu trữ tệp
docker-compose.yml   MySQL + backend + frontend, chạy bằng một lệnh
```

## Tính năng

**Nhắn tin**
- Chat riêng 1-1 (chỉ giữa bạn bè) và **nhóm chat** với phân quyền **Trưởng nhóm / Quản trị viên / Thành viên**: đổi tên, mô tả, ảnh nhóm, thêm/xóa thành viên, chuyển quyền trưởng nhóm, tự chuyển quyền khi trưởng nhóm rời đi.
- **Trả lời** trích dẫn (bấm để nhảy tới tin gốc), **sửa**, **thu hồi**, **biểu cảm** (toggle, đếm theo người), **ghim** tin nhắn, định dạng `**đậm**`, `` `code` ``, tự nhận link.
- **Gửi ảnh & tệp** (≤ 10 MB): kéo-thả, dán từ clipboard, thanh tiến trình upload, xem ảnh phóng to, thư viện ảnh/tệp đã chia sẻ.
- **Gửi lạc quan (optimistic UI)**: tin hiện ngay, được ghép với bản ghi từ server qua `clientId`; tin lỗi có nút *Thử lại / Xóa*.
- **Đã xem**: con trỏ đọc theo từng thành viên (`lastReadMessageId`) → "Đã xem" trong chat riêng, avatar người đã xem trong nhóm, đếm chưa đọc chính xác, vạch "Tin nhắn mới".
- **Đang nhập…**, **trạng thái trực tuyến** và "hoạt động X phút trước".
- **Tìm kiếm toàn văn** trong một cuộc trò chuyện hoặc mọi nơi, **command palette Ctrl+K**.
- Tắt thông báo / ghim cuộc trò chuyện, thông báo desktop + âm báo, tiêu đề tab hiển thị số tin chưa đọc.
- Cuộn vô hạn lịch sử bằng **keyset pagination**, nút "tin mới" khi đang cuộn lên.

**Bạn bè & tài khoản**
- Lời mời kết bạn (gửi / chấp nhận / từ chối / thu hồi), hủy kết bạn, danh sách đang hoạt động.
- Tìm người theo tên, username hoặc email kèm **số bạn chung**; **gợi ý kết bạn** dựa trên bạn của bạn.
- Hồ sơ: ảnh đại diện, tên hiển thị, giới thiệu; đổi mật khẩu với thước đo độ mạnh.

**Bảo mật & vận hành**
- JWT stateless dùng chung cho HTTP và STOMP; **đổi mật khẩu thu hồi mọi token cũ**.
- **Rate limiting** (gửi tin, upload, đăng ký, lời mời kết bạn) và **khóa đăng nhập** sau 5 lần sai (trả `429` + `Retry-After`).
- Phân quyền chặt ở mọi endpoint/đích STOMP (chỉ thành viên mới đọc/gửi; client chỉ được SUBSCRIBE hàng đợi của chính mình).
- Tệp lưu theo khóa UUID, kiểm tra quyền sở hữu khi gửi, phục vụ với `nosniff`, CSP và `Content-Disposition: attachment` cho tệp không phải ảnh (chống XSS qua upload).
- **Swagger UI** tại `/swagger-ui/index.html`, health check tại `/actuator/health`, xử lý lỗi thống nhất (`ErrorDto`).

## Kiến trúc

### Backend (`chat_app/`)

| Tầng | Điểm đáng chú ý |
|---|---|
| `controller/` | REST theo tài nguyên: `/api/auth`, `/users`, `/friends`, `/friend-requests`, `/conversations`, `/messages`, `/files` |
| `service/` | Nghiệp vụ trong transaction; `MessageAssembler` nạp reactions theo lô; `SystemMessages` lưu sự kiện nhóm dạng JSON để client tự dịch |
| `support/RealtimePublisher` | Chỉ phát sự kiện **sau khi transaction commit** — client không bao giờ nhận dữ liệu bị rollback |
| `repository/` | Truy vấn fetch-join, tóm tắt hộp thư tính theo lô (tin cuối + số chưa đọc cho mọi hội thoại bằng một số query cố định, không N+1) |
| `security/` | `TokenAuthenticator` dùng chung cho filter HTTP và interceptor STOMP |
| `storage/` | Interface `FileStorage` (bản local; dễ thay bằng S3) |

**Sự kiện realtime** — mọi thứ đi qua một hàng đợi riêng `/user/queue/events` với phong bì có kiểu:

```json
{ "type": "MESSAGE_CREATED", "conversationId": 12, "payload": { ... }, "timestamp": "..." }
```

`MESSAGE_CREATED`, `MESSAGE_UPDATED`, `READ`, `TYPING`, `PRESENCE`, `CONVERSATION_UPSERTED`, `CONVERSATION_REMOVED`, `FRIEND_REQUEST`, `FRIEND_ADDED`, `FRIEND_REMOVED`, `ERROR`.
Client gửi tin qua `SEND /app/chat` (hoặc REST) và trạng thái nhập qua `/app/typing`.

### Frontend (`Frontend_chat_app/`)

- `js/core/store.js` — state trung tâm + pub/sub theo chủ đề, gộp render bằng `requestAnimationFrame` (có timer dự phòng cho tab chạy nền).
- `js/core/actions.js` — mọi lời gọi API và reducer cho sự kiện realtime (gửi lạc quan, retry, đánh dấu đã đọc có debounce).
- `js/core/dom.js` — `patchList` đối chiếu danh sách theo key: chỉ cập nhật node thay đổi, giữ vị trí cuộn khi nạp tin cũ.
- `js/core/realtime.js` — STOMP client tự kết nối lại; khi kết nối lại sẽ đồng bộ bù dữ liệu bị lỡ.
- `js/views/*` — sidebar, chat, panel thông tin, bạn bè, khám phá, cài đặt, palette, hộp thoại.
- `css/base.css` (design tokens sáng/tối, component) và `css/app.css` (layout, responsive ≤ 900px).

## Chạy bằng Docker (khuyến nghị)

Sao chép `.env.docker.example` thành `.env`, đặt mật khẩu database và JWT secret mạnh, rồi:

```powershell
docker compose up --build -d
```

Mở `http://localhost`. API docs: `http://localhost/swagger-ui/index.html`. Database nằm trong volume `mysql_data`, tệp upload trong volume `uploads`; `docker compose down -v` sẽ xóa cả hai.

Khi deploy với domain, đặt `CHAT_ALLOWED_ORIGINS` thành origin đầy đủ (vd. `https://chat.example.com`) và cấu hình HTTPS ở reverse proxy bên ngoài.

## Chạy khi phát triển

Backend cần **JDK 21** và MySQL. Tạo `chat_app/.env` từ `.env.example`, rồi:

```powershell
cd chat_app; .\mvnw.cmd spring-boot:run
```

Frontend (terminal thứ hai), mở `http://localhost:5500` — `js/config.js` tự trỏ API tới `http://localhost:8080` khi chạy ở cổng 5500:

```powershell
cd Frontend_chat_app; py -m http.server 5500
```

## Kiểm thử

```powershell
cd chat_app; .\mvnw.cmd test
```

12 integration test (Spring Boot + H2 chế độ MySQL) chạy qua HTTP và STOMP thật: đăng ký/đăng nhập, khóa đăng nhập, thu hồi token khi đổi mật khẩu, lời mời kết bạn, bạn chung & gợi ý, con trỏ đã đọc, keyset pagination, trả lời/sửa/biểu cảm/ghim/tìm kiếm/thu hồi, upload an toàn, vòng đời nhóm và phân quyền, sự kiện STOMP có kiểu.

Không có JDK 21 trên máy? Chạy trong Docker:

```powershell
docker run --rm -v "${PWD}/chat_app:/app" -v rinchat-m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

## Deploy

- Railway: [RAILWAY.md](RAILWAY.md) (cần Volume cho thư mục upload).
- Render: [RENDER.md](RENDER.md).
