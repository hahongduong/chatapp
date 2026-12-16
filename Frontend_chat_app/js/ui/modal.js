import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/format.js';

/** Opens a modal; returns { el, close }. Focus is trapped loosely and restored on close. */
export function openModal({ title, subtitle = '', body = '', footer = '', size = '', onClose } = {}) {
  const previous = document.activeElement;
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head"><div><h3>${escapeHtml(title)}</h3>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>
      <button class="icon-btn icon-btn-sm" data-close aria-label="Đóng">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div>`;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
    previous?.focus?.();
    onClose?.();
  };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
  overlay.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.querySelector('input, textarea, [autofocus]')?.focus());
  return { el: overlay.querySelector('.modal'), close };
}

export function confirmDialog({ title, message, confirmLabel = 'Xác nhận', danger = false }) {
  return new Promise(resolve => {
    let decided = false;
    const { el, close } = openModal({
      title,
      body: `<p class="text-2">${escapeHtml(message)}</p>`,
      footer: `<button class="btn btn-secondary" data-close>Hủy</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok autofocus>${escapeHtml(confirmLabel)}</button>`,
      onClose: () => { if (!decided) resolve(false); },
    });
    el.querySelector('[data-ok]').addEventListener('click', () => { decided = true; resolve(true); close(); });
    el.querySelector('[data-ok]').focus();
  });
}
