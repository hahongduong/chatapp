// Application commands: talk to the API / socket and keep the store consistent.
import { api, upload } from './api.js';
import { publish } from './realtime.js';
import { state, emit, isMe } from './store.js';

// ------------------------------------------------------------------ conversations

export async function loadConversations() {
  const list = await api('/api/conversations');
  state.conversations = new Map(list.map(c => [c.id, c]));
  emit('conversations');
}

export function upsertConversation(c) {
  const previous = state.conversations.get(c.id);
  // Keep the local unread=0 for the conversation the user is looking at.
  if (state.activeId === c.id && document.visibilityState === 'visible') c = { ...c, unreadCount: 0 };
  state.conversations.set(c.id, { ...previous, ...c });
  emit('conversations');
}

export async function loadDetail(id) {
  const detail = await api(`/api/conversations/${id}`);
  state.details.set(id, detail);
  detail.members.forEach(m => { if (!state.presence.has(m.user.id)) state.presence.set(m.user.id, { status: m.user.status, lastSeenAt: m.user.lastSeenAt }); });
  emit('detail');
  return detail;
}

export async function openPrivate(userId) {
  const c = await api(`/api/conversations/private/${userId}`, { method: 'POST' });
  upsertConversation(c);
  return c.id;
}

export async function createGroup(name, memberIds) {
  const c = await api('/api/conversations/groups', { method: 'POST', body: { name, memberIds } });
  upsertConversation(c);
  return c.id;
}

export async function updateSettings(id, settings) {
  upsertConversation(await api(`/api/conversations/${id}/settings`, { method: 'PUT', body: settings }));
}

export async function updateGroup(id, body) {
  state.details.set(id, await api(`/api/conversations/${id}`, { method: 'PATCH', body }));
  emit('detail');
}

export async function addMembers(id, userIds) {
  state.details.set(id, await api(`/api/conversations/${id}/members`, { method: 'POST', body: { userIds } }));
  emit('detail');
}

export async function removeMember(id, userId) {
  await api(`/api/conversations/${id}/members/${userId}`, { method: 'DELETE' });
  if (isMe(userId)) dropConversation(id);
  else await loadDetail(id);
}

export async function changeRole(id, userId, role) {
  state.details.set(id, await api(`/api/conversations/${id}/members/${userId}/role`, { method: 'PUT', body: { role } }));
  emit('detail');
}

function dropConversation(id) {
  state.conversations.delete(id);
  state.details.delete(id);
  state.threads.delete(id);
  if (state.activeId === id) { state.activeId = null; location.hash = '#/'; }
  emit('conversations', 'active');
}

// ------------------------------------------------------------------ messages

export function thread(id) {
  if (!state.threads.has(id)) state.threads.set(id, { items: [], hasMore: true, cursor: null, loading: false, loaded: false });
  return state.threads.get(id);
}

export async function loadMessages(id, { older = false } = {}) {
  const t = thread(id);
  if (t.loading || (older && !t.hasMore)) return;
  t.loading = true;
  emit('thread');
  try {
    const params = new URLSearchParams({ size: '40' });
    if (older && t.cursor) params.set('before', t.cursor);
    const page = await api(`/api/conversations/${id}/messages?${params}`);
    if (older) t.items = [...page.items, ...t.items];
    else {
      // Fresh load (or reconnect catch-up): keep still-pending local messages at the end.
      const pending = t.items.filter(m => m.pending || m.failed);
      t.items = [...page.items, ...pending];
    }
    t.hasMore = page.hasMore;
    t.cursor = page.nextCursor;
    t.loaded = true;
  } finally {
    t.loading = false;
    emit('thread');
  }
}

function insertMessage(message) {
  const t = thread(message.conversationId);
  if (t.items.some(m => m.id === message.id)) return false;
  const pendingIndex = message.clientId ? t.items.findIndex(m => m.clientId === message.clientId && !m.id) : -1;
  if (pendingIndex >= 0) t.items.splice(pendingIndex, 1, message);
  else t.items.push(message);
  return true;
}

function replaceMessage(message) {
  const t = state.threads.get(message.conversationId);
  if (!t) return;
  const index = t.items.findIndex(m => m.id === message.id);
  if (index >= 0) t.items[index] = message;
}

