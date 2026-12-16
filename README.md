<div align="center">

# 💬 Rinchat

**Ứng dụng nhắn tin thời gian thực — chat riêng, nhóm chat, gửi ảnh & tệp, đồng bộ tức thì trên mọi thiết bị.**

![Java](https://img.shields.io/badge/Java-21-ED8B00?style=for-the-badge&logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-3-6DB33F?style=for-the-badge&logo=springboot&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-STOMP-4F46E5?style=for-the-badge)
![MySQL](https://img.shields.io/badge/MySQL-8.4-4479A1?style=for-the-badge&logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-ES_Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)

[Tính năng](#-tính-năng) •
[Bắt đầu nhanh](#-bắt-đầu-nhanh) •
[Hướng dẫn sử dụng](#-hướng-dẫn-sử-dụng) •
[Kiến trúc](#-kiến-trúc) •
[Kiểm thử](#-kiểm-thử) •
[Deploy](#-deploy)

<br>

<img src="docs/screenshots/chat-group.png" alt="Giao diện nhóm chat của Rinchat" width="100%">

</div>

---

## ✨ Tính năng

<table>
<tr>
<td width="50%" valign="top">

### 💬 Nhắn tin
- Chat **1-1** giữa bạn bè và **nhóm chat** có phân quyền
- **Trả lời**, **sửa**, **thu hồi**, **ghim** tin nhắn
- **Biểu cảm** 👍 ❤️ 😂 🔥 🎉 …
- Định dạng `**đậm**`, `` `code` ``, tự nhận link
- Gửi **ảnh & tệp** ≤ 10 MB: kéo-thả, dán từ clipboard
- **Đã xem**, **đang nhập…**, trạng thái **trực tuyến**

</td>
<td width="50%" valign="top">

### 👥 Bạn bè & tài khoản
- Gửi / chấp nhận / từ chối / thu hồi **lời mời kết bạn**
- Tìm người theo tên, username, email
- **Gợi ý kết bạn** dựa trên bạn chung
- Hồ sơ: ảnh đại diện, tên hiển thị, giới thiệu
- Đổi mật khẩu kèm thước đo độ mạnh
- Giao diện **sáng / tối**, hỗ trợ **mobile**

</td>
</tr>
<tr>
<td width="50%" valign="top">

### ⚡ Trải nghiệm
- **Ctrl + K** — tìm nhanh người, nhóm, tin nhắn
- **Gửi lạc quan**: tin hiện ngay, lỗi thì *Thử lại*
- Tìm kiếm toàn văn trong một hoặc mọi cuộc trò chuyện
- Cuộn vô hạn lịch sử, vạch "Tin nhắn mới"
- Thông báo desktop, âm báo, số chưa đọc trên tab

</td>
<td width="50%" valign="top">

### 🔒 Bảo mật
- JWT dùng chung cho HTTP và WebSocket
- Đổi mật khẩu → **thu hồi mọi phiên cũ**
- **Rate limit** + khóa đăng nhập sau 5 lần sai
- Phân quyền chặt ở mọi endpoint và kênh STOMP
- Tệp upload chống XSS (`nosniff`, CSP, tải xuống)

</td>
</tr>
</table>

---

## 🚀 Bắt đầu nhanh

### Cách 1 — Docker (khuyến nghị)

> Chỉ cần cài [Docker Desktop](https://www.docker.com/products/docker-desktop/). Không cần Java hay MySQL.

**1.** Tạo file cấu hình từ mẫu, rồi mở `.env` và đổi `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `JWT_SECRET` thành giá trị mạnh của bạn:

```powershell
Copy-Item .env.docker.example .env
```

**2.** Build và chạy toàn bộ (MySQL + backend + frontend):

```powershell
docker compose up --build -d
```

**3.** Mở trình duyệt:

| Trang | Địa chỉ |
|---|---|
| 💬 Ứng dụng | http://localhost |
| 📘 API docs (Swagger) | http://localhost/swagger-ui/index.html |
| ❤️ Health check | http://localhost/actuator/health |

> [!TIP]
> Cổng 80 đã bị chiếm? Đặt `FRONTEND_PORT=8080` (hoặc cổng khác) trong `.env` và thêm `http://localhost:8080` vào `CHAT_ALLOWED_ORIGINS`.

Dừng ứng dụng bằng `docker compose down`. Dữ liệu nằm trong volume `mysql_data` và `uploads`; `docker compose down -v` sẽ **xóa cả hai**.

### Cách 2 — Chạy khi phát triển

Backend cần **JDK 21** và MySQL. Tạo `chat_app/.env` từ `chat_app/.env.example`, rồi:

```powershell
cd chat_app; .\mvnw.cmd spring-boot:run
```

Frontend (terminal thứ hai) — `js/config.js` tự trỏ API tới `http://localhost:8080` khi chạy ở cổng 5500:

```powershell
cd Frontend_chat_app; py -m http.server 5500
```

Mở http://localhost:5500.

---

## 📖 Hướng dẫn sử dụng

### 1. Tạo tài khoản & đăng nhập

Lần đầu vào, bấm **Tạo tài khoản miễn phí**. Điền tên hiển thị, tên tài khoản (chữ, số, `_`), email và mật khẩu từ 8 ký tự trở lên. Lần sau đăng nhập bằng **email hoặc tên tài khoản**.

<table>
<tr>
<td><img src="docs/screenshots/register.png" alt="Trang đăng ký"></td>
<td><img src="docs/screenshots/login.png" alt="Trang đăng nhập"></td>
</tr>
<tr>
<td align="center"><sub>Đăng ký</sub></td>
<td align="center"><sub>Đăng nhập</sub></td>
</tr>
</table>

### 2. Làm quen giao diện

<img src="docs/screenshots/home.png" alt="Màn hình chính" width="100%">

| Vùng | Chức năng |
|---|---|
| **Thanh bên trái** | 💬 Tin nhắn · 👥 Bạn bè · 🧭 Khám phá · ⚙️ Cài đặt · 🔍 Tìm nhanh · 🌙 Đổi giao diện |
| **Danh sách trò chuyện** | Lọc *Tất cả / Chưa đọc / Nhóm*; số tin chưa đọc hiện ở huy hiệu xanh |
| **Khu vực chính** | Nội dung cuộc trò chuyện đang mở, kèm phím tắt gợi ý |

### 3. Kết bạn

Vào **🧭 Khám phá** để tìm người theo tên, `@username` hoặc email. Mục *Những người bạn có thể biết* gợi ý theo **số bạn chung** — bấm **Kết bạn** để gửi lời mời.

<img src="docs/screenshots/discover.png" alt="Trang khám phá và gợi ý kết bạn" width="100%">

Lời mời bạn nhận được nằm ở **👥 Bạn bè → Lời mời**. Bấm **Chấp nhận** hoặc **Từ chối**. Tab *Đã gửi* cho phép thu hồi lời mời của bạn.

<table>
<tr>
<td><img src="docs/screenshots/friends.png" alt="Danh sách bạn bè"></td>
<td><img src="docs/screenshots/friend-requests.png" alt="Lời mời kết bạn"></td>
</tr>
<tr>
<td align="center"><sub>Danh sách bạn bè — bấm <b>Nhắn tin</b> để bắt đầu chat</sub></td>
<td align="center"><sub>Lời mời kết bạn đang chờ</sub></td>
</tr>
</table>

> [!NOTE]
> Chỉ **bạn bè** mới có thể nhắn tin riêng hoặc được thêm vào nhóm.

### 4. Nhắn tin

Gõ tin vào ô **Nhập tin nhắn…** và nhấn <kbd>Enter</kbd> để gửi, <kbd>Shift</kbd> + <kbd>Enter</kbd> để xuống dòng.

<img src="docs/screenshots/message-actions.png" alt="Thao tác trên tin nhắn" width="100%">

| Muốn… | Làm thế nào |
|---|---|
| **Thả biểu cảm** | Rê chuột lên tin → bấm 🙂 |
| **Trả lời** | Rê chuột lên tin → bấm ↩. Bấm vào trích dẫn để nhảy tới tin gốc |
| **Sửa / Thu hồi / Ghim** | Rê chuột lên tin → bấm ⋯ (hoặc nhấn <kbd>↑</kbd> khi ô nhập trống để sửa tin gần nhất) |
| **Gửi ảnh, tệp** | Bấm 📎, **kéo-thả** tệp vào khung chat, hoặc **dán** ảnh bằng <kbd>Ctrl</kbd> + <kbd>V</kbd> |
| **Định dạng** | `**chữ đậm**` → **chữ đậm**, `` `code` `` → `code`; link tự động bấm được |
| **Tìm trong cuộc trò chuyện** | Bấm 🔍 trên thanh tiêu đề |
| **Tắt thông báo / Ghim cuộc trò chuyện** | Bấm 🔔 hoặc dùng panel thông tin bên phải |

Dưới tin cuối của bạn sẽ hiện **Đã xem** (chat riêng) hoặc avatar những người đã xem (nhóm).

### 5. Tạo và quản lý nhóm

Bấm biểu tượng 👥 cạnh tiêu đề **Tin nhắn**, đặt tên nhóm, chọn bạn bè rồi bấm **Tạo nhóm**.

<img src="docs/screenshots/new-group.png" alt="Hộp thoại tạo nhóm mới" width="100%">

Mở **panel thông tin** (nút ▢ góc phải trên) để quản lý nhóm:

- ✏️ **Sửa nhóm** — đổi tên, mô tả, ảnh nhóm
- ➕ **Thêm** thành viên, xóa thành viên khỏi nhóm
- 👑 Phân quyền **Trưởng nhóm / Quản trị viên (QTV) / Thành viên**, chuyển quyền trưởng nhóm
- 📌 Xem **tin nhắn đã ghim**, thư viện **ảnh** và **tệp** đã chia sẻ
- 🚪 **Rời nhóm** — nếu trưởng nhóm rời đi, quyền được tự động chuyển cho người khác

| Quyền | Trưởng nhóm | QTV | Thành viên |
|---|:---:|:---:|:---:|
| Nhắn tin, biểu cảm, ghim | ✅ | ✅ | ✅ |
| Sửa thông tin nhóm, thêm/xóa thành viên | ✅ | ✅ | ❌ |
| Thu hồi tin của người khác | ✅ | ✅ | ❌ |
| Đổi vai trò, chuyển quyền trưởng nhóm | ✅ | ❌ | ❌ |

### 6. Tìm nhanh với Ctrl + K

Nhấn <kbd>Ctrl</kbd> + <kbd>K</kbd> ở bất kỳ đâu để mở **command palette**: nhảy tới cuộc trò chuyện, bạn bè, thao tác nhanh, hoặc **tìm trong mọi tin nhắn**. Dùng <kbd>↑</kbd> <kbd>↓</kbd> để chọn, <kbd>Enter</kbd> để mở.

<img src="docs/screenshots/palette.png" alt="Command palette Ctrl+K" width="100%">

| Phím tắt | Tác dụng |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Tìm nhanh người, nhóm, tin nhắn |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Chuyển sang cuộc trò chuyện trên / dưới |
| <kbd>↑</kbd> (ô nhập trống) | Sửa tin nhắn gần nhất của bạn |
| <kbd>Esc</kbd> | Hủy trả lời / sửa, đóng hộp thoại |

### 7. Cài đặt & giao diện tối

Vào **⚙️ Cài đặt** để đổi ảnh đại diện, tên hiển thị, giới thiệu; đổi mật khẩu ở mục **Bảo mật**; chọn **Sáng / Tối / Theo hệ thống** ở mục **Giao diện**; bật thông báo desktop và âm báo ở mục **Thông báo**.

<table>
<tr>
<td><img src="docs/screenshots/settings.png" alt="Cài đặt hồ sơ"></td>
<td><img src="docs/screenshots/settings-appearance.png" alt="Cài đặt giao diện"></td>
</tr>
<tr>
<td align="center"><sub>Hồ sơ</sub></td>
<td align="center"><sub>Giao diện</sub></td>
</tr>
</table>

<img src="docs/screenshots/chat-dark.png" alt="Giao diện tối" width="100%">

### 8. Trên điện thoại

Giao diện tự chuyển sang bố cục mobile ở màn hình ≤ 900px: danh sách và khung chat hiển thị lần lượt, thanh điều hướng nằm ở dưới.

<p align="center">
  <img src="docs/screenshots/mobile-inbox.png" alt="Danh sách trò chuyện trên mobile" width="300">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-chat.png" alt="Khung chat trên mobile" width="300">
</p>

---

## 🏗 Kiến trúc

```
Frontend_chat_app/   SPA tĩnh, phục vụ bởi Nginx (proxy /api, /ws, Swagger tới backend)
chat_app/            Backend Spring Boot: REST API, STOMP, JPA, JWT, lưu trữ tệp
docker-compose.yml   MySQL + backend + frontend, chạy bằng một lệnh
docs/screenshots/    Ảnh minh họa dùng trong README
```

```mermaid
flowchart LR
    B["🌐 Trình duyệt<br/>SPA ES Modules"] -- "HTTP /api" --> N["Nginx"]
    B <-- "WebSocket /ws (STOMP)" --> N
    N --> S["☕ Spring Boot<br/>REST + STOMP + JWT"]
    S --> D[("🐬 MySQL")]
    S --> F[("📁 Uploads")]
```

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

---

## 🧪 Kiểm thử

```powershell
cd chat_app; .\mvnw.cmd test
```

12 integration test (Spring Boot + H2 chế độ MySQL) chạy qua HTTP và STOMP thật: đăng ký/đăng nhập, khóa đăng nhập, thu hồi token khi đổi mật khẩu, lời mời kết bạn, bạn chung & gợi ý, con trỏ đã đọc, keyset pagination, trả lời/sửa/biểu cảm/ghim/tìm kiếm/thu hồi, upload an toàn, vòng đời nhóm và phân quyền, sự kiện STOMP có kiểu.

Không có JDK 21 trên máy? Chạy trong Docker:

```powershell
docker run --rm -v "${PWD}/chat_app:/app" -v rinchat-m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

---

## ☁️ Deploy

- **Railway**: xem [RAILWAY.md](RAILWAY.md) (cần Volume cho thư mục upload).
- **Render**: xem [RENDER.md](RENDER.md).

Khi deploy với domain, đặt `CHAT_ALLOWED_ORIGINS` thành origin đầy đủ (vd. `https://chat.example.com`) và cấu hình HTTPS ở reverse proxy bên ngoài.

---

<div align="center">
<sub>Rinchat · Spring Boot · WebSocket · MySQL</sub>
</div>
