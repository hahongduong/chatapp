import { fileUrl } from '../core/api.js';
import { colorFor, escapeHtml, initials } from '../core/format.js';
import { presenceOf } from '../core/store.js';

export function avatar(user, size = 'md', { presence = false, cls = '' } = {}) {
  const name = user?.displayName || user?.username || '?';
  const url = fileUrl(user?.avatarUrl);
  const online = presence && presenceOf(user).online;
  const inner = url
    ? `<img src="${escapeHtml(url)}" alt="" loading="lazy" onerror="this.remove()">`
    : '';
  return `<span class="avatar ${size} ${cls}" style="--avatar-bg:${colorFor(user?.id ?? name)}" title="${escapeHtml(name)}">${url ? '' : escapeHtml(initials(name))}${inner}${online ? '<i class="presence"></i>' : ''}</span>`;
}

export function groupAvatar(conversation, size = 'md') {
  const name = conversation?.name || 'Nhóm';
  const url = fileUrl(conversation?.avatarUrl);
  return `<span class="avatar ${size}" style="--avatar-bg:${colorFor('g' + conversation?.id)};border-radius:30%">${url ? `<img src="${escapeHtml(url)}" alt="" style="border-radius:30%" onerror="this.remove()">` : escapeHtml(initials(name))}</span>`;
}

export function conversationAvatar(conversation, size = 'md') {
  if (!conversation) return avatar(null, size);
  return conversation.type === 'GROUP' ? groupAvatar(conversation, size) : avatar(conversation.otherUser, size, { presence: true });
}
