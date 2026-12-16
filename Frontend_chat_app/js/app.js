// Bootstrap: session, routing, realtime wiring, notifications and theming.
import { api, session, refreshTokenIfStale } from './core/api.js';
import { connect, onEvent, onStatus, disconnect } from './core/realtime.js';
import { state, emit, on, totalUnread, conversationTitle, setPref } from './core/store.js';
import { handleEvent, loadConversations, loadFriends, loadMessages, loadDetail } from './core/actions.js';
import { icon } from './core/icons.js';
import { $, $$ } from './core/dom.js';
import { avatar } from './ui/avatar.js';
import { toast } from './ui/toast.js';
import { mountSidebar } from './views/sidebar.js';
import { mountChat } from './views/chat.js';
import { mountInfo } from './views/info.js';
import { mountFriends } from './views/friends.js';
import { mountDiscover } from './views/discover.js';
import { mountSettings } from './views/settings.js';
import { openPalette } from './views/palette.js';

if (session.token) void boot();

async function boot() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  on('prefs', applyTheme);

  try {
    state.me = await api('/api/users/me');
    session.save(null, state.me);
  } catch { return; } // 401 already redirected

  renderRail();
  on('conversations', renderRail);
  on('friends', renderRail);
  on('me', renderRail);
  on('view', renderRail);

  mountSidebar($('#sidebar'));
  mountChat($('#main'));
  mountInfo($('#info'));
  mountFriends($('[data-view="friends"]'));
  mountDiscover($('[data-view="discover"]'));
  mountSettings($('[data-view="settings"]'));

  on('conversations', updateTitle);
  onEvent(event => handleEvent(event, notify));
  onStatus(handleStatus);

  await Promise.allSettled([loadConversations(), loadFriends()]);
  connect();
  route();
  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', disconnect);
  document.addEventListener('keydown', globalKeys);
  document.addEventListener('visibilitychange', () => emit('visibility'));
  void refreshTokenIfStale();
  setInterval(() => refreshTokenIfStale(), 30 * 60 * 1000);
}

