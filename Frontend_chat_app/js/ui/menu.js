import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/format.js';

let current = null;

export function closeMenu() {
  if (!current) return;
  current.anchor?.classList.remove('is-open');
  current.el.remove();
  document.removeEventListener('mousedown', current.outside, true);
  document.removeEventListener('keydown', current.key, true);
  window.removeEventListener('resize', closeMenu);
  current = null;
}

/**
 * items: [{ label, icon, onSelect, danger }] | { sep: true } | { html, onClick } (custom row, e.g. emoji bar).
 * Positions next to the anchor and flips to stay within the viewport.
 */
export function openMenu(anchor, items, { align = 'end', html = '' } = {}) {
  closeMenu();
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'menu');
  el.innerHTML = html + items.map((item, i) => item.sep ? '<div class="sep"></div>'
    : `<button role="menuitem" data-i="${i}" class="${item.danger ? 'danger' : ''}">${item.icon ? icon(item.icon) : ''}<span>${escapeHtml(item.label)}</span></button>`).join('');
  document.body.append(el);
  const rect = anchor.getBoundingClientRect();
  const { width, height } = el.getBoundingClientRect();
  let left = align === 'end' ? rect.right - width : rect.left;
  let top = rect.bottom + 6;
  if (top + height > innerHeight - 8) top = rect.top - height - 6;
  left = Math.max(8, Math.min(left, innerWidth - width - 8));
  el.style.left = `${left}px`;
  el.style.top = `${Math.max(8, top)}px`;
  el.addEventListener('click', e => {
    const button = e.target.closest('button[data-i]');
    if (!button) return;
    const item = items[Number(button.dataset.i)];
    closeMenu();
    item.onSelect?.();
  });
  const outside = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); } };
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', closeMenu);
  anchor.classList.add('is-open');
  current = { el, anchor, outside, key };
  return el;
}
