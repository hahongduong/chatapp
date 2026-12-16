// HTTP client: auth header, JSON handling, localized errors, upload progress, silent token refresh.
import { localizeError } from './i18n.js';

export const API_BASE_URL = (window.CHAT_API_BASE_URL || '').replace(/\/$/, '');

export const session = {
  get token() { return localStorage.getItem('token'); },
  get user() { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } },
  save(token, user) {
    if (token) localStorage.setItem('token', token);
    if (user) localStorage.setItem('user', JSON.stringify(user));
    if (token) localStorage.setItem('tokenIssuedAt', String(Date.now()));
  },
  clear() { ['token', 'user', 'tokenIssuedAt'].forEach(k => localStorage.removeItem(k)); },
};

export class ApiError extends Error {
  constructor(message, status, retryAfter) { super(message); this.status = status; this.retryAfter = retryAfter; }
}

/** Resolves server-relative file paths (e.g. /api/files/…) against the API host. */
export function fileUrl(path) {
  if (!path) return '';
  return path.startsWith('/api/') ? `${API_BASE_URL}${path}` : path;
}

function onUnauthorized() {
  session.clear();
  if (!/\/(login|register)\.html$/.test(location.pathname)) location.replace('/login.html?expired=1');
}

async function parseError(response) {
  let message = `Yêu cầu không thành công (${response.status}).`;
  try {
    const body = await response.json();
    message = localizeError(body.message || body.error || message);
  } catch { /* empty body */ }
  return new ApiError(message, response.status, Number(response.headers.get('Retry-After')) || undefined);
}

export async function api(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const init = { method, headers: { ...headers }, signal };
  if (body !== undefined) {
    if (body instanceof FormData) init.body = body;
    else { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  }
  if (session.token) init.headers.Authorization = `Bearer ${session.token}`;
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Không thể kết nối máy chủ. Hãy kiểm tra mạng rồi thử lại.', 0);
  }
  if (response.status === 401 && !path.startsWith('/api/auth/login')) {
    onUnauthorized();
    throw new ApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401);
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return null;
  const type = response.headers.get('content-type') || '';
  return type.includes('application/json') ? response.json() : null;
}

/** Multipart upload with progress callback (fetch has no upload progress, so this uses XHR). */
export function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);
    xhr.open('POST', `${API_BASE_URL}/api/files`);
    if (session.token) xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      let body = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON */ }
      if (xhr.status === 401) { onUnauthorized(); return reject(new ApiError('Phiên đăng nhập đã hết hạn.', 401)); }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new ApiError(localizeError(body?.message || `Tải lên thất bại (${xhr.status}).`), xhr.status));
    };
    xhr.onerror = () => reject(new ApiError('Không thể tải tệp lên. Hãy kiểm tra kết nối.', 0));
    xhr.send(form);
  });
}

/** Sliding session: swap the token for a fresh one when more than half its lifetime has passed. */
export async function refreshTokenIfStale(lifetimeMs = 24 * 3600 * 1000) {
  const issued = Number(localStorage.getItem('tokenIssuedAt') || 0);
  if (!session.token || Date.now() - issued < lifetimeMs / 2) return;
  try {
    const result = await api('/api/auth/refresh', { method: 'POST' });
    session.save(result.token, result.user);
  } catch { /* keep the current token; a 401 will redirect anyway */ }
}