// ------------------------------------------------------------------ routing
// #/            inbox            #/c/:id      conversation
// #/friends     friends          #/discover   find people        #/settings/:section
function route() {
  const [, head, arg] = location.hash.replace(/^#/, '').split('/');
  const view = ['friends', 'discover', 'settings'].includes(head) ? head : 'chats';
  state.view = view;
  state.settingsSection = view === 'settings' ? (arg || 'profile') : state.settingsSection;
  const nextActive = head === 'c' && arg ? Number(arg) : null;
  if (view === 'chats' && nextActive !== state.activeId) {
    state.activeId = nextActive;
    if (nextActive) {
      if (!state.conversations.has(nextActive)) { location.hash = '#/'; return; }
      void loadDetail(nextActive).catch(() => {});
    }
    emit('active');
  }
  $$('#workspace > .view').forEach(el => { el.hidden = el.dataset.view !== view; });
  $('[data-view="chats"]').classList.toggle('has-active', !!state.activeId);
  emit('view');
}

// ------------------------------------------------------------------ rail

function renderRail() {
  const unread = totalUnread();
  const requests = state.requests.received.length;
  const item = (view, ico, label, badge = 0) => `<a class="rail-btn ${state.view === view ? 'is-active' : ''}" href="#/${view === 'chats' ? '' : view}" data-tip="${label}" aria-label="${label}">${icon(ico)}${badge ? `<span class="badge">${badge > 99 ? '99+' : badge}</span>` : ''}</a>`;
  $('#rail').innerHTML = `
    <a class="logo" href="#/" aria-label="Rinchat">${icon('logo')}</a>
    <div class="rail-nav">
      ${item('chats', 'chat', 'Tin nhắn', unread)}
      ${item('friends', 'users', 'Bạn bè', requests)}
      ${item('discover', 'compass', 'Khám phá')}
      ${item('settings', 'settings', 'Cài đặt')}
    </div>
    <div class="rail-spacer"></div>
    <button class="rail-btn rail-extra" data-tip="Tìm nhanh (Ctrl K)" data-palette aria-label="Tìm nhanh">${icon('search')}</button>
    <button class="rail-btn rail-extra" data-tip="Đổi giao diện" data-theme-toggle aria-label="Đổi giao diện">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
    <a class="rail-me" href="#/settings/profile" data-tip="${state.me?.displayName || ''}">${avatar(state.me, 'sm', { presence: false })}</a>`;
  $('[data-palette]', $('#rail'))?.addEventListener('click', () => openPalette());
  $('[data-theme-toggle]', $('#rail'))?.addEventListener('click', () => {
    setPref('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
}

function applyTheme() {
  const pref = state.prefs.theme;
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if ($('#rail').childElementCount) renderRail();
}

function updateTitle() {
  const unread = totalUnread();
  document.title = unread ? `(${unread}) Rinchat` : 'Rinchat';
}

// ------------------------------------------------------------------ connection status

function handleStatus(status, info) {
  state.connection = status;
  const host = $('#conn');
  if (status === 'online') {
    host.innerHTML = '';
    if (info?.reconnected) {
      // Catch up on anything missed while disconnected.
      void loadConversations();
      void loadFriends();
      if (state.activeId) { void loadMessages(state.activeId); void loadDetail(state.activeId); }
    }
  } else {
    host.innerHTML = `<div class="conn-banner">${status === 'offline' ? icon('wifiOff', 'icon-sm') : '<span class="spinner"></span>'}
      ${status === 'offline' ? 'Mất kết nối. Đang thử lại…' : 'Đang kết nối lại…'}</div>`;
  }
  emit('connection');
}

// ------------------------------------------------------------------ notifications

let audioCtx;
function ping() {
  try {
    audioCtx ||= new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audioCtx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.26);
  } catch { /* audio unavailable */ }
}

function notify(payload) {
  if (payload.error) { toast(payload.error, { type: 'error' }); return; }
  if (payload.friendRequest) {
    toast(`${payload.friendRequest.sender.displayName} đã gửi lời mời kết bạn`, { onClick: () => { location.hash = '#/friends'; } });
    if (state.prefs.sound) ping();
    return;
  }
  const c = state.conversations.get(payload.conversationId);
  if (!c || c.muted) return;
  const hidden = document.visibilityState !== 'visible';
  const viewing = state.activeId === payload.conversationId && !hidden;
  if (viewing) return;
  if (state.prefs.sound) ping();
  const title = conversationTitle(c);
  const preview = payload.messageType === 'IMAGE' ? '📷 Hình ảnh' : payload.messageType === 'FILE' ? `📎 ${payload.attachment?.name || 'Tệp'}` : payload.content;
  const body = c.type === 'GROUP' ? `${payload.senderName}: ${preview}` : preview;
  if (hidden && state.prefs.notifications && 'Notification' in window && Notification.permission === 'granted') {
    const n = new Notification(title, { body, tag: `c${c.id}`, silent: true });
    n.onclick = () => { window.focus(); location.hash = `#/c/${c.id}`; n.close(); };
  } else if (!hidden) {
    toast(`${title}: ${body}`, { onClick: () => { location.hash = `#/c/${c.id}`; } });
  }
}

// ------------------------------------------------------------------ shortcuts

function globalKeys(e) {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    // Alt+↑/↓ switches conversations like Slack.
    const ids = [...document.querySelectorAll('.conv-item')].map(el => Number(el.dataset.id));
    if (!ids.length) return;
    e.preventDefault();
    const index = ids.indexOf(state.activeId);
    const next = ids[(index + (e.key === 'ArrowDown' ? 1 : -1) + ids.length) % ids.length];
    location.hash = `#/c/${next}`;
  }
}
