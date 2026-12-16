import { state, on, emit, setPref } from '../core/store.js';
import { api, upload, fileUrl, session } from '../core/api.js';
import { disconnect } from '../core/realtime.js';
import { icon } from '../core/icons.js';
import { escapeHtml, fullDate } from '../core/format.js';
import { avatar } from '../ui/avatar.js';
import { confirmDialog } from '../ui/modal.js';
import { toast, toastError } from '../ui/toast.js';

export function passwordStrength(value) {
  let score = 0;
  if (value.length >= 8) score++;
  if (value.length >= 12) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score++;
  return value ? Math.max(1, score) : 0;
}

const SECTIONS = [
  ['profile', 'user', 'Hồ sơ'],
  ['security', 'lock', 'Bảo mật'],
  ['appearance', 'palette', 'Giao diện'],
  ['notifications', 'bell', 'Thông báo'],
];

export function mountSettings(root) {
  on('view', () => { if (state.view === 'settings') render(); });
  on('prefs', () => { if (state.view === 'settings' && state.settingsSection === 'appearance') render(); });

  function render() {
    const section = SECTIONS.some(s => s[0] === state.settingsSection) ? state.settingsSection : 'profile';
    root.innerHTML = `<div class="page-inner">
      <div class="page-head"><div><h1>Cài đặt</h1><p>Quản lý hồ sơ, bảo mật và trải nghiệm của bạn.</p></div>
        <button class="btn btn-secondary" data-logout>${icon('logout')} Đăng xuất</button></div>
      <div class="settings-layout">
        <nav class="settings-nav">${SECTIONS.map(([key, ico, label]) => `<button class="${key === section ? 'is-active' : ''}" data-section="${key}">${icon(ico)}${label}</button>`).join('')}</nav>
        <div data-panel>${({ profile, security, appearance, notifications })[section]()}</div>
      </div></div>`;
    root.querySelectorAll('[data-section]').forEach(b => b.addEventListener('click', () => { location.hash = `#/settings/${b.dataset.section}`; }));
    root.querySelector('[data-logout]').addEventListener('click', logout);
    ({ profile: bindProfile, security: bindSecurity, appearance: bindAppearance, notifications: bindNotifications })[section]();
  }

  // ---------------------------------------------------------------- profile
  function profile() {
    const me = state.me;
    const groups = [...state.conversations.values()].filter(c => c.type === 'GROUP').length;
    return `<div class="stat-grid">
        <div class="card stat"><b>${state.friends.length}</b><span>Bạn bè</span></div>
        <div class="card stat"><b>${state.conversations.size}</b><span>Cuộc trò chuyện</span></div>
        <div class="card stat"><b>${groups}</b><span>Nhóm</span></div></div>
      <form class="card card-pad" data-profile>
        <div class="card-head"><div><h2>Hồ sơ công khai</h2><p>Thông tin hiển thị với bạn bè và thành viên nhóm.</p></div></div>
        <div class="profile-hero"><div class="avatar-edit" data-avatar-box>${avatar(me, 'xxl')}<button type="button" data-pick aria-label="Đổi ảnh đại diện">${icon('camera', 'icon-sm')}</button><input type="file" accept="image/*" hidden data-file></div>
          <div><div style="font-weight:700;font-size:17px">${escapeHtml(me.displayName)}</div><div class="muted">@${escapeHtml(me.username)} · ${escapeHtml(me.email)}</div>
          <div class="muted" style="font-size:12.5px;margin-top:4px">Tham gia ${escapeHtml(fullDate(me.createdAt).split(' lúc')[0])}</div>
          ${me.avatarUrl ? '<button type="button" class="btn btn-ghost btn-sm" data-remove-avatar style="margin-top:6px;padding:0 8px">Gỡ ảnh</button>' : ''}</div></div>
        <div class="field-row">
          <label class="field"><span class="field-label">Tên hiển thị</span><input class="input" name="displayName" maxlength="80" required value="${escapeHtml(me.displayName)}"></label>
          <label class="field"><span class="field-label">Tên tài khoản</span><input class="input" value="@${escapeHtml(me.username)}" disabled></label>
        </div>
        <label class="field"><span class="field-label">Giới thiệu</span><textarea class="textarea" name="bio" maxlength="280" placeholder="Một vài dòng về bạn…">${escapeHtml(me.bio || '')}</textarea><span class="field-hint" data-bio-count>${(me.bio || '').length}/280</span></label>
        <p class="form-error" data-error></p>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Lưu thay đổi</button></div>
      </form>`;
  }

  function bindProfile() {
    const form = root.querySelector('[data-profile]');
    let avatarUrl = state.me.avatarUrl || null;
    form.bio.addEventListener('input', () => { root.querySelector('[data-bio-count]').textContent = `${form.bio.value.length}/280`; });
    root.querySelector('[data-pick]').addEventListener('click', () => root.querySelector('[data-file]').click());
    root.querySelector('[data-remove-avatar]')?.addEventListener('click', () => save({ avatarUrl: null }));
    root.querySelector('[data-file]').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast('Hãy chọn một tệp ảnh.', { type: 'error' });
      try {
        const box = root.querySelector('[data-avatar-box] .avatar');
        box.innerHTML = '<span class="spinner"></span>';
        avatarUrl = (await upload(file)).url;
        await save({ avatarUrl });
      } catch (err) { toastError(err); render(); }
    });
    form.addEventListener('submit', e => { e.preventDefault(); void save({}); });

    async function save(overrides) {
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        const updated = await api('/api/users/me', { method: 'PUT', body: { displayName: form.displayName.value.trim(), bio: form.bio.value, avatarUrl, ...overrides } });
        state.me = updated;
        session.save(null, updated);
        emit('me');
        toast('Đã lưu hồ sơ', { type: 'success' });
        render();
      } catch (err) { form.querySelector('[data-error]').textContent = err.message; button.disabled = false; }
    }
  }

  // ---------------------------------------------------------------- security
  function security() {
    return `<form class="card card-pad" data-password autocomplete="on">
        <div class="card-head"><div><h2>Đổi mật khẩu</h2><p>Sau khi đổi, mọi phiên đăng nhập khác sẽ bị đăng xuất.</p></div></div>
        <input type="text" name="username" autocomplete="username" value="${escapeHtml(state.me.username)}" hidden>
        <label class="field"><span class="field-label">Mật khẩu hiện tại</span><input class="input" type="password" name="current" autocomplete="current-password" required></label>
        <label class="field"><span class="field-label">Mật khẩu mới</span><input class="input" type="password" name="next" autocomplete="new-password" minlength="8" maxlength="72" required>
          <div class="strength" data-strength><i></i><i></i><i></i><i></i></div><span class="field-hint">Ít nhất 8 ký tự. Nên kết hợp chữ hoa, số và ký tự đặc biệt.</span></label>
        <label class="field"><span class="field-label">Nhập lại mật khẩu mới</span><input class="input" type="password" name="confirm" autocomplete="new-password" required></label>
        <p class="form-error" data-error></p>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Cập nhật mật khẩu</button></div>
      </form>
      <div class="card card-pad">
        <div class="card-head"><div><h2>Phiên đăng nhập</h2><p>Bảo vệ bằng JWT; mã đăng nhập tự gia hạn khi bạn đang sử dụng.</p></div></div>
        <div class="setting-row"><div><h4>Thiết bị này</h4><p>${escapeHtml(navigator.userAgent.includes('Windows') ? 'Windows' : navigator.platform || 'Trình duyệt')} · Đang hoạt động</p></div><span class="tag tag-brand">Hiện tại</span></div>
      </div>`;
  }

  function bindSecurity() {
    const form = root.querySelector('[data-password]');
    form.next.addEventListener('input', () => { root.querySelector('[data-strength]').dataset.level = passwordStrength(form.next.value); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const error = form.querySelector('[data-error]');
      error.textContent = '';
      if (form.next.value.length < 8) return void (error.textContent = 'Mật khẩu mới cần ít nhất 8 ký tự.');
      if (form.next.value !== form.confirm.value) return void (error.textContent = 'Mật khẩu nhập lại chưa khớp.');
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        await api('/api/users/me/password', { method: 'PUT', body: { currentPassword: form.current.value, newPassword: form.next.value } });
        // The current token was revoked; sign in again with the new password.
        const result = await api('/api/auth/login', { method: 'POST', body: { identifier: state.me.username, password: form.next.value } });
        session.save(result.token, result.user);
        form.reset();
        toast('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.', { type: 'success' });
        setTimeout(() => location.reload(), 900);
      } catch (err) { error.textContent = err.message; } finally { button.disabled = false; }
    });
  }

  // ---------------------------------------------------------------- appearance
  function appearance() {
    const t = state.prefs.theme;
    return `<div class="card card-pad">
        <div class="card-head"><div><h2>Giao diện</h2><p>Tùy chỉnh cách Rinchat hiển thị trên thiết bị này.</p></div></div>
        <div class="setting-row"><div><h4>Chủ đề</h4><p>Chọn sáng, tối hoặc theo hệ thống.</p></div>
          <div class="segmented" data-theme-pick>
            <button data-v="light" class="${t === 'light' ? 'is-active' : ''}">${icon('sun', 'icon-sm')} Sáng</button>
            <button data-v="dark" class="${t === 'dark' ? 'is-active' : ''}">${icon('moon', 'icon-sm')} Tối</button>
            <button data-v="system" class="${t === 'system' ? 'is-active' : ''}">${icon('monitor', 'icon-sm')} Hệ thống</button></div></div>
        <div class="setting-row"><div><h4>Nhấn Enter để gửi</h4><p>Tắt để dùng Ctrl + Enter khi gửi tin nhắn.</p></div>
          <label class="switch"><input type="checkbox" data-pref="enterToSend" ${state.prefs.enterToSend ? 'checked' : ''}><span></span></label></div>
      </div>`;
  }
  function bindAppearance() {
    root.querySelectorAll('[data-theme-pick] button').forEach(b => b.addEventListener('click', () => setPref('theme', b.dataset.v)));
    bindPrefSwitches();
  }

  // ---------------------------------------------------------------- notifications
  function notifications() {
    const permission = 'Notification' in window ? Notification.permission : 'unsupported';
    return `<div class="card card-pad">
        <div class="card-head"><div><h2>Thông báo</h2><p>Nhận thông báo khi có tin nhắn mới. Có thể tắt riêng cho từng cuộc trò chuyện.</p></div></div>
        <div class="setting-row"><div><h4>Thông báo trên màn hình</h4><p>${permission === 'denied' ? 'Trình duyệt đang chặn thông báo — hãy cho phép trong cài đặt trang.' : permission === 'unsupported' ? 'Trình duyệt không hỗ trợ.' : 'Hiển thị khi Rinchat đang chạy nền.'}</p></div>
          <label class="switch"><input type="checkbox" data-notify ${state.prefs.notifications && permission === 'granted' ? 'checked' : ''} ${permission === 'denied' || permission === 'unsupported' ? 'disabled' : ''}><span></span></label></div>
        <div class="setting-row"><div><h4>Âm thanh</h4><p>Phát âm báo ngắn khi có tin nhắn mới.</p></div>
          <label class="switch"><input type="checkbox" data-pref="sound" ${state.prefs.sound ? 'checked' : ''}><span></span></label></div>
      </div>`;
  }
  function bindNotifications() {
    bindPrefSwitches();
    root.querySelector('[data-notify]')?.addEventListener('change', async e => {
      if (e.target.checked) {
        const result = await Notification.requestPermission();
        setPref('notifications', result === 'granted');
        if (result !== 'granted') toast('Bạn chưa cấp quyền thông báo.', { type: 'error' });
        render();
      } else setPref('notifications', false);
    });
  }

  function bindPrefSwitches() {
    root.querySelectorAll('[data-pref]').forEach(input => input.addEventListener('change', () => setPref(input.dataset.pref, input.checked)));
  }

  async function logout() {
    if (!await confirmDialog({ title: 'Đăng xuất?', message: 'Bạn sẽ cần đăng nhập lại để tiếp tục trò chuyện.', confirmLabel: 'Đăng xuất' })) return;
    disconnect();
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    session.clear();
    location.replace('/login.html');
  }

  void fileUrl;
}
