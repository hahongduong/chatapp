# Rinchat — Frontend

SPA thuần ES Modules (không framework, không build step). Mở `index.html` cần đăng nhập; `login.html` và `register.html` là trang xác thực riêng.

```
css/base.css      design tokens (sáng/tối) và component dùng chung
css/app.css       layout ứng dụng, responsive
css/auth.css      trang đăng nhập / đăng ký
js/app.js         khởi động, router hash (#/c/:id, #/friends, #/discover, #/settings/:section), phím tắt
js/core/          api, store, realtime (STOMP), actions, dom (patchList), format, i18n, icons
js/ui/            avatar, modal, menu, toast, lightbox
js/views/         sidebar, chat, info, dialogs, palette, friends, discover, settings
```

## Chạy khi phát triển

Backend chạy tại `http://localhost:8080`, rồi tại thư mục này:

```powershell
py -m http.server 5500
```

Mở `http://localhost:5500`. Ở cổng 5500, `js/config.js` tự gọi API tại `http://localhost:8080`; ở nơi khác (Docker/Nginx) dùng cùng origin. Backend chỉ chấp nhận các origin trong `CHAT_ALLOWED_ORIGINS`.

Phím tắt: `Ctrl K` tìm nhanh, `Alt ↑/↓` chuyển cuộc trò chuyện, `↑` sửa tin gần nhất, `Esc` hủy trả lời/sửa.
