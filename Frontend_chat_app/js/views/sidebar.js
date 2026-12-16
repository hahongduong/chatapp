import { state, on, emit, isMe, conversationTitle, sortedConversations, typingNames } from '../core/store.js';
import { icon } from '../core/icons.js';
import { escapeHtml, fold, shortStamp } from '../core/format.js';
import { patchList, delegate } from '../core/dom.js';
import { conversationAvatar } from '../ui/avatar.js';
import { openNewChatDialog, openGroupDialog } from './dialogs.js';
import { openPalette } from './palette.js';

export function previewOf(message, conversation) {
  if (!message) return 'Chưa có tin nhắn';
  if (message.messageType === 'SYSTEM') {
    try {
      const d = JSON.parse(message.content);
      const who = isMe(d.actorId) ? 'Bạn' : d.actorName;
      return ({
        GROUP_CREATED: `${who} đã tạo nhóm`, MEMBERS_ADDED: `${who} đã thêm thành viên`, MEMBER_LEFT: `${who} đã rời nhóm`,
        MEMBER_REMOVED: `${who} đã xóa một thành viên`, ROLE_CHANGED: `${who} đã đổi vai trò thành viên`,
        GROUP_UPDATED: `${who} đã cập nhật nhóm`, MESSAGE_PINNED: `${who} đã ghim một tin nhắn`, MESSAGE_UNPINNED: `${who} đã bỏ ghim`,
      })[d.event] || 'Cập nhật nhóm';
    } catch { return ''; }
  }
  const prefix = isMe(message.senderId) ? 'Bạn: ' : conversation?.type === 'GROUP' ? `${(message.senderName || '').split(' ').pop()}: ` : '';
  if (message.deleted) return `${prefix}Tin nhắn đã được thu hồi`;
  if (message.messageType === 'IMAGE') return `${prefix}📷 Hình ảnh${message.content ? ` · ${message.content}` : ''}`;
  if (message.messageType === 'FILE') return `${prefix}📎 ${message.attachment?.name || 'Tệp đính kèm'}`;
  return prefix + message.content;
}

