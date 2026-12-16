import { state, on, presenceOf } from '../core/store.js';
import * as actions from '../core/actions.js';
import { icon } from '../core/icons.js';
import { escapeHtml, fold, relative } from '../core/format.js';
import { delegate } from '../core/dom.js';
import { avatar } from '../ui/avatar.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog } from '../ui/modal.js';
import { toast, toastError } from '../ui/toast.js';

export function mountFriends(root) {
  let tab = 'all';
  let query = '';
  ['friends', 'presence', 'view'].forEach(t => on(t, () => { if (state.view === 'friends') render(); }));

  delegate(root, 'click', '[data-tab]', (e, el) => { tab = el.dataset.tab; render(); });
  delegate(root, 'click', '[data-chat]', async (e, el) => {
    el.disabled = true;
    try { location.hash = `#/c/${await actions.openPrivate(Number(el.dataset.chat))}`; } catch (err) { toastError(err); el.disabled = false; }
  });
  delegate(root, 'click', '[data-request]', async (e, el) => {
    el.disabled = true;
    const [id, action] = el.dataset.request.split(':');
    try {
      await actions.respondRequest(Number(id), action);
      toast(action === 'accept' ? 'Đã trở thành bạn bè 🎉' : action === 'reject' ? 'Đã từ chối lời mời' : 'Đã thu hồi lời mời', { type: 'success' });
    } catch (err) { toastError(err); el.disabled = false; }
  });
  delegate(root, 'click', '[data-friend-menu]', (e, el) => {
    const friend = state.friends.find(f => f.id === Number(el.dataset.friendMenu));
    openMenu(el, [{
      label: 'Hủy kết bạn', icon: 'userX', danger: true, onSelect: async () => {
        if (!await confirmDialog({ title: `Hủy kết bạn với ${friend.displayName}?`, message: 'Hai bạn sẽ không thể nhắn tin riêng cho nhau cho đến khi kết bạn lại. Lịch sử trò chuyện vẫn được giữ.', confirmLabel: 'Hủy kết bạn', danger: true })) return;
        try { await actions.removeFriend(friend.id); toast('Đã hủy kết bạn'); } catch (err) { toastError(err); }
      },
    }]);
  });
  root.addEventListener('input', e => { if (e.target.matches('[data-q]')) { query = e.target.value; renderBody(); } });

  function render() {
    const { received, sent } = state.requests;
    const online = state.friends.filter(f => presenceOf(f).online).length;
    root.innerHTML = `<div class="page-inner">
      <div class="page-head"><div><h1>Bạn bè</h1><p>${state.friends.length} người bạn · ${online} đang hoạt động</p></div>
        <a class="btn btn-primary" href="#/discover">${icon('userPlus')} Thêm bạn</a></div>
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px">
        <div class="segmented" role="tablist">
          <button data-tab="all" class="${tab === 'all' ? 'is-active' : ''}">Tất cả <span class="badge badge-muted">${state.friends.length}</span></button>
          <button data-tab="online" class="${tab === 'online' ? 'is-active' : ''}">Đang hoạt động <span class="badge badge-muted">${online}</span></button>
          <button data-tab="received" class="${tab === 'received' ? 'is-active' : ''}">Lời mời ${received.length ? `<span class="badge">${received.length}</span>` : ''}</button>
          <button data-tab="sent" class="${tab === 'sent' ? 'is-active' : ''}">Đã gửi <span class="badge badge-muted">${sent.length}</span></button>
        </div>
        ${tab === 'all' || tab === 'online' ? `<label class="input-icon" style="width:260px">${icon('search', 'icon-sm')}<input class="input" data-q placeholder="Lọc bạn bè…" value="${escapeHtml(query)}"></label>` : ''}
      </div>
      <div data-body></div></div>`;
    renderBody();
  }

  function renderBody() {
    const body = root.querySelector('[data-body]');
    if (!body) return;
    if (tab === 'received' || tab === 'sent') {
      const list = state.requests[tab];
      body.innerHTML = list.length ? `<div class="card">${list.map(r => {
        const u = tab === 'received' ? r.sender : r.receiver;
        return `<div class="person-row">${avatar(u, 'lg')}<div class="person-meta"><div class="person-name">${escapeHtml(u.displayName)}</div><div class="person-sub">@${escapeHtml(u.username)} · ${escapeHtml(relative(r.createdAt))}</div></div>
          <div class="person-actions">${tab === 'received'
            ? `<button class="btn btn-primary btn-sm" data-request="${r.id}:accept">${icon('check', 'icon-sm')} Chấp nhận</button><button class="btn btn-secondary btn-sm" data-request="${r.id}:reject">Từ chối</button>`
            : `<button class="btn btn-secondary btn-sm" data-request="${r.id}:cancel">Thu hồi</button>`}</div></div>`;
      }).join('')}</div>` : empty(tab === 'received' ? 'Không có lời mời mới' : 'Bạn chưa gửi lời mời nào', 'Lời mời kết bạn sẽ hiển thị ở đây.', 'userPlus');
      return;
    }
    const q = fold(query.trim());
    const list = state.friends.filter(f => (tab !== 'online' || presenceOf(f).online) && (!q || fold(f.displayName).includes(q) || fold(f.username).includes(q)));
    body.innerHTML = list.length ? `<div class="people-grid">${list.map(f => {
      const p = presenceOf(f);
      return `<article class="person-card"><div class="person-top">${avatar(f, 'lg', { presence: true })}
          <div class="person-meta"><div class="person-name ellipsis">${escapeHtml(f.displayName)}</div><div class="person-sub ellipsis">${p.online ? '<span style="color:var(--success)">● Đang hoạt động</span>' : p.lastSeenAt ? `Hoạt động ${escapeHtml(relative(p.lastSeenAt))}` : '@' + escapeHtml(f.username)}</div></div>
          <button class="icon-btn icon-btn-sm" data-friend-menu="${f.id}" aria-label="Tùy chọn">${icon('more')}</button></div>
          ${f.bio ? `<p class="muted ellipsis" style="font-size:13px">${escapeHtml(f.bio)}</p>` : ''}
          <div class="person-actions"><button class="btn btn-soft btn-sm" data-chat="${f.id}">${icon('chat', 'icon-sm')} Nhắn tin</button></div></article>`;
    }).join('')}</div>` : state.friends.length
      ? empty('Không có kết quả', tab === 'online' ? 'Chưa có bạn bè nào đang hoạt động.' : 'Thử từ khóa khác.', 'search')
      : empty('Chưa có bạn bè', 'Tìm và kết nối với mọi người để bắt đầu trò chuyện.', 'users', '<a class="btn btn-primary btn-sm" href="#/discover">Khám phá</a>');
  }

  function empty(title, text, ico, extra = '') {
    return `<div class="card"><div class="empty"><div class="empty-icon">${icon(ico, 'icon-lg')}</div><div class="empty-title">${title}</div><div class="empty-text">${text}</div>${extra}</div></div>`;
  }
}
