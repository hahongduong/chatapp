import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/format.js';

export function openLightbox(src, name = '') {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${escapeHtml(src)}" alt="${escapeHtml(name)}">
    <div class="lightbox-bar"><a class="icon-btn" href="${escapeHtml(src)}" download="${escapeHtml(name)}" target="_blank" rel="noopener" aria-label="Tải xuống">${icon('download')}</a>
    <button class="icon-btn" aria-label="Đóng">${icon('x')}</button></div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('button')) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(el);
}
