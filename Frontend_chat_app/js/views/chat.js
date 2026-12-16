import { state, on, emit, isMe, presenceOf, conversationTitle, typingNames} from '../core/store.js';
import * as actions from '../core/actions.js';
import { api, fileUrl } from '../core/api.js';
import { icon } from '../core/icons.js';
import { escapeHtml, richText, isEmojiOnly, time, dayLabel, sameDay, relative, bytes, highlight, debounce, fullDate } from '../core/format.js';
import { systemText } from '../core/i18n.js';
import { $, patchList, delegate } from '../core/dom.js';
import { avatar, conversationAvatar } from '../ui/avatar.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog } from '../ui/modal.js';
import { toast, toastError } from '../ui/toast.js';
import { openLightbox } from '../ui/lightbox.js';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const ALL_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡', '🙏', '🔥', '🎉', '👏'];
const EMOJI_PICKER = ['😀', '😂', '🥹', '😊', '😍', '🥰', '😘', '😎', '🤔', '😅', '😭', '😡', '🥳', '😴', '🤯', '🙃',
  '👍', '👎', '👏', '🙏', '💪', '👋', '🤝', '✌️', '❤️', '🧡', '💛', '💚', '💙', '💜', '🔥', '✨', '🎉', '💯', '✅', '❌',
  '☕', '🍕', '🍜', '🎂', '⚽', '🎮', '🎧', '📌', '📷', '💡', '🚀', '🌙'];
