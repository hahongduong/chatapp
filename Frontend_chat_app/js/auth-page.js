// Login & registration pages.
import { api, session } from './core/api.js';
import { icon } from './core/icons.js';
import { passwordStrength } from './views/settings.js';

const form = document.querySelector('[data-form]');
const mode = form.dataset.form;
const error = form.querySelector('[data-error]');
const submit = form.querySelector('[type=submit]');
const label = submit.querySelector('[data-label]');

// Theme toggle
const themeBtn = document.querySelector('[data-theme-toggle]');
const paintTheme = () => { themeBtn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); };
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', next);
  document.documentElement.dataset.theme = next;
  paintTheme();
});
paintTheme();

// Show/hide password
form.querySelectorAll('[data-reveal]').forEach(button => {
  const input = button.parentElement.querySelector('input');
  const paint = () => { button.innerHTML = icon(input.type === 'password' ? 'eye' : 'eyeOff'); };
  button.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; paint(); input.focus(); });
  paint();
});

const params = new URLSearchParams(location.search);
const notice = document.querySelector('[data-notice]');
if (notice && params.has('expired')) notice.innerHTML = `<div class="alert alert-danger" style="margin-bottom:16px">${icon('clock', 'icon-sm')} Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.</div>`;

if (mode === 'register') {
  const strength = form.querySelector('[data-strength]');
  const hint = form.querySelector('[data-strength-label]');
  form.password.addEventListener('input', () => {
    const level = passwordStrength(form.password.value);
    strength.dataset.level = level;
    hint.textContent = ['Dùng chữ hoa, số và ký tự đặc biệt để mạnh hơn.', 'Mật khẩu yếu', 'Tạm được', 'Khá mạnh', 'Rất mạnh'][level];
  });
  // Suggest a username from the display name.
  form.displayName.addEventListener('input', () => {
    if (form.username.dataset.touched) return;
    form.username.value = form.displayName.value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
      .toLowerCase().trim().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 32);
  });
  form.username.addEventListener('input', () => { form.username.dataset.touched = '1'; });
}

function validate() {
  const v = Object.fromEntries(new FormData(form));
  if (mode === 'login') {
    if (!v.identifier?.trim() || !v.password) return 'Nhập email/tên tài khoản và mật khẩu.';
    return null;
  }
  if (!v.displayName?.trim()) return 'Vui lòng nhập tên hiển thị.';
  if (!/^[A-Za-z0-9_]{3,32}$/.test(v.username || '')) return 'Tên tài khoản gồm 3–32 ký tự: chữ, số hoặc dấu gạch dưới.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email || '')) return 'Email chưa hợp lệ.';
  if ((v.password || '').length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  return null;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  error.textContent = '';
  const problem = validate();
  if (problem) { error.textContent = problem; return; }
  const v = Object.fromEntries(new FormData(form));
  submit.disabled = true;
  const original = label.textContent;
  label.innerHTML = `<span class="spinner" style="display:inline-block;vertical-align:-3px;margin-right:8px"></span>${mode === 'login' ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…'}`;
  try {
    const body = mode === 'login'
      ? { identifier: v.identifier.trim(), password: v.password }
      : { displayName: v.displayName.trim(), username: v.username.trim(), email: v.email.trim(), password: v.password };
    const result = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { method: 'POST', body });
    session.save(result.token, result.user);
    location.replace('/index.html');
  } catch (err) {
    error.textContent = err.retryAfter ? `${err.message} (thử lại sau ${Math.ceil(err.retryAfter / 60)} phút)` : err.message;
    submit.disabled = false;
    label.textContent = original;
  }
});
