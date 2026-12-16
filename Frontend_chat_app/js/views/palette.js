// Ctrl+K command palette: jump to conversations, friends, actions, or search all messages.
import { state, conversationTitle, sortedConversations, setPref } from '../core/store.js';
import * as actions from '../core/actions.js';
import { icon } from '../core/icons.js';
import { escapeHtml, fold, highlight, debounce, shortStamp } from '../core/format.js';
import { avatar, conversationAvatar } from '../ui/avatar.js';
import { toastError } from '../ui/toast.js';
import { openGroupDialog } from './dialogs.js';

let openInstance = null;

export function openPalette() {
  if (openInstance) return openInstance.focus();
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="modal palette" role="dialog" aria-label="Tìm nhanh">
      <div class="search-row">${icon('search')}<input data-q placeholder="Tìm người, nhóm, tin nhắn hoặc lệnh…" aria-label="Tìm nhanh"><span class="kbd">Esc</span></div>
      <div class="palette-results scroll" data-results role="listbox"></div>
      <div class="palette-foot"><span><span class="kbd">↑</span><span class="kbd">↓</span> di chuyển</span><span><span class="kbd">Enter</span> chọn</span><span><span class="kbd">Esc</span> đóng</span></div>
    </div>`;
  document.body.append(overlay);
  const input = overlay.querySelector('[data-q]');
  const results = overlay.querySelector('[data-results]');
  let items = [];
  let selected = 0;
  let messageHits = [];
  let query = '';

  const close = () => { overlay.remove(); openInstance = null; };
  openInstance = { focus: () => input.focus() };
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });

  const commands = [
    { label: 'Tạo nhóm mới', icon: 'users', run: () => openGroupDialog() },
    { label: 'Tìm bạn mới', icon: 'compass', run: () => { location.hash = '#/discover'; } },
    { label: 'Lời mời kết bạn', icon: 'userPlus', run: () => { location.hash = '#/friends'; } },
    { label: 'Đổi giao diện sáng/tối', icon: 'moon', run: () => setPref('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') },
    { label: 'Cài đặt tài khoản', icon: 'settings', run: () => { location.hash = '#/settings'; } },
  ];

  function build() {
    const q = fold(query.trim());
    const convs = sortedConversations().filter(c => !q || fold(conversationTitle(c)).includes(q)).slice(0, q ? 8 : 6);
    const convUserIds = new Set(convs.map(c => c.otherUser?.id).filter(Boolean));
    const friends = q ? state.friends.filter(f => !convUserIds.has(f.id) && (fold(f.displayName).includes(q) || fold(f.username).includes(q))).slice(0, 5) : [];
    const cmds = commands.filter(c => !q || fold(c.label).includes(q));
    items = [];
    let html = '';
    const section = (label, rows) => { if (rows.length) html += `<div class="section-label">${label}</div>${rows.join('')}`; };
    const row = (content, run) => { const i = items.push(run) - 1; return `<div class="palette-item" data-i="${i}" role="option">${content}</div>`; };

    section('Cuộc trò chuyện', convs.map(c => row(`${conversationAvatar(c, 'sm')}<div class="ellipsis" style="flex:1"><div class="ellipsis">${highlight(conversationTitle(c), query.trim())}</div><div class="sub">${c.type === 'GROUP' ? `${c.memberCount} thành viên` : '@' + escapeHtml(c.otherUser?.username || '')}</div></div>${c.unreadCount ? `<span class="badge">${c.unreadCount}</span>` : ''}`,
      () => { location.hash = `#/c/${c.id}`; })));
    section('Bạn bè', friends.map(f => row(`${avatar(f, 'sm', { presence: true })}<div style="flex:1"><div>${highlight(f.displayName, query.trim())}</div><div class="sub">Bắt đầu trò chuyện</div></div>`,
      async () => { try { location.hash = `#/c/${await actions.openPrivate(f.id)}`; } catch (e) { toastError(e); } })));
    section('Tin nhắn', messageHits.slice(0, 8).map(h => row(`<span class="icon-btn icon-btn-sm" style="background:var(--surface-3)">${icon('chat', 'icon-sm')}</span><div class="ellipsis" style="flex:1"><div class="ellipsis">${highlight(h.message.content, query.trim())}</div><div class="sub">${escapeHtml(h.message.senderName)} · ${escapeHtml(h.conversationName || '')} · ${escapeHtml(shortStamp(h.message.createdAt))}</div></div>`,
      () => { location.hash = `#/c/${h.conversationId}`; setTimeout(() => window.dispatchEvent(new CustomEvent('rinchat:jump', { detail: h.message.id })), 350); })));
    section('Lệnh', cmds.map(c => row(`<span class="icon-btn icon-btn-sm" style="background:var(--surface-3)">${icon(c.icon, 'icon-sm')}</span><div style="flex:1">${escapeHtml(c.label)}</div>`, c.run)));
    results.innerHTML = html || `<div class="empty" style="padding:28px">Không có kết quả cho “${escapeHtml(query)}”.</div>`;
    selected = Math.min(selected, Math.max(0, items.length - 1));
    paint();
  }

  function paint() {
    results.querySelectorAll('.palette-item').forEach(el => el.classList.toggle('is-selected', Number(el.dataset.i) === selected));
    results.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    const run = items[i];
    if (!run) return;
    close();
    run();
  }

  const searchRemote = debounce(async q => {
    if (q.trim().length < 2) { messageHits = []; return build(); }
    try { messageHits = await actions.searchMessages(q.trim()); } catch { messageHits = []; }
    if (q === query) build();
  }, 250);

  input.addEventListener('input', () => { query = input.value; selected = 0; build(); searchRemote(query); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); selected = (selected + 1) % Math.max(1, items.length); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selected = (selected - 1 + items.length) % Math.max(1, items.length); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(selected); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  results.addEventListener('mousemove', e => { const el = e.target.closest('[data-i]'); if (el && Number(el.dataset.i) !== selected) { selected = Number(el.dataset.i); paint(); } });
  results.addEventListener('click', e => { const el = e.target.closest('[data-i]'); if (el) choose(Number(el.dataset.i)); });
  build();
  input.focus();
}