const plain = text => (text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const GROUP_GAP_MS = 5 * 60 * 1000;

export function mountChat(root) {
  // Per-conversation UI state (reset on switch).
  let ui = fresh();
  let els = {};
  let drafts = new Map();

  function fresh() {
    return { reply: null, edit: null, searchOpen: false, searchHits: null, searchQuery: '', atBottom: true, newWhileAway: 0, unreadAnchor: null, pinned: [], pinnedSig: '' };
  }

  on('active', open);
  on('thread', renderMessages);
  on('detail', () => { renderHead(); renderMessages(); renderComposerState(); });
  on('typing', () => { renderHead(); renderTyping(); });
  on('presence', renderHead);
  on('conversations', () => { renderHead(); renderComposerState(); });
  on('friends', renderComposerState);
  on('visibility', maybeMarkRead);

  open();

  // ---------------------------------------------------------------- open / skeleton

  function open() {
    if (els.input && els.cid) drafts.set(els.cid, els.input.value);
    const id = state.activeId;
    ui = fresh();
    // The info panel is an overlay on narrow screens: never let it cover a freshly opened chat.
    if (state.infoOpen && matchMedia('(max-width: 1280px)').matches) { state.infoOpen = false; emit('info'); }
    if (!id) return renderWelcome();
    const c = state.conversations.get(id);
    if (!c) return renderWelcome();
    root.innerHTML = `
      <section class="chat" aria-label="${escapeHtml(conversationTitle(c))}">
        <header class="chat-head" data-head></header>
        <div data-pinned></div>
        <div data-search hidden></div>
        <div class="messages scroll" data-scroll tabindex="-1">
          <div class="messages-inner" data-list role="log" aria-live="polite"></div>
          <div class="messages-inner" data-typing></div>
        </div>
        <div data-jump></div>
        <div class="composer-wrap" data-composer></div>
        <div class="drop-overlay" data-drop hidden>${icon('paperclip', 'icon-lg')}&nbsp; Thả tệp để gửi</div>
      </section>`;
    els = {
      cid: id, head: $('[data-head]', root), pinned: $('[data-pinned]', root), search: $('[data-search]', root),
      scroll: $('[data-scroll]', root), list: $('[data-list]', root), typing: $('[data-typing]', root),
      jump: $('[data-jump]', root), composer: $('[data-composer]', root), drop: $('[data-drop]', root),
    };
    bindEvents();
    renderHead();
    renderComposer();
    // Remember where "new messages" start, from the inbox unread count.
    ui.unreadCount = c.unreadCount || 0;
    const t = actions.thread(id);
    if (t.loaded) { renderMessages(true); void actions.loadMessages(id); }
    else { els.list.innerHTML = loadingSkeleton(); void actions.loadMessages(id).catch(toastError); }
    void refreshPinned();
    requestAnimationFrame(() => { if (matchMedia('(min-width: 901px)').matches) els.input?.focus(); });
  }

  function renderWelcome() {
    els = {};
    const name = state.me?.displayName || '';
    root.innerHTML = `<section class="welcome"><div class="welcome-card">
        <div class="welcome-art"><div class="blob"></div><span class="bubble-a">Xin chào ${escapeHtml(name)} 👋</span><span class="bubble-b">Bắt đầu thôi!</span></div>
        <h2>Chọn một cuộc trò chuyện</h2>
        <p>Nhắn tin riêng, tạo nhóm, chia sẻ ảnh và tệp — mọi thứ đồng bộ theo thời gian thực.</p>
        <div class="welcome-actions"><a class="btn btn-primary" href="#/discover">${icon('userPlus')} Tìm bạn bè</a></div>
        <div class="shortcut-list"><span class="kbd">Ctrl K</span><span>Tìm nhanh người, nhóm, tin nhắn</span>
          <span class="kbd">Alt ↑↓</span><span>Chuyển cuộc trò chuyện</span>
          <span class="kbd">↑</span><span>Sửa tin nhắn gần nhất của bạn</span></div>
      </div></section>`;
  }

  // ---------------------------------------------------------------- header

  function renderHead() {
    if (!els.head) return;
    const c = state.conversations.get(els.cid);
    if (!c) return;
    const typing = typingNames(c.id);
    let sub;
    if (typing.length) sub = `<span class="chat-sub is-typing">${escapeHtml(typing.length > 1 ? `${typing.length} người đang nhập…` : c.type === 'GROUP' ? `${typing[0]} đang nhập…` : 'Đang nhập…')}</span>`;
    else if (c.type === 'GROUP') {
      const detail = state.details.get(c.id);
      const online = detail ? detail.members.filter(m => !isMe(m.user.id) && presenceOf(m.user).online).length : 0;
      sub = `<span class="chat-sub">${c.memberCount} thành viên${online ? ` · ${online} đang hoạt động` : ''}</span>`;
    } else {
      const p = presenceOf(c.otherUser);
      sub = p.online ? '<span class="chat-sub"><i class="dot"></i>Đang hoạt động</span>'
        : `<span class="chat-sub">${p.lastSeenAt ? `Hoạt động ${relative(p.lastSeenAt)}` : 'Ngoại tuyến'}</span>`;
    }
    els.head.innerHTML = `
      <a class="icon-btn back" href="#/" aria-label="Quay lại">${icon('chevronLeft')}</a>
      <div class="chat-title" data-toggle-info>${conversationAvatar(c, 'md')}
        <div class="ellipsis"><h2 class="ellipsis">${escapeHtml(conversationTitle(c))}</h2>${sub}</div></div>
      <div class="chat-tools">
        <button class="icon-btn ${ui.searchOpen ? 'is-active' : ''}" data-toggle-search data-tip="Tìm trong cuộc trò chuyện" data-tip-pos="bottom" aria-label="Tìm kiếm">${icon('search')}</button>
        <button class="icon-btn ${c.muted ? 'is-active' : ''}" data-toggle-mute data-tip="${c.muted ? 'Bật thông báo' : 'Tắt thông báo'}" data-tip-pos="bottom" aria-label="Thông báo">${icon(c.muted ? 'bellOff' : 'bell')}</button>
        <button class="icon-btn ${state.infoOpen ? 'is-active' : ''}" data-toggle-info data-tip="Thông tin" data-tip-pos="bottom" aria-label="Thông tin">${icon('panel')}</button>
      </div>`;
  }

  async function refreshPinned() {
    const id = els.cid;
    try {
      const pinned = await api(`/api/conversations/${id}/pinned`);
      if (els.cid !== id) return;
      ui.pinned = pinned;
      renderPinned();
    } catch { /* optional */ }
  }

  function renderPinned() {
    if (!els.pinned) return;
    const top = ui.pinned[0];
    els.pinned.innerHTML = top ? `<div class="pinned-bar" data-jump-to="${top.id}">${icon('pin', 'icon-sm')}
        <div class="ellipsis" style="flex:1"><strong>${escapeHtml(top.senderName)}:</strong> ${escapeHtml(top.content || (top.attachment ? top.attachment.name : ''))}</div>
        ${ui.pinned.length > 1 ? `<span class="tag">+${ui.pinned.length - 1} tin ghim</span>` : ''}</div>` : '';
  }

  // ---------------------------------------------------------------- message list

  function loadingSkeleton() {
    return Array.from({ length: 6 }, (_, i) => `<div class="msg ${i % 3 === 0 ? 'mine' : ''} is-first is-last"><div class="msg-avatar"><div class="skeleton" style="width:32px;height:32px;border-radius:50%"></div></div><div class="msg-col"><div class="skeleton" style="height:38px;width:${140 + (i * 47) % 180}px;border-radius:18px"></div></div></div>`).join('');
  }

  function renderMessages(forceBottom = false) {
    if (!els.list) return;
    const id = els.cid;
    const t = state.threads.get(id);
    if (!t || !t.loaded) return;
    const c = state.conversations.get(id);
    const detail = state.details.get(id);
    if (els.list.querySelector('.skeleton')) els.list.innerHTML = '';

    const scroller = els.scroll;
    const prevHeight = scroller.scrollHeight;
    const prevTop = scroller.scrollTop;
    const wasAtBottom = ui.atBottom;
    const prevFirstKey = els.list.querySelector('[data-key^="m"]')?.dataset.key;

    // Unread anchor: first message from someone else beyond my read pointer (computed once per open).
    if (ui.unreadAnchor === null && detail) {
      const mine = detail.members.find(m => isMe(m.user.id));
      const pointer = mine?.lastReadMessageId ?? 0;
      const first = ui.unreadCount ? t.items.find(m => m.id > pointer && !isMe(m.senderId) && m.messageType !== 'SYSTEM') : null;
      ui.unreadAnchor = first ? first.id : 0;
    }

    const items = [];
    if (!t.hasMore) items.push({ key: 'intro', html: introHtml(c) });
    else items.push({ key: 'older', html: `<button class="btn btn-ghost btn-sm load-older" data-load-older>${t.loading ? '<span class="spinner"></span>' : icon('refresh', 'icon-sm')} Tải tin nhắn cũ hơn</button>` });

    const readMap = seenMap(t.items, detail, c);
    const others = detail?.members.filter(m => !isMe(m.user.id)) || [];
    const privateOtherRead = c?.type === 'PRIVATE' ? (others[0]?.lastReadMessageId ?? 0) : 0;
    const lastMine = [...t.items].reverse().find(m => isMe(m.senderId) && m.messageType !== 'SYSTEM');

    t.items.forEach((m, i) => {
      const prev = t.items[i - 1];
      const next = t.items[i + 1];
      if (!prev || !sameDay(prev.createdAt, m.createdAt)) items.push({ key: `d${new Date(m.createdAt).toDateString()}`, html: `<div class="day-sep">${escapeHtml(dayLabel(m.createdAt))}</div>` });
      if (ui.unreadAnchor && m.id === ui.unreadAnchor) items.push({ key: 'unread', html: '<div class="unread-sep">Tin nhắn mới</div>' });
      if (m.messageType === 'SYSTEM') {
        items.push({ key: `m${m.id}`, html: `<div class="sys-msg">${systemText(m, state.me.id, escapeHtml)}</div>` });
        return;
      }
      const first = !groupable(prev, m) || m.id === ui.unreadAnchor;
      const last = !groupable(m, next) || next?.id === ui.unreadAnchor;
      const meta = m === lastMine ? statusLine(m, c, privateOtherRead) : (m.failed ? statusLine(m, c, 0) : '');
      items.push({ key: m.id ? `m${m.id}` : `p${m.clientId}`, html: messageHtml(m, c, { first, last, meta, seenBy: readMap.get(m.id) }) });
    });
    patchList(els.list, items);

    // Scroll management: stick to bottom, or keep the viewport anchored when older messages are prepended.
    const newFirstKey = els.list.querySelector('[data-key^="m"]')?.dataset.key;
    if (forceBottom || wasAtBottom) scroller.scrollTop = scroller.scrollHeight;
    else if (prevFirstKey && newFirstKey !== prevFirstKey) scroller.scrollTop = prevTop + (scroller.scrollHeight - prevHeight);
    updateJump();
    maybeMarkRead();

    // Pinned list changes are rare; refetch only when the set of pinned ids changes.
    const sig = t.items.filter(m => m.pinned).map(m => m.id).join(',');
    if (sig !== ui.pinnedSig) { const first = ui.pinnedSig === ''; ui.pinnedSig = sig; if (!first || sig) void refreshPinned(); }
  }

  function groupable(a, b) {
    return a && b && a.messageType !== 'SYSTEM' && b.messageType !== 'SYSTEM' && String(a.senderId) === String(b.senderId)
      && sameDay(a.createdAt, b.createdAt) && Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) < GROUP_GAP_MS;
  }

  /** Group chats: which members have read up to (exactly) each message. */
  function seenMap(items, detail, c) {
    const map = new Map();
    if (!detail || c?.type !== 'GROUP') return map;
    const ids = items.filter(m => m.id && m.messageType !== 'SYSTEM').map(m => m.id);
    for (const member of detail.members) {
      if (isMe(member.user.id) || !member.lastReadMessageId) continue;
      let target = null;
      for (const id of ids) { if (id <= member.lastReadMessageId) target = id; else break; }
      if (target == null) continue;
      const msg = items.find(m => m.id === target);
      if (msg && String(msg.senderId) === String(member.user.id)) continue;
      if (!map.has(target)) map.set(target, []);
      map.get(target).push(member.user);
    }
    return map;
  }

  function statusLine(m, c, otherRead) {
    if (m.failed) return `<div class="msg-meta"><span class="failed">${icon('alert', 'icon-sm')} ${escapeHtml(m.failed)} · <button data-retry="${m.clientId}">Thử lại</button> · <button data-discard="${m.clientId}">Xóa</button></span></div>`;
    if (m.pending) return `<div class="msg-meta">${icon('clock')} Đang gửi…</div>`;
    if (c?.type === 'PRIVATE') {
      return otherRead >= m.id ? `<div class="msg-meta"><span class="seen">${icon('checks')}</span> Đã xem</div>` : `<div class="msg-meta">${icon('check')} Đã gửi</div>`;
    }
    return '';
  }

  function introHtml(c) {
    if (!c) return '<div></div>';
    const sub = c.type === 'GROUP' ? `Nhóm gồm ${c.memberCount} thành viên. Đây là khởi đầu của cuộc trò chuyện.` : `Đây là khởi đầu cuộc trò chuyện của bạn với ${escapeHtml(c.otherUser?.displayName || '')}. Hãy gửi một lời chào!`;
    return `<div class="chat-intro">${conversationAvatar(c, 'xl')}<h3>${escapeHtml(conversationTitle(c))}</h3>${c.otherUser ? `<span class="muted">@${escapeHtml(c.otherUser.username)}</span>` : ''}<p>${sub}</p></div>`;
  }

  function messageHtml(m, c, { first, last, meta, seenBy }) {
    const mine = isMe(m.senderId);
    const showSender = c?.type === 'GROUP' && !mine && first;
    const cls = ['msg', mine ? 'mine' : '', first ? 'is-first' : '', last ? 'is-last' : '', m.pending ? 'is-pending' : '', m.failed ? 'is-failed' : ''].join(' ');
    const attrs = m.id ? `data-id="${m.id}"` : `data-client="${m.clientId}"`;
    const sender = { id: m.senderId, displayName: m.senderName, avatarUrl: m.senderAvatarUrl };

    let body = '';
    if (m.deleted) body = `<div class="bubble is-deleted">${mine ? 'Bạn đã thu hồi tin nhắn' : 'Tin nhắn đã được thu hồi'}</div>`;
    else {
      if (m.replyTo) {
        const r = m.replyTo;
        body += `<div class="reply-quote" data-jump-to="${r.id}"><strong>${icon('reply', 'icon-sm')} ${escapeHtml(isMe(r.senderId) ? 'Bạn' : r.senderName)}</strong><span>${r.deleted ? '<i>Tin nhắn đã được thu hồi</i>' : escapeHtml(plain(r.content) || (r.messageType === 'IMAGE' ? '📷 Hình ảnh' : r.messageType === 'FILE' ? '📎 Tệp đính kèm' : ''))}</span></div>`;
      }
      if (m.attachment) {
        const a = m.attachment;
        const url = a.local ? a.url : fileUrl(a.url);
        const progress = m.pending && m.progress != null && m.progress < 1 ? `<div class="upload-progress"><span style="width:${Math.round(m.progress * 100)}%"></span></div>` : '';
        body += a.image
          ? `<div class="${m.content ? 'with-caption' : ''}"><img class="attachment-img" src="${escapeHtml(url)}" alt="${escapeHtml(a.name)}" data-zoom="${escapeHtml(url)}" loading="lazy">${progress}</div>`
          : `<a class="attachment-file ${m.content ? 'with-caption' : ''}" href="${a.local ? '#' : escapeHtml(url)}" ${a.local ? '' : 'target="_blank" rel="noopener" download'}><span class="file-ico">${icon('file')}</span><span class="file-meta"><div class="file-name ellipsis">${escapeHtml(a.name)}</div><div class="file-size">${escapeHtml(bytes(a.size))}${progress ? ' · đang tải lên' : ''}</div>${progress}</span>${a.local ? '' : icon('download')}</a>`;
      }
      if (m.content) {
        const emoji = !m.attachment && !m.replyTo && isEmojiOnly(m.content);
        body += `<div class="bubble ${emoji ? 'is-emoji' : ''}">${richText(m.content)}${m.edited ? '<span class="edited">(đã sửa)</span>' : ''}</div>`;
      }
    }

    const reactions = (m.reactions || []).length ? `<div class="reactions">${m.reactions.map(r => {
      const me = r.userIds.some(isMe);
      return `<button class="reaction ${me ? 'is-mine' : ''}" data-react="${escapeHtml(r.emoji)}" title="${r.count} người">${'<span class="emoji">' + escapeHtml(r.emoji) + '</span>'}${r.count}</button>`;
    }).join('')}</div>` : '';

    const actionsBar = m.id && !m.deleted ? `<div class="msg-actions">
        <button class="icon-btn" data-act="react" aria-label="Bày tỏ cảm xúc" title="Cảm xúc">${icon('smilePlus')}</button>
        <button class="icon-btn" data-act="reply" aria-label="Trả lời" title="Trả lời">${icon('reply')}</button>
        <button class="icon-btn" data-act="more" aria-label="Thêm" title="Thêm">${icon('more')}</button></div>` : '';

    const seen = seenBy?.length ? `<div class="seen-by" title="Đã xem: ${escapeHtml(seenBy.map(u => u.displayName).join(', '))}">${seenBy.slice(0, 6).map(u => avatar(u, 'xs')).join('')}${seenBy.length > 6 ? `<span class="muted" style="font-size:11px">+${seenBy.length - 6}</span>` : ''}</div>` : '';

    return `<div class="${cls}" ${attrs}>
        <div class="msg-avatar">${!mine && last ? avatar(sender, 'sm') : ''}</div>
        <div class="msg-col">${showSender ? `<div class="msg-sender">${escapeHtml(m.senderName)}</div>` : ''}${body}${reactions}${meta}${seen}</div>
        <span class="msg-time-hover" title="${escapeHtml(fullDate(m.createdAt))}">${escapeHtml(time(m.createdAt))}</span>
        ${actionsBar}
      </div>`;
  }

  function renderTyping() {
    if (!els.typing) return;
    const names = typingNames(els.cid);
    const wasAtBottom = ui.atBottom;
    els.typing.innerHTML = names.length ? `<div class="typing-row"><div class="msg-avatar"></div><div class="typing-bubble" title="${escapeHtml(names.join(', '))} đang nhập"><i></i><i></i><i></i></div></div>` : '';
    if (wasAtBottom) els.scroll.scrollTop = els.scroll.scrollHeight;
  }

  function updateJump() {
    if (!els.jump) return;
    els.jump.innerHTML = ui.atBottom ? '' : `<button class="jump-bottom" data-jump-bottom>${icon('arrowDown', 'icon-sm')}${ui.newWhileAway ? `<span class="badge">${ui.newWhileAway}</span> tin mới` : 'Mới nhất'}</button>`;
  }

  function maybeMarkRead() {
    if (!els.cid || document.visibilityState !== 'visible' || !ui.atBottom || state.view !== 'chats') return;
    actions.markRead(els.cid);
  }

  async function jumpTo(messageId) {
    const id = els.cid;
    let tries = 0;
    while (!state.threads.get(id)?.items.some(m => m.id === messageId) && state.threads.get(id)?.hasMore && tries++ < 15) {
      await actions.loadMessages(id, { older: true });
    }
    await new Promise(r => requestAnimationFrame(r));
    const node = els.list?.querySelector(`[data-id="${messageId}"]`);
    if (!node) return toast('Không tìm thấy tin nhắn này.');
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.remove('is-highlight');
    void node.offsetWidth;
    node.classList.add('is-highlight');
  }

  // ---------------------------------------------------------------- composer

  function canSend() {
    const c = state.conversations.get(els.cid);
    if (!c) return false;
    if (c.type === 'GROUP') return true;
    return state.friends.some(f => f.id === c.otherUser?.id);
  }

  function renderComposerState() {
    if (!els.composer) return;
    const blocked = !canSend();
    if (blocked !== !!els.composer.querySelector('.composer-blocked')) renderComposer();
  }

  function renderComposer() {
    if (!els.composer) return;
    if (!canSend()) {
      els.input = null;
      els.composer.innerHTML = `<div class="composer-blocked">${icon('lock', 'icon-sm')} Hai bạn không còn là bạn bè. Kết bạn lại để tiếp tục nhắn tin.</div>`;
      return;
    }
    const ctx = ui.edit ? { icon: 'pencil', title: 'Chỉnh sửa tin nhắn', text: ui.edit.content }
      : ui.reply ? { icon: 'reply', title: `Trả lời ${isMe(ui.reply.senderId) ? 'chính bạn' : ui.reply.senderName}`, text: ui.reply.content || (ui.reply.attachment ? ui.reply.attachment.name : '') } : null;
    const prevValue = els.input?.value ?? drafts.get(els.cid) ?? '';
    els.composer.innerHTML = `
      <form class="composer" data-form>
        ${ctx ? `<div class="composer-context">${icon(ctx.icon, 'icon-sm')}<div class="ctx-body ellipsis"><strong>${escapeHtml(ctx.title)}</strong><span class="ellipsis">${escapeHtml(ctx.text)}</span></div><button type="button" class="icon-btn icon-btn-sm" data-cancel-ctx aria-label="Hủy">${icon('x', 'icon-sm')}</button></div>` : ''}
        <div class="composer-row">
          <button type="button" class="icon-btn" data-attach aria-label="Đính kèm tệp" data-tip="Đính kèm (tối đa 10 MB)" ${ui.edit ? 'disabled' : ''}>${icon('paperclip')}</button>
          <input type="file" data-file multiple hidden>
          <textarea rows="1" data-input placeholder="${ui.edit ? 'Sửa tin nhắn…' : 'Nhập tin nhắn…'}" maxlength="4000" aria-label="Soạn tin nhắn"></textarea>
          <button type="button" class="icon-btn" data-emoji aria-label="Chèn emoji">${icon('smile')}</button>
          <button class="send-btn" type="submit" data-send aria-label="${ui.edit ? 'Lưu' : 'Gửi'}" disabled>${icon(ui.edit ? 'check' : 'send')}</button>
        </div>
      </form>
      <div class="composer-hint"><span><span class="kbd">${state.prefs.enterToSend ? 'Enter' : 'Ctrl Enter'}</span> để gửi · <span class="kbd">Shift Enter</span> xuống dòng</span><span>**đậm** · \`code\`</span></div>`;
    els.input = $('[data-input]', els.composer);
    els.send = $('[data-send]', els.composer);
    els.input.value = ui.edit ? ui.edit.content : prevValue;
    autosize();
    bindComposer();
  }

  function autosize() {
    const input = els.input;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
    els.send.disabled = !input.value.trim();
  }

  function bindComposer() {
    const form = $('[data-form]', els.composer);
    const fileInput = $('[data-file]', els.composer);
    els.input.addEventListener('input', () => { autosize(); if (!ui.edit && els.input.value.trim()) actions.notifyTyping(els.cid); });
    els.input.addEventListener('keydown', e => {
      const enterSends = state.prefs.enterToSend ? (e.key === 'Enter' && !e.shiftKey && !e.isComposing) : (e.key === 'Enter' && (e.ctrlKey || e.metaKey));
      if (enterSends) { e.preventDefault(); form.requestSubmit(); }
      else if (e.key === 'Escape' && (ui.reply || ui.edit)) { e.preventDefault(); ui.reply = ui.edit = null; renderComposer(); els.input.focus(); }
      else if (e.key === 'ArrowUp' && !els.input.value) {
        const last = [...(state.threads.get(els.cid)?.items || [])].reverse().find(m => isMe(m.senderId) && m.id && !m.deleted && m.messageType === 'TEXT');
        if (last) { e.preventDefault(); startEdit(last); }
      }
    });
    els.input.addEventListener('paste', e => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); files.forEach(sendFile); }
    });
    form.addEventListener('submit', e => { e.preventDefault(); submit(); });
    $('[data-cancel-ctx]', els.composer)?.addEventListener('click', () => { ui.reply = ui.edit = null; renderComposer(); els.input.focus(); });
    $('[data-attach]', els.composer).addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => { [...fileInput.files].forEach(sendFile); fileInput.value = ''; });
    $('[data-emoji]', els.composer).addEventListener('click', e => {
      const menu = openMenu(e.currentTarget, [], { html: `<div class="emoji-grid">${EMOJI_PICKER.map(x => `<button type="button" data-e="${x}">${x}</button>`).join('')}</div>` });
      menu.addEventListener('click', ev => {
        const b = ev.target.closest('[data-e]');
        if (!b) return;
        const { selectionStart: s, selectionEnd: en, value } = els.input;
        els.input.value = value.slice(0, s) + b.dataset.e + value.slice(en);
        els.input.selectionStart = els.input.selectionEnd = s + b.dataset.e.length;
        autosize();
        els.input.focus();
      });
    });
  }

  async function submit() {
    const content = els.input.value.trim();
    if (!content) return;
    const id = els.cid;
    if (ui.edit) {
      const target = ui.edit;
      ui.edit = null;
      els.input.value = '';
      renderComposer();
      if (content !== target.content) actions.editMessage(target.id, content).catch(toastError);
      els.input.focus();
      return;
    }
    const replyTo = ui.reply;
    ui.reply = null;
    els.input.value = '';
    drafts.delete(id);
    actions.stopTyping(id);
    renderComposer();
    els.input.focus();
    ui.atBottom = true;
    actions.sendMessage(id, { content, replyTo }).catch(() => {});
  }

  function sendFile(file) {
    if (file.size > 10 * 1024 * 1024) { toast(`“${file.name}” lớn hơn 10 MB.`, { type: 'error' }); return; }
    const replyTo = ui.reply;
    if (replyTo) { ui.reply = null; renderComposer(); }
    ui.atBottom = true;
    actions.sendMessage(els.cid, { file, replyTo }).catch(() => {});
  }

  function startEdit(m) { ui.reply = null; ui.edit = m; renderComposer(); els.input.focus(); els.input.setSelectionRange(els.input.value.length, els.input.value.length); }
  function startReply(m) { ui.edit = null; ui.reply = m; renderComposer(); els.input.focus(); }

  // ---------------------------------------------------------------- search in conversation

  const runSearch = debounce(async q => {
    ui.searchQuery = q;
    if (q.trim().length < 2) { ui.searchHits = null; return renderSearch(); }
    try { ui.searchHits = await actions.searchMessages(q.trim(), els.cid); } catch (e) { toastError(e); }
    renderSearch();
  }, 250);

  function renderSearch() {
    if (!els.search) return;
    els.search.hidden = !ui.searchOpen;
    if (!ui.searchOpen) return;
    if (!els.search.querySelector('[data-search-input]')) {
      els.search.innerHTML = `<div class="inline-search"><label class="input-icon">${icon('search', 'icon-sm')}<input class="input" data-search-input placeholder="Tìm tin nhắn trong cuộc trò chuyện…"></label><button class="btn btn-ghost btn-sm" data-close-search>Đóng</button></div><div data-search-results></div>`;
      const input = $('[data-search-input]', els.search);
      input.addEventListener('input', () => runSearch(input.value));
      input.addEventListener('keydown', e => { if (e.key === 'Escape') toggleSearch(false); });
      $('[data-close-search]', els.search).addEventListener('click', () => toggleSearch(false));
      input.focus();
    }
    const results = $('[data-search-results]', els.search);
    if (!ui.searchHits) { results.innerHTML = ''; return; }
    results.innerHTML = `<div class="search-results scroll">${ui.searchHits.length ? ui.searchHits.map(h => `
        <div class="search-hit" data-jump-to="${h.message.id}">${avatar({ id: h.message.senderId, displayName: h.message.senderName, avatarUrl: h.message.senderAvatarUrl }, 'sm')}
          <div class="ellipsis" style="flex:1"><div class="meta">${escapeHtml(h.message.senderName)} · ${escapeHtml(dayLabel(h.message.createdAt))} ${escapeHtml(time(h.message.createdAt))}</div>
          <div class="ellipsis">${highlight(h.message.content, ui.searchQuery.trim())}</div></div></div>`).join('')
      : '<div class="empty" style="padding:18px">Không có kết quả phù hợp.</div>'}</div>`;
  }

  function toggleSearch(force) {
    ui.searchOpen = force ?? !ui.searchOpen;
    if (!ui.searchOpen) { ui.searchHits = null; if (els.search) els.search.innerHTML = ''; }
    renderSearch();
    renderHead();
  }

  // ---------------------------------------------------------------- events

  function bindEvents() {
    const section = $('.chat', root);
    els.scroll.addEventListener('scroll', () => {
      const s = els.scroll;
      const atBottom = s.scrollHeight - s.scrollTop - s.clientHeight < 80;
      if (atBottom !== ui.atBottom) { ui.atBottom = atBottom; if (atBottom) ui.newWhileAway = 0; updateJump(); }
      if (atBottom) maybeMarkRead();
      const t = state.threads.get(els.cid);
      if (s.scrollTop < 150 && t?.hasMore && !t.loading) void actions.loadMessages(els.cid, { older: true });
    }, { passive: true });

    delegate(section, 'click', '[data-toggle-info]', () => { state.infoOpen = !state.infoOpen; localStorage.setItem('infoOpen', state.infoOpen); emit('info'); renderHead(); });
    delegate(section, 'click', '[data-toggle-search]', () => toggleSearch());
    delegate(section, 'click', '[data-toggle-mute]', () => { const c = state.conversations.get(els.cid); actions.updateSettings(els.cid, { muted: !c.muted }).catch(toastError); });
    delegate(section, 'click', '[data-jump-bottom]', () => { els.scroll.scrollTo({ top: els.scroll.scrollHeight, behavior: 'smooth' }); });
    delegate(section, 'click', '[data-jump-to]', (e, el) => jumpTo(Number(el.dataset.jumpTo)));
    delegate(section, 'click', '[data-load-older]', () => actions.loadMessages(els.cid, { older: true }));
    delegate(section, 'click', '[data-zoom]', (e, el) => openLightbox(el.dataset.zoom, el.alt));
    delegate(section, 'click', '[data-retry]', (e, el) => actions.retryMessage(els.cid, el.dataset.retry)?.catch(() => {}));
    delegate(section, 'click', '[data-discard]', (e, el) => actions.discardMessage(els.cid, el.dataset.discard));
    delegate(section, 'click', '[data-react]', (e, el) => {
      const id = Number(el.closest('.msg')?.dataset.id);
      if (id) actions.toggleReaction(id, el.dataset.react).catch(toastError);
    });
    delegate(section, 'click', '[data-act]', (e, el) => onAction(el.dataset.act, el));
    delegate(section, 'dblclick', '.msg[data-id] .bubble', (e, el) => {
      const id = Number(el.closest('.msg').dataset.id);
      actions.toggleReaction(id, '❤️').catch(toastError);
    });

    // Drag & drop upload
    let depth = 0;
    section.addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files') && canSend()) { depth++; els.drop.hidden = false; } });
    section.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) els.drop.hidden = true; });
    section.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    section.addEventListener('drop', e => {
      e.preventDefault();
      depth = 0;
      els.drop.hidden = true;
      if (canSend()) [...(e.dataTransfer?.files || [])].forEach(sendFile);
    });
  }

  function findMessage(id) { return state.threads.get(els.cid)?.items.find(m => m.id === id); }

  function onAction(act, el) {
    const row = el.closest('.msg');
    const m = findMessage(Number(row.dataset.id));
    if (!m) return;
    if (act === 'reply') return startReply(m);
    if (act === 'react') {
      const menu = openMenu(el, [], { align: isMe(m.senderId) ? 'end' : 'start', html: `<div class="emoji-bar">${ALL_REACTIONS.map(x => `<button data-e="${x}" title="${x}">${x}</button>`).join('')}</div>` });
      menu.addEventListener('click', e => {
        const b = e.target.closest('[data-e]');
        if (!b) return;
        menu.remove();
        el.classList.remove('is-open');
        actions.toggleReaction(m.id, b.dataset.e).catch(toastError);
      });
      return;
    }
    if (act === 'more') {
      const c = state.conversations.get(els.cid);
      const mine = isMe(m.senderId);
      const admin = c?.type === 'GROUP' && ['OWNER', 'ADMIN'].includes(c.myRole);
      const items = [
        { label: 'Trả lời', icon: 'reply', onSelect: () => startReply(m) },
        ...(m.content ? [{ label: 'Sao chép', icon: 'copy', onSelect: () => navigator.clipboard?.writeText(m.content).then(() => toast('Đã sao chép', { type: 'success', timeout: 1500 })) }] : []),
        ...(mine && m.messageType === 'TEXT' ? [{ label: 'Chỉnh sửa', icon: 'pencil', onSelect: () => startEdit(m) }] : []),
        { label: m.pinned ? 'Bỏ ghim' : 'Ghim tin nhắn', icon: 'pin', onSelect: () => actions.setPinned(m.id, !m.pinned).catch(toastError) },
        ...(mine || admin ? [{ sep: true }, {
          label: 'Thu hồi với mọi người', icon: 'trash', danger: true, onSelect: async () => {
            if (await confirmDialog({ title: 'Thu hồi tin nhắn?', message: 'Tin nhắn sẽ bị gỡ với tất cả thành viên. Không thể hoàn tác.', confirmLabel: 'Thu hồi', danger: true }))
              actions.deleteMessage(m.id).catch(toastError);
          },
        }] : []),
      ];
      openMenu(el, items, { align: mine ? 'end' : 'start' });
    }
  }

  // Count messages arriving while scrolled up.
  on('thread', () => {
    if (!els.cid) return;
    const t = state.threads.get(els.cid);
    const lastId = t?.items.filter(m => m.id).at(-1)?.id;
    if (!ui.atBottom && ui.lastSeenTail && lastId > ui.lastSeenTail) {
      ui.newWhileAway += t.items.filter(m => m.id > ui.lastSeenTail && !isMe(m.senderId)).length;
      updateJump();
    }
    ui.lastSeenTail = lastId;
  });

  window.addEventListener('rinchat:jump', e => { if (els.cid) void jumpTo(e.detail); });

  // Keep "seen x minutes ago" labels fresh.
  setInterval(renderHead, 60_000);
}
