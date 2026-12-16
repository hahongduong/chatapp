import { state, presenceOf } from '../core/store.js';
import * as actions from '../core/actions.js';
import { icon } from '../core/icons.js';
import { escapeHtml, fold } from '../core/format.js';
import { avatar } from '../ui/avatar.js';
import { openModal } from '../ui/modal.js';
import { toast, toastError } from '../ui/toast.js';

function friendRow(f, { checkbox = false, checked = false, disabled = false } = {}) {
  const p = presenceOf(f);
  return `<label class="pick-row" data-user="${f.id}" ${disabled ? 'style="opacity:.5"' : ''}>
      ${avatar(f, 'md', { presence: true })}
      <div style="flex:1;min-width:0"><div class="ellipsis" style="font-weight:600">${escapeHtml(f.displayName)}</div>
      <div class="muted ellipsis" style="font-size:12.5px">${disabled ? 'Đã trong nhóm' : p.online ? 'Đang hoạt động' : '@' + escapeHtml(f.username)}</div></div>
      ${checkbox ? `<input type="checkbox" value="${f.id}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>` : icon('chevronRight', 'icon-sm')}
    </label>`;
}

function emptyFriends() {
  return `<div class="empty" style="padding:24px"><div class="empty-icon">${icon('users', 'icon-lg')}</div><div class="empty-title">Bạn chưa có bạn bè</div><div class="empty-text">Kết bạn trước để bắt đầu trò chuyện.</div><a class="btn btn-primary btn-sm" href="#/discover" data-close>Tìm bạn bè</a></div>`;
}

export function openNewChatDialog() {
  const { el, close } = openModal({
    title: 'Tin nhắn mới',
    subtitle: 'Chọn một người bạn để bắt đầu trò chuyện',
    body: `<label class="input-icon">${icon('search', 'icon-sm')}<input class="input" data-q placeholder="Tìm bạn bè…"></label><div class="pick-list scroll" data-list></div>`,
  });
  const list = el.querySelector('[data-list]');
  const render = q => {
    const friends = state.friends.filter(f => !q || fold(f.displayName).includes(fold(q)) || fold(f.username).includes(fold(q)));
    list.innerHTML = state.friends.length ? (friends.map(f => friendRow(f)).join('') || '<p class="muted" style="padding:16px">Không tìm thấy.</p>') : emptyFriends();
    list.querySelector('[data-close]')?.addEventListener('click', close);
  };
  el.querySelector('[data-q]').addEventListener('input', e => render(e.target.value));
  list.addEventListener('click', async e => {
    const row = e.target.closest('[data-user]');
    if (!row) return;
    e.preventDefault();
    try { const id = await actions.openPrivate(Number(row.dataset.user)); close(); location.hash = `#/c/${id}`; }
    catch (err) { toastError(err); }
  });
  render('');
}

/** Shared multi-select friend picker used by "create group" and "add members". */
function picker({ title, subtitle, withName, exclude = new Set(), submitLabel, onSubmit }) {
  const selected = new Set();
  const { el, close } = openModal({
    title, subtitle, size: 'modal-lg',
    body: `${withName ? `<label class="field"><span class="field-label">Tên nhóm</span><input class="input" data-name maxlength="100" placeholder="VD: Nhóm đồ án, Gia đình…"></label>` : ''}
      <label class="input-icon">${icon('search', 'icon-sm')}<input class="input" data-q placeholder="Tìm bạn bè…"></label>
      <div class="chips" data-chips></div>
      <div class="pick-list scroll" data-list></div>
      <p class="form-error" data-error></p>`,
    footer: `<button class="btn btn-secondary" data-close>Hủy</button><button class="btn btn-primary" data-submit disabled>${escapeHtml(submitLabel)}</button>`,
  });
  const list = el.querySelector('[data-list]');
  const chips = el.querySelector('[data-chips]');
  const submit = el.querySelector('[data-submit]');
  const nameInput = el.querySelector('[data-name]');
  let query = '';

  const sync = () => {
    chips.innerHTML = [...selected].map(id => {
      const f = state.friends.find(x => x.id === id);
      return f ? `<span class="chip">${avatar(f, 'xs')}${escapeHtml(f.displayName)}<button type="button" data-unpick="${id}" aria-label="Bỏ chọn">${icon('x', 'icon-sm')}</button></span>` : '';
    }).join('');
    submit.disabled = !selected.size || (withName && !nameInput.value.trim());
    submit.textContent = selected.size ? `${submitLabel} (${selected.size})` : submitLabel;
  };
  const render = () => {
    const friends = state.friends.filter(f => !query || fold(f.displayName).includes(fold(query)) || fold(f.username).includes(fold(query)));
    list.innerHTML = state.friends.length ? friends.map(f => friendRow(f, { checkbox: true, checked: selected.has(f.id), disabled: exclude.has(f.id) })).join('') : emptyFriends();
  };

  el.querySelector('[data-q]').addEventListener('input', e => { query = e.target.value; render(); });
  nameInput?.addEventListener('input', sync);
  list.addEventListener('change', e => {
    const id = Number(e.target.value);
    if (e.target.checked) selected.add(id); else selected.delete(id);
    sync();
  });
  chips.addEventListener('click', e => {
    const b = e.target.closest('[data-unpick]');
    if (!b) return;
    selected.delete(Number(b.dataset.unpick));
    render();
    sync();
  });
  submit.addEventListener('click', async () => {
    submit.disabled = true;
    try { await onSubmit([...selected], nameInput?.value.trim()); close(); }
    catch (err) { el.querySelector('[data-error]').textContent = err.message; submit.disabled = false; }
  });
  render();
  sync();
}

export function openGroupDialog(preselect = []) {
  picker({
    title: 'Tạo nhóm mới', subtitle: 'Đặt tên và chọn bạn bè tham gia', withName: true, submitLabel: 'Tạo nhóm',
    onSubmit: async (ids, name) => {
      const id = await actions.createGroup(name, ids);
      location.hash = `#/c/${id}`;
      toast(`Đã tạo nhóm “${name}”`, { type: 'success' });
    },
  });
  void preselect;
}

export function openAddMembersDialog(conversationId) {
  const detail = state.details.get(conversationId);
  const exclude = new Set(detail?.members.map(m => m.user.id) || []);
  picker({
    title: 'Thêm thành viên', subtitle: 'Chỉ có thể thêm bạn bè của bạn', exclude, submitLabel: 'Thêm',
    onSubmit: async ids => { await actions.addMembers(conversationId, ids); toast('Đã thêm thành viên', { type: 'success' }); },
  });
}