let clientSeq = 0;
/** Optimistic send: render immediately, reconcile with the server echo via clientId. */
export async function sendMessage(conversationId, { content = '', replyTo = null, file = null }) {
  const t = thread(conversationId);
  const clientId = `c${Date.now().toString(36)}${(clientSeq++).toString(36)}`;
  const local = {
    clientId, pending: true, conversationId, senderId: state.me.id, senderName: state.me.displayName,
    senderAvatarUrl: state.me.avatarUrl, content, messageType: file ? (file.type.startsWith('image/') && !file.type.includes('svg') ? 'IMAGE' : 'FILE') : 'TEXT',
    replyTo: replyTo ? { id: replyTo.id, senderId: replyTo.senderId, senderName: replyTo.senderName, content: replyTo.content, messageType: replyTo.messageType, deleted: false } : null,
    reactions: [], createdAt: new Date().toISOString(), progress: file ? 0 : null,
    attachment: file ? { name: file.name, size: file.size, contentType: file.type, image: file.type.startsWith('image/'), url: URL.createObjectURL(file), local: true } : null,
    retry: { content, replyTo, file },
  };
  t.items.push(local);
  emit('thread');
  try {
    let attachmentId = null;
    if (file) {
      const uploaded = await upload(file, p => { local.progress = p; emit('thread'); });
      attachmentId = uploaded.id;
    }
    const saved = await api(`/api/conversations/${conversationId}/messages`, {
      method: 'POST', body: { content, replyToId: replyTo?.id ?? null, attachmentId, clientId },
    });
    insertMessage(saved);
    bumpConversation(saved);
  } catch (error) {
    local.pending = false;
    local.failed = error.message;
    emit('thread');
    throw error;
  }
}

export function retryMessage(conversationId, clientId) {
  const t = thread(conversationId);
  const index = t.items.findIndex(m => m.clientId === clientId && m.failed);
  if (index < 0) return;
  const [failed] = t.items.splice(index, 1);
  return sendMessage(conversationId, failed.retry);
}

export function discardMessage(conversationId, clientId) {
  const t = thread(conversationId);
  t.items = t.items.filter(m => m.clientId !== clientId || m.id);
  emit('thread');
}

export async function editMessage(id, content) { applyUpdate(await api(`/api/messages/${id}`, { method: 'PATCH', body: { content } })); }
export async function deleteMessage(id) { applyUpdate(await api(`/api/messages/${id}`, { method: 'DELETE' })); }
export async function toggleReaction(id, emoji) { applyUpdate(await api(`/api/messages/${id}/reactions`, { method: 'POST', body: { emoji } })); }
export async function setPinned(id, pinned) { applyUpdate(await api(`/api/messages/${id}/pin`, { method: pinned ? 'PUT' : 'DELETE' })); }
export const searchMessages = (q, conversationId) =>
  api(`/api/messages/search?${new URLSearchParams({ q, ...(conversationId ? { conversationId } : {}) })}`);

function applyUpdate(message) {
  replaceMessage(message);
  const c = state.conversations.get(message.conversationId);
  if (c?.lastMessage?.id === message.id) upsertConversation({ ...c, lastMessage: message });
  emit('thread');
}

function bumpConversation(message) {
  const c = state.conversations.get(message.conversationId);
  if (!c) return;
  const incoming = !isMe(message.senderId) && message.messageType !== 'SYSTEM';
  const viewing = state.activeId === message.conversationId && document.visibilityState === 'visible';
  state.conversations.set(c.id, {
    ...c, lastMessage: message, updatedAt: message.createdAt,
    unreadCount: incoming && !viewing ? (c.unreadCount || 0) + 1 : (viewing ? 0 : c.unreadCount),
  });
  emit('conversations');
}

// ------------------------------------------------------------------ read state & typing

const readTimers = new Map();
/** Debounced: advance my read pointer for the active conversation. */
export function markRead(conversationId) {
  const c = state.conversations.get(conversationId);
  const t = state.threads.get(conversationId);
  const last = t?.items.filter(m => m.id).at(-1);
  if (!last) return;
  if (c?.unreadCount) { state.conversations.set(conversationId, { ...c, unreadCount: 0 }); emit('conversations'); }
  const detail = state.details.get(conversationId);
  const mine = detail?.members.find(m => isMe(m.user.id));
  if (mine && (mine.lastReadMessageId ?? 0) >= last.id) return;
  clearTimeout(readTimers.get(conversationId));
  readTimers.set(conversationId, setTimeout(() => {
    api(`/api/conversations/${conversationId}/read`, { method: 'PUT', body: { messageId: last.id } }).catch(() => {});
  }, 400));
}

