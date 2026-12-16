// Central client state with topic-based change notifications.
const listeners = new Map();

export const state = {
  me: null,
  view: 'chats',                 // chats | friends | discover | settings
  activeId: null,                // active conversation id
  conversations: new Map(),      // id -> ConversationDto
  details: new Map(),            // id -> ConversationDetailDto (members, read pointers)
  threads: new Map(),            // id -> { items: MessageDto[], hasMore, cursor, loading, loaded }
  typing: new Map(),             // conversationId -> Map(userId -> { name, until })
  presence: new Map(),           // userId -> { status, lastSeenAt }
  friends: [],
  requests: { received: [], sent: [] },
  connection: 'connecting',      // connecting | online | offline
  filter: 'all',                 // all | unread | groups
  query: '',
  infoOpen: localStorage.getItem('infoOpen') !== 'false',
  prefs: {
    theme: localStorage.getItem('theme') || 'system',
    notifications: localStorage.getItem('notifications') === 'true',
    sound: localStorage.getItem('sound') !== 'false',
    enterToSend: localStorage.getItem('enterToSend') !== 'false',
  },
};

export function on(topic, fn) {
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic).add(fn);
  return () => listeners.get(topic).delete(fn);
}

let queued = new Set();
let scheduled = false;
function flush() {
  if (!scheduled) return;
  const batch = queued;
  queued = new Set();
  scheduled = false;
  batch.forEach(topic => listeners.get(topic)?.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }));
}

/**
 * Batches notifications so bursts of events render once. Uses the next animation frame,
 * with a timer fallback because browsers pause rAF in background tabs.
 */
export function emit(...topics) {
  topics.forEach(t => queued.add(t));
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(flush);
  setTimeout(flush, 50);
}

export function setPref(key, value) {
  state.prefs[key] = value;
  localStorage.setItem(key, String(value));
  emit('prefs');
}

// ---------- derived helpers ----------
export const isMe = id => state.me && String(id) === String(state.me.id);

export function presenceOf(user) {
  if (!user) return { online: false };
  const live = state.presence.get(user.id);
  const status = live?.status || user.status;
  return { online: status === 'ONLINE', lastSeenAt: live?.lastSeenAt || user.lastSeenAt };
}

export function conversationTitle(c) {
  if (!c) return '';
  return c.type === 'GROUP' ? (c.name || 'Nhóm') : (c.otherUser?.displayName || c.name || 'Người dùng');
}

export function sortedConversations() {
  return [...state.conversations.values()].sort((a, b) =>
    (b.pinned - a.pinned) || (new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)));
}

export function totalUnread() {
  let total = 0;
  state.conversations.forEach(c => { if (!c.muted) total += c.unreadCount || 0; });
  return total;
}

export function typingNames(conversationId) {
  const entries = state.typing.get(conversationId);
  if (!entries) return [];
  const now = Date.now();
  const names = [];
  entries.forEach((v, k) => { if (v.until > now) names.push(v.name); else entries.delete(k); });
  return names;
}
