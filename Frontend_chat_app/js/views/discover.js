import { state, on } from '../core/store.js';
import * as actions from '../core/actions.js';
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { escapeHtml, debounce, highlight } from '../core/format.js';
import { delegate } from '../core/dom.js';
import { avatar } from '../ui/avatar.js';
import { toast, toastError } from '../ui/toast.js';

export function mountDiscover(root) {
  let query = '';
  let results = null;
  let suggestions = null;
  let searching = false;

  on('view', () => { if (state.view === 'discover') { render(); void loadSuggestions(); } });
  on('friends', () => { if (state.view === 'discover') void refresh(); });

  const search = debounce(async q => {
    if (!q.trim()) { results = null; searching = false; return renderResults(); }
    try { results = await api(`/api/users/search?keyword=${encodeURIComponent(q.trim())}`); } catch (e) { toastError(e); }
    searching = false;
    if (q === query) renderResults();
  }, 300);

  async function loadSuggestions() {
    try { suggestions = await api('/api/users/suggestions'); renderResults(); } catch { /* optional */ }
  }
  async function refresh() {
    await loadSuggestions();
    if (query.trim()) search(query);
  }

  delegate(root, 'click', '[data-action]', async (e, el) => {
    const [action, id, requestId] = el.dataset.action.split(':');
    el.disabled = true;
    try {
      if (action === 'add') { await actions.sendFriendRequest(Number(id)); toast('Đã gửi lời mời kết bạn', { type: 'success' }); }
      else if (action === 'accept') { await actions.respondRequest(Number(requestId), 'accept'); toast('Đã trở thành bạn bè 🎉', { type: 'success' }); }
      else if (action === 'cancel') { await actions.respondRequest(Number(requestId), 'cancel'); }
      else if (action === 'chat') { location.hash = `#/c/${await actions.openPrivate(Number(id))}`; return; }
      await refresh();
    } catch (err) { toastError(err); el.disabled = false; }
  });

  function render() {
    root.innerHTML = `<div class="page-inner">
      <div class="page-head"><div><h1>Khám phá</h1><p>Tìm bạn bè theo tên, tên tài khoản hoặc email.</p></div></div>
      <div class="card card-pad" style="margin-bottom:24px">
        <label class="input-icon">${icon('search')}<input class="input" style="height:48px;font-size:15px" data-q placeholder="Nhập tên, @username hoặc email…" value="${escapeHtml(query)}" autofocus></label>
      </div>
      <div data-results></div></div>`;
    const input = root.querySelector('[data-q]');
    input.addEventListener('input', () => { query = input.value; searching = true; renderResults(); search(query); });
    input.focus();
    renderResults();
  }

  function card(u) {
    const action = {
      FRIENDS: `<button class="btn btn-soft btn-sm" data-action="chat:${u.id}">${icon('chat', 'icon-sm')} Nhắn tin</button>`,
      SENT: `<button class="btn btn-secondary btn-sm" data-action="cancel:${u.id}:${u.friendRequestId}">${icon('clock', 'icon-sm')} Đã gửi · Thu hồi</button>`,
      RECEIVED: `<button class="btn btn-primary btn-sm" data-action="accept:${u.id}:${u.friendRequestId}">${icon('userCheck', 'icon-sm')} Chấp nhận</button>`,
      NONE: `<button class="btn btn-primary btn-sm" data-action="add:${u.id}">${icon('userPlus', 'icon-sm')} Kết bạn</button>`,
    }[u.friendshipStatus] || '';
    return `<article class="person-card"><div class="person-top">${avatar(u, 'lg', { presence: true })}
        <div class="person-meta"><div class="person-name ellipsis">${highlight(u.displayName, query.trim())}</div><div class="person-sub ellipsis">@${highlight(u.username, query.trim())}</div></div></div>
        <div class="muted" style="font-size:12.5px">${u.mutualFriends ? `${icon('users', 'icon-sm')} ${u.mutualFriends} bạn chung` : u.friendshipStatus === 'FRIENDS' ? 'Đã là bạn bè' : 'Chưa có bạn chung'}</div>
        <div class="person-actions">${action}</div></article>`;
  }

  function renderResults() {
    const host = root.querySelector('[data-results]');
    if (!host) return;
    if (query.trim()) {
      if (searching && !results) { host.innerHTML = '<div class="empty"><span class="spinner"></span></div>'; return; }
      host.innerHTML = results?.length
        ? `<div class="card-head"><div><h2>Kết quả</h2><p>${results.length} người dùng</p></div></div><div class="people-grid">${results.map(card).join('')}</div>`
        : `<div class="card"><div class="empty"><div class="empty-icon">${icon('search', 'icon-lg')}</div><div class="empty-title">Không tìm thấy ai</div><div class="empty-text">Kiểm tra lại chính tả hoặc thử tìm bằng email.</div></div></div>`;
      return;
    }
    host.innerHTML = `<div class="card-head"><div><h2>Những người bạn có thể biết</h2><p>Gợi ý dựa trên bạn chung</p></div></div>
      ${suggestions?.length ? `<div class="people-grid">${suggestions.map(card).join('')}</div>`
        : `<div class="card"><div class="empty"><div class="empty-icon">${icon('sparkles', 'icon-lg')}</div><div class="empty-title">Chưa có gợi ý</div><div class="empty-text">Khi bạn có thêm bạn bè, chúng tôi sẽ gợi ý những người bạn chung tại đây.</div></div></div>`}`;
  }
}