export function mountSidebar(root) {
  root.innerHTML = `
    <div class="sidebar-head">
      <div class="sidebar-title">
        <h1>Tin nhắn</h1>
        <div class="sidebar-actions">
          <button class="icon-btn" data-new-group data-tip="Tạo nhóm" data-tip-pos="bottom" aria-label="Tạo nhóm">${icon('users')}</button>
          <button class="icon-btn" data-new-chat data-tip="Tin nhắn mới" data-tip-pos="bottom" aria-label="Tin nhắn mới">${icon('newChat')}</button>
        </div>
      </div>
      <label class="search-box">${icon('search', 'icon-sm')}
        <input class="input" type="search" placeholder="Tìm cuộc trò chuyện" data-filter-input aria-label="Lọc cuộc trò chuyện">
        <span class="kbd" data-open-palette title="Tìm kiếm mọi thứ">Ctrl K</span>
      </label>
      <div class="filter-tabs" role="tablist" data-tabs></div>
    </div>
    <div class="conv-list scroll" data-list role="list"></div>`;

  const list = root.querySelector('[data-list]');
  const tabs = root.querySelector('[data-tabs]');

  root.querySelector('[data-new-chat]').addEventListener('click', openNewChatDialog);
  root.querySelector('[data-new-group]').addEventListener('click', () => openGroupDialog());
  root.querySelector('[data-open-palette]').addEventListener('click', e => { e.preventDefault(); openPalette(); });
  root.querySelector('[data-filter-input]').addEventListener('input', e => { state.query = e.target.value; render(); });
  delegate(tabs, 'click', 'button', (e, b) => { state.filter = b.dataset.filter; render(); });
  delegate(list, 'click', '.conv-item', (e, el) => { location.hash = `#/c/${el.dataset.id}`; });

  function renderTabs(all) {
    const unread = all.filter(c => c.unreadCount > 0).length;
    const groups = all.filter(c => c.type === 'GROUP').length;
    const tab = (key, label, count) => `<button role="tab" data-filter="${key}" class="${state.filter === key ? 'is-active' : ''}" aria-selected="${state.filter === key}">${label}${count ? `<span class="count">${count}</span>` : ''}</button>`;
    tabs.innerHTML = tab('all', 'Tất cả', 0) + tab('unread', 'Chưa đọc', unread) + tab('groups', 'Nhóm', groups);
  }

  function row(c) {
    const typing = typingNames(c.id);
    const unread = c.unreadCount > 0;
    const preview = typing.length
      ? `<span class="conv-preview ellipsis is-typing">${escapeHtml(c.type === 'GROUP' ? `${typing[0]} đang nhập…` : 'Đang nhập…')}</span>`
      : `<span class="conv-preview ellipsis">${escapeHtml(previewOf(c.lastMessage, c))}</span>`;
    return `<div class="conv-item ${c.id === state.activeId ? 'is-active' : ''} ${unread ? 'is-unread' : ''} ${c.muted ? 'is-muted' : ''}" data-id="${c.id}" role="listitem" tabindex="0">
        ${conversationAvatar(c, 'lg')}
        <div class="conv-body">
          <div class="conv-top"><span class="conv-name ellipsis">${escapeHtml(conversationTitle(c))}</span>
            <span class="conv-flags">${c.pinned ? icon('pin') : ''}${c.muted ? icon('bellOff') : ''}</span>
            <span class="conv-time">${escapeHtml(shortStamp(c.lastMessage?.createdAt || c.updatedAt))}</span></div>
          <div class="conv-bottom">${preview}${unread ? `<span class="badge">${c.unreadCount > 99 ? '99+' : c.unreadCount}</span>` : ''}</div>
        </div></div>`;
  }

  let firstRender = true;
  function render() {
    const all = sortedConversations();
    renderTabs(all);
    const q = fold(state.query.trim());
    const visible = all.filter(c =>
      (state.filter !== 'unread' || c.unreadCount > 0) &&
      (state.filter !== 'groups' || c.type === 'GROUP') &&
      (!q || fold(conversationTitle(c)).includes(q) || fold(c.otherUser?.username).includes(q)));
    if (!visible.length) {
      list.innerHTML = firstRender && !state.conversations.size && state.connection === 'connecting' && !state.me
        ? skeleton()
        : `<div class="empty"><div class="empty-icon">${icon(q ? 'search' : 'chat', 'icon-lg')}</div>
            <div class="empty-title">${q ? 'Không tìm thấy' : state.filter === 'unread' ? 'Bạn đã đọc hết' : 'Chưa có cuộc trò chuyện'}</div>
            <div class="empty-text">${q ? 'Thử một từ khóa khác.' : 'Bắt đầu bằng cách nhắn tin cho bạn bè hoặc tạo nhóm mới.'}</div>
            ${q || state.filter !== 'all' ? '' : '<button class="btn btn-primary btn-sm" data-start>Bắt đầu trò chuyện</button>'}</div>`;
      list.querySelector('[data-start]')?.addEventListener('click', openNewChatDialog);
      return;
    }
    list.querySelector('.empty')?.remove();
    list.querySelectorAll('.conv-skeleton').forEach(n => n.remove());
    patchList(list, visible.map(c => ({ key: `c${c.id}`, html: row(c) })));
    firstRender = false;
  }

  list.innerHTML = skeleton();
  ['conversations', 'typing', 'presence', 'active'].forEach(t => on(t, render));
}

function skeleton() {
  return Array.from({ length: 6 }, () => `<div class="conv-skeleton"><div class="skeleton circle"></div><div style="flex:1;display:grid;gap:8px"><div class="skeleton" style="height:12px;width:60%"></div><div class="skeleton" style="height:10px;width:85%"></div></div></div>`).join('');
}

export { emit };
