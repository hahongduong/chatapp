import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/format.js';

let root;
export function toast(message, { type = 'info', timeout = 3800, onClick } = {}) {
  root ||= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toasts', role: 'status' }));
  const el = document.createElement('div');
  el.className = `toast ${type}${onClick ? ' toast-click' : ''}`;
  const glyph = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info';
  el.innerHTML = `${icon(glyph)}<span>${escapeHtml(message)}</span>`;
  if (onClick) el.addEventListener('click', () => { onClick(); dismiss(); });
  root.append(el);
  const dismiss = () => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 200); };
  setTimeout(dismiss, timeout);
  return dismiss;
}
export const toastError = error => toast(error?.message || String(error), { type: 'error' });