let typingSentAt = 0;
let typingStopTimer;
export function notifyTyping(conversationId) {
  const now = Date.now();
  if (now - typingSentAt > 2500) {
    typingSentAt = now;
    publish('/app/typing', { conversationId, typing: true });
  }
  clearTimeout(typingStopTimer);
  typingStopTimer = setTimeout(() => stopTyping(conversationId), 3500);
}
export function stopTyping(conversationId) {
  clearTimeout(typingStopTimer);
  if (!typingSentAt) return;
  typingSentAt = 0;
  publish('/app/typing', { conversationId, typing: false });
}

// ------------------------------------------------------------------ friends

export async function loadFriends() {
  const [friends, received, sent] = await Promise.all([
    api('/api/friends'), api('/api/friend-requests/received'), api('/api/friend-requests/sent'),
  ]);
  state.friends = friends;
  state.requests = { received, sent };
  friends.forEach(f => { if (!state.presence.has(f.id)) state.presence.set(f.id, { status: f.status, lastSeenAt: f.lastSeenAt }); });
  emit('friends');
}

export async function respondRequest(id, action) {
  if (action === 'cancel') await api(`/api/friend-requests/${id}`, { method: 'DELETE' });
  else await api(`/api/friend-requests/${id}/${action}`, { method: 'PUT' });
  await loadFriends();
}

export async function sendFriendRequest(userId) {
  await api(`/api/friend-requests/${userId}`, { method: 'POST' });
  await loadFriends();
}

export async function removeFriend(userId) {
  await api(`/api/friends/${userId}`, { method: 'DELETE' });
  await loadFriends();
}

// ------------------------------------------------------------------ realtime event reducer

export function handleEvent(event, notify) {
  const { type, conversationId: cid, payload } = event;
  switch (type) {
    case 'MESSAGE_CREATED': {
      if (!state.conversations.has(cid)) { loadConversations().catch(() => {}); return; }
      const t = state.threads.get(cid);
      const fresh = t ? insertMessage(payload) : true;
      if (t) emit('thread');
      if (fresh || !t) bumpConversation(payload);
      clearTyping(cid, payload.senderId);
      if (!isMe(payload.senderId) && payload.messageType !== 'SYSTEM') notify?.(payload);
      if (payload.messageType === 'SYSTEM' && state.details.has(cid)) loadDetail(cid).catch(() => {});
      break;
    }
    case 'MESSAGE_UPDATED':
      applyUpdate(payload);
      break;
    case 'READ': {
      const detail = state.details.get(cid);
      const member = detail?.members.find(m => m.user.id === payload.userId);
      if (member) { member.lastReadMessageId = payload.lastReadMessageId; emit('thread'); }
      if (isMe(payload.userId)) {
        const c = state.conversations.get(cid);
        if (c?.unreadCount) { state.conversations.set(cid, { ...c, unreadCount: 0 }); emit('conversations'); }
      }
      break;
    }
    case 'TYPING': {
      if (!state.typing.has(cid)) state.typing.set(cid, new Map());
      const map = state.typing.get(cid);
      if (payload.typing) map.set(payload.userId, { name: payload.displayName, until: Date.now() + 5000 });
      else map.delete(payload.userId);
      emit('typing');
      setTimeout(() => emit('typing'), 5100);
      break;
    }
    case 'PRESENCE':
      state.presence.set(payload.userId, { status: payload.status, lastSeenAt: payload.lastSeenAt });
      emit('presence');
      break;
    case 'CONVERSATION_UPSERTED':
      upsertConversation(payload);
      if (state.details.has(cid)) loadDetail(cid).catch(() => {});
      break;
    case 'CONVERSATION_REMOVED':
      dropConversation(cid);
      break;
    case 'FRIEND_REQUEST_RECEIVED':
      loadFriends().catch(() => {});
      notify?.({ friendRequest: payload });
      break;
    case 'FRIEND_REQUEST_UPDATED':
    case 'FRIENDSHIP_CHANGED':
      loadFriends().catch(() => {});
      break;
    case 'ERROR':
      notify?.({ error: payload?.message });
      break;
    default:
      break;
  }
}

function clearTyping(cid, userId) {
  const map = state.typing.get(cid);
  if (map?.delete(userId)) emit('typing');
}
