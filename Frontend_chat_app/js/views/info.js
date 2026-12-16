import { state, on, emit, isMe, presenceOf } from '../core/store.js';
import * as actions from '../core/actions.js';
import { api, fileUrl, upload } from '../core/api.js';
import { icon } from '../core/icons.js';
import { escapeHtml, relative, bytes, shortStamp } from '../core/format.js';
import { roleLabel } from '../core/i18n.js';
import { delegate } from '../core/dom.js';
import { avatar, conversationAvatar } from '../ui/avatar.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast, toastError } from '../ui/toast.js';
import { openLightbox } from '../ui/lightbox.js';
import { openAddMembersDialog } from './dialogs.js';

export function mountInfo(root) {
  let media = { id: null, items: [] };
  let pinned = { id: null, items: [] };

  ['active', 'info', 'detail', 'conversations', 'presence', 'view'].forEach(t => on(t, render));
  on('thread', () => {
    // Refresh shared media/pins when something in the active thread changes.
    if (!state.activeId || root.hidden) return;
    const t = state.threads.get(state.activeId);
    const sig = (t?.items || []).filter(m => (m.attachment && m.id) || m.pinned).map(m => `${m.id}${m.pinned ? 'p' : ''}${m.deleted ? 'd' : ''}`).join(',');
    if (sig !== root.dataset.sig) { root.dataset.sig = sig; void loadExtras(true); }
  });

  delegate(root, 'click', '[data-close-info]', () => { state.infoOpen = false; localStorage.setItem('infoOpen', 'false'); emit('info'); });
  delegate(root, 'click', '[data-zoom]', (e, el) => openLightbox(el.dataset.zoom, el.alt));
  delegate(root, 'click', '[data-pinned-id]', (e, el) => window.dispatchEvent(new CustomEvent('rinchat:jump', { detail: Number(el.dataset.pinnedId) })));
  delegate(root, 'click', '[data-quick]', (e, el) => quick(el.dataset.quick));
  delegate(root, 'click', '[data-member-menu]', (e, el) => memberMenu(el, Number(el.dataset.memberMenu)));
  delegate(root, 'click', '[data-message-user]', async (e, el) => {
    try { location.hash = `#/c/${await actions.openPrivate(Number(el.dataset.messageUser))}`; } catch (err) { toastError(err); }
  });

  async function loadExtras(force = false) {
    const id = state.activeId;
    if (!id) return;
    if (!force && media.id === id) return;
    media = { id, items: media.id === id ? media.items : [] };
    pinned = { id, items: pinned.id === id ? pinned.items : [] };
    try {
      const [m, p] = await Promise.all([api(`/api/conversations/${id}/media?limit=60`), api(`/api/conversations/${id}/pinned`)]);
      if (state.activeId !== id) return;
      media.items = m;
      pinned.items = p;
      render();
    } catch { /* optional panel data */ }
  }

  function render() {
    const c = state.conversations.get(state.activeId);
    const visible = state.view === 'chats' && !!c && state.infoOpen;
    root.hidden = !visible;
    if (!visible) return;
    if (media.id !== c.id) { void loadExtras(); }
    const detail = state.details.get(c.id);
    const isGroup = c.type === 'GROUP';
    const admin = isGroup && ['OWNER', 'ADMIN'].includes(c.myRole);
    const images = media.items.filter(m => m.attachment?.image);
    const files = media.items.filter(m => m.attachment && !m.attachment.image);

    let hero;
    if (isGroup) {
      hero = `${conversationAvatar(c, 'xxl')}<h4>${escapeHtml(c.name)}</h4><p>Nhóm · ${c.memberCount} thành viên</p>
        ${detail?.description ? `<p class="bio">${escapeHtml(detail.description)}</p>` : ''}`;
    } else {
      const u = c.otherUser;
      const p = presenceOf(u);
      hero = `${avatar(u, 'xxl', { presence: true })}<h4>${escapeHtml(u.displayName)}</h4><p>@${escapeHtml(u.username)} · ${p.online ? 'Đang hoạt động' : p.lastSeenAt ? `Hoạt động ${relative(p.lastSeenAt)}` : 'Ngoại tuyến'}</p>
        ${u.bio ? `<p class="bio">${escapeHtml(u.bio)}</p>` : ''}`;
    }

    const quickBtn = (key, ico, label, on = false) => `<button class="quick-btn ${on ? 'is-on' : ''}" data-quick="${key}"><span class="ico">${icon(ico)}</span>${label}</button>`;

    const members = isGroup && detail ? `<div class="info-section">
        <div class="info-section-head"><h5>${icon('users', 'icon-sm')} Thành viên · ${detail.members.length}</h5>
          ${admin ? `<button class="btn btn-soft btn-sm" data-quick="add">${icon('userPlus', 'icon-sm')} Thêm</button>` : ''}</div>
        ${detail.members.map(m => {
          const p = presenceOf(m.user);
          const badge = m.role === 'OWNER' ? `<span class="tag tag-warning">${icon('crown', 'icon-sm')} Trưởng nhóm</span>` : m.role === 'ADMIN' ? `<span class="tag tag-brand">${icon('shield', 'icon-sm')} QTV</span>` : '';
          return `<div class="member-row">${avatar(m.user, 'md', { presence: true })}
            <div class="member-meta"><div class="member-name"><span class="ellipsis">${escapeHtml(m.user.displayName)}${isMe(m.user.id) ? ' (bạn)' : ''}</span>${badge}</div>
            <div class="member-sub">${p.online ? 'Đang hoạt động' : `@${escapeHtml(m.user.username)}`}</div></div>
            ${isMe(m.user.id) ? '' : `<button class="icon-btn icon-btn-sm" data-member-menu="${m.user.id}" aria-label="Tùy chọn thành viên">${icon('more')}</button>`}</div>`;
        }).join('')}</div>` : '';

    root.innerHTML = `
      <div class="info-head"><h3>${isGroup ? 'Thông tin nhóm' : 'Thông tin'}</h3><button class="icon-btn" data-close-info aria-label="Đóng">${icon('x')}</button></div>
      <div class="info-body scroll">
        <div class="info-hero">${hero}</div>
        <div class="info-quick">
          ${quickBtn('mute', c.muted ? 'bellOff' : 'bell', c.muted ? 'Bật TB' : 'Tắt TB', c.muted)}
          ${quickBtn('pin', 'pin', c.pinned ? 'Bỏ ghim' : 'Ghim', c.pinned)}
          ${admin ? quickBtn('edit', 'pencil', 'Sửa nhóm') : ''}
          ${!isGroup ? quickBtn('profile', 'user', 'Hồ sơ') : ''}
        </div>
        ${members}
        <div class="info-section">
          <div class="info-section-head"><h5>${icon('pin', 'icon-sm')} Tin nhắn đã ghim · ${pinned.items.length}</h5></div>
          ${pinned.items.length ? pinned.items.slice(0, 5).map(m => `<div class="pinned-row" data-pinned-id="${m.id}"><div class="who">${escapeHtml(m.senderName)} · ${escapeHtml(shortStamp(m.createdAt))}</div><div class="ellipsis">${escapeHtml(m.content || m.attachment?.name || '')}</div></div>`).join('') : '<p class="muted" style="padding:0 8px;font-size:13px">Chưa có tin nhắn nào được ghim.</p>'}
        </div>
        <div class="info-section">
          <div class="info-section-head"><h5>${icon('image', 'icon-sm')} Ảnh · ${images.length}</h5></div>
          ${images.length ? `<div class="media-grid">${images.slice(0, 9).map(m => `<img src="${escapeHtml(fileUrl(m.attachment.url))}" alt="${escapeHtml(m.attachment.name)}" data-zoom="${escapeHtml(fileUrl(m.attachment.url))}" loading="lazy">`).join('')}</div>` : '<p class="muted" style="padding:0 8px;font-size:13px">Ảnh được chia sẻ sẽ xuất hiện ở đây.</p>'}
        </div>
        <div class="info-section">
          <div class="info-section-head"><h5>${icon('file', 'icon-sm')} Tệp · ${files.length}</h5></div>
          ${files.length ? files.slice(0, 8).map(m => `<a class="file-row" href="${escapeHtml(fileUrl(m.attachment.url))}" target="_blank" rel="noopener" download><span class="file-ico" style="width:34px;height:34px;border-radius:9px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand-text)">${icon('file', 'icon-sm')}</span><span class="ellipsis" style="flex:1"><div class="ellipsis" style="font-weight:600">${escapeHtml(m.attachment.name)}</div><div class="muted" style="font-size:12px">${escapeHtml(bytes(m.attachment.size))} · ${escapeHtml(shortStamp(m.createdAt))}</div></span></a>`).join('') : '<p class="muted" style="padding:0 8px;font-size:13px">Chưa có tệp nào.</p>'}
        </div>
        ${isGroup ? `<div class="info-section"><button class="danger-link" data-quick="leave">${icon('logout')} Rời nhóm</button></div>` : ''}
      </div>`;
  }

  async function quick(key) {
    const c = state.conversations.get(state.activeId);
    if (!c) return;
    try {
      if (key === 'mute') await actions.updateSettings(c.id, { muted: !c.muted });
      else if (key === 'pin') await actions.updateSettings(c.id, { pinned: !c.pinned });
      else if (key === 'add') openAddMembersDialog(c.id);
      else if (key === 'edit') editGroup(c);
      else if (key === 'profile') location.hash = '#/friends';
      else if (key === 'leave') {
        const owner = c.myRole === 'OWNER';
        if (await confirmDialog({ title: `Rời nhóm “${c.name}”?`, message: owner ? 'Bạn là trưởng nhóm — quyền trưởng nhóm sẽ được chuyển cho quản trị viên hoặc thành viên lâu nhất.' : 'Bạn sẽ không nhận được tin nhắn mới từ nhóm này nữa.', confirmLabel: 'Rời nhóm', danger: true })) {
          await actions.removeMember(c.id, state.me.id);
          toast('Bạn đã rời nhóm', { type: 'success' });
        }
      }
    } catch (e) { toastError(e); }
  }

  function editGroup(c) {
    const detail = state.details.get(c.id);
    const { el, close } = openModal({
      title: 'Chỉnh sửa nhóm',
      body: `<div class="profile-hero"><div class="avatar-edit">${conversationAvatar(c, 'xl')}<button type="button" data-pick aria-label="Đổi ảnh nhóm">${icon('camera', 'icon-sm')}</button><input type="file" accept="image/*" hidden data-file></div>
          <div class="muted" style="font-size:13px">Ảnh vuông, tối đa 10 MB.</div></div>
        <label class="field"><span class="field-label">Tên nhóm</span><input class="input" data-name maxlength="100" value="${escapeHtml(c.name)}"></label>
        <label class="field"><span class="field-label">Mô tả</span><textarea class="textarea" data-desc maxlength="500" placeholder="Nhóm này dùng để…">${escapeHtml(detail?.description || '')}</textarea></label>
        <p class="form-error" data-error></p>`,
      footer: '<button class="btn btn-secondary" data-close>Hủy</button><button class="btn btn-primary" data-save>Lưu thay đổi</button>',
    });
    let avatarUrl;
    el.querySelector('[data-pick]').addEventListener('click', () => el.querySelector('[data-file]').click());
    el.querySelector('[data-file]').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const uploaded = await upload(file);
        avatarUrl = uploaded.url;
        el.querySelector('.avatar-edit .avatar').outerHTML = `<span class="avatar xl" style="border-radius:30%"><img src="${escapeHtml(fileUrl(avatarUrl))}" style="border-radius:30%" alt=""></span>`;
      } catch (err) { el.querySelector('[data-error]').textContent = err.message; }
    });
    el.querySelector('[data-save]').addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      try {
        await actions.updateGroup(c.id, { name: el.querySelector('[data-name]').value, description: el.querySelector('[data-desc]').value, ...(avatarUrl ? { avatarUrl } : {}) });
        close();
        toast('Đã cập nhật nhóm', { type: 'success' });
      } catch (err) { el.querySelector('[data-error]').textContent = err.message; e.currentTarget.disabled = false; }
    });
  }

  function memberMenu(anchor, userId) {
    const c = state.conversations.get(state.activeId);
    const member = state.details.get(c.id)?.members.find(m => m.user.id === userId);
    if (!member) return;
    const me = c.myRole;
    const items = [{ label: 'Nhắn tin riêng', icon: 'chat', onSelect: async () => { try { location.hash = `#/c/${await actions.openPrivate(userId)}`; } catch (e) { toastError(e); } } }];
    if (me === 'OWNER') {
      items.push({ sep: true });
      if (member.role === 'MEMBER') items.push({ label: 'Đặt làm quản trị viên', icon: 'shield', onSelect: () => actions.changeRole(c.id, userId, 'ADMIN').catch(toastError) });
      if (member.role === 'ADMIN') items.push({ label: 'Gỡ quyền quản trị', icon: 'shield', onSelect: () => actions.changeRole(c.id, userId, 'MEMBER').catch(toastError) });
      items.push({
        label: 'Chuyển quyền trưởng nhóm', icon: 'crown', onSelect: async () => {
          if (await confirmDialog({ title: 'Chuyển quyền trưởng nhóm?', message: `${member.user.displayName} sẽ trở thành trưởng nhóm, bạn trở thành quản trị viên.`, confirmLabel: 'Chuyển quyền' }))
            actions.changeRole(c.id, userId, 'OWNER').catch(toastError);
        },
      });
    }
    const canKick = (me === 'OWNER' && member.role !== 'OWNER') || (me === 'ADMIN' && member.role === 'MEMBER');
    if (canKick) items.push({ sep: true }, {
      label: 'Xóa khỏi nhóm', icon: 'userX', danger: true, onSelect: async () => {
        if (await confirmDialog({ title: `Xóa ${member.user.displayName}?`, message: `${member.user.displayName} sẽ bị xóa khỏi nhóm với vai trò ${roleLabel(member.role)}.`, confirmLabel: 'Xóa', danger: true }))
          actions.removeMember(c.id, userId).catch(toastError);
      },
    });
    openMenu(anchor, items);
  }

}
