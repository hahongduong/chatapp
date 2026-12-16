// Server messages are English; the UI is Vietnamese.
const errors = {
  'Unauthorized': 'Vui lòng đăng nhập để tiếp tục.',
  'Authentication is required.': 'Vui lòng đăng nhập để tiếp tục.',
  'Forbidden': 'Bạn không có quyền thực hiện thao tác này.',
  'You are not allowed to access this resource.': 'Bạn không có quyền truy cập nội dung này.',
  'User not found.': 'Không tìm thấy người dùng.',
  'Conversation not found.': 'Không tìm thấy cuộc trò chuyện.',
  'Message not found.': 'Không tìm thấy tin nhắn.',
  'Member not found.': 'Không tìm thấy thành viên.',
  'File not found.': 'Không tìm thấy tệp.',
  'You do not have access to this conversation.': 'Bạn không có quyền truy cập cuộc trò chuyện này.',
  'You can only start conversations with friends.': 'Bạn chỉ có thể trò chuyện với bạn bè.',
  'You can only message friends.': 'Hai bạn không còn là bạn bè nên không thể nhắn tin.',
  'You cannot start a conversation with yourself.': 'Bạn không thể trò chuyện với chính mình.',
  'Message cannot be empty.': 'Tin nhắn không được để trống.',
  'Invalid username/email or password.': 'Email/tên tài khoản hoặc mật khẩu không đúng.',
  'Please check your input.': 'Vui lòng kiểm tra lại thông tin đã nhập.',
  'That username is already in use.': 'Tên tài khoản đã được sử dụng.',
  'That email is already registered.': 'Email này đã được đăng ký.',
  'The request conflicts with existing data.': 'Thông tin này đã tồn tại.',
  'You cannot send a friend request to yourself.': 'Bạn không thể tự gửi lời mời kết bạn cho mình.',
  'You are already friends.': 'Hai bạn đã là bạn bè.',
  'A friend request is already pending.': 'Lời mời kết bạn đang chờ phản hồi.',
  'This user has already sent you a request. Accept it from your received requests.': 'Người này đã gửi lời mời cho bạn. Hãy chấp nhận trong mục Lời mời.',
  'This friend request is no longer pending.': 'Lời mời kết bạn này không còn hiệu lực.',
  'Friendship not found.': 'Không tìm thấy kết nối bạn bè.',
  'Authenticated user not found.': 'Không tìm thấy tài khoản đang đăng nhập.',
  'Too many failed sign-in attempts. Try again later.': 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.',
  'You are sending messages too quickly.': 'Bạn đang gửi tin nhắn quá nhanh. Hãy chậm lại một chút.',
  'Too many uploads. Please wait a moment.': 'Bạn tải lên quá nhiều tệp. Vui lòng đợi một lát.',
  'You have sent too many friend requests. Try again later.': 'Bạn đã gửi quá nhiều lời mời. Vui lòng thử lại sau.',
  'Too many accounts created from this network. Try again later.': 'Mạng này đã tạo quá nhiều tài khoản. Vui lòng thử lại sau.',
  'Group name is required.': 'Vui lòng đặt tên nhóm.',
  'Add at least one friend to the group.': 'Hãy chọn ít nhất một người bạn.',
  'You can only add friends to a group.': 'Bạn chỉ có thể thêm bạn bè vào nhóm.',
  'Everyone selected is already in the group.': 'Những người đã chọn đều đã ở trong nhóm.',
  'Only group admins can do that.': 'Chỉ quản trị viên nhóm mới làm được việc này.',
  'Only group admins can remove members.': 'Chỉ quản trị viên mới có thể xóa thành viên.',
  'The group owner cannot be removed.': 'Không thể xóa trưởng nhóm.',
  'Only the owner can remove an admin.': 'Chỉ trưởng nhóm mới có thể xóa quản trị viên.',
  'Only the group owner can change roles.': 'Chỉ trưởng nhóm mới có thể đổi vai trò.',
  'You cannot leave a private conversation.': 'Không thể rời cuộc trò chuyện riêng.',
  'You can only edit your own messages.': 'Bạn chỉ có thể sửa tin nhắn của mình.',
  'You can only delete your own messages.': 'Bạn chỉ có thể thu hồi tin nhắn của mình.',
  'This message can no longer be edited.': 'Tin nhắn này không thể chỉnh sửa.',
  'Unsupported reaction.': 'Biểu cảm không được hỗ trợ.',
  'Attachment not found.': 'Không tìm thấy tệp đính kèm.',
  'Files must be 10 MB or smaller.': 'Tệp phải nhỏ hơn 10 MB.',
  'The file is too large.': 'Tệp quá lớn (tối đa 10 MB).',
  'Choose a file to upload.': 'Hãy chọn một tệp để tải lên.',
  'Your current password is incorrect.': 'Mật khẩu hiện tại không đúng.',
  'Choose a password you have not used here before.': 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  'Message could not be delivered.': 'Không gửi được tin nhắn.',
  'The message you replied to is not in this conversation.': 'Tin nhắn được trả lời không thuộc cuộc trò chuyện này.',
};

export const localizeError = message => errors[message] || message;

const roleNames = { OWNER: 'trưởng nhóm', ADMIN: 'quản trị viên', MEMBER: 'thành viên' };
export const roleLabel = role => roleNames[role] || 'thành viên';

/** Renders a SYSTEM message (JSON descriptor) as a localized sentence with HTML. */
export function systemText(message, meId, esc) {
  let data;
  try { data = JSON.parse(message.content); } catch { return esc(message.content); }
  const actor = data.actorId === meId ? 'Bạn' : `<strong>${esc(data.actorName)}</strong>`;
  const target = data.targetName ? `<strong>${esc(data.targetName)}</strong>` : '';
  switch (data.event) {
    case 'GROUP_CREATED': return `${actor} đã tạo nhóm <strong>${esc(data.name)}</strong>`;
    case 'MEMBERS_ADDED': return `${actor} đã thêm ${(data.targets || []).map(n => `<strong>${esc(n)}</strong>`).join(', ')} vào nhóm`;
    case 'MEMBER_LEFT': return `${actor} đã rời nhóm`;
    case 'MEMBER_REMOVED': return `${actor} đã mời ${target} ra khỏi nhóm`;
    case 'ROLE_CHANGED': return `${actor} đã đặt ${target} làm ${roleLabel(data.role)}`;
    case 'GROUP_UPDATED':
      if (data.name) return `${actor} đã đổi tên nhóm thành <strong>${esc(data.name)}</strong>`;
      if (data.avatar) return `${actor} đã đổi ảnh nhóm`;
      return `${actor} đã cập nhật thông tin nhóm`;
    case 'MESSAGE_PINNED': return `${actor} đã ghim tin nhắn “${esc(data.preview || 'tệp đính kèm')}”`;
    case 'MESSAGE_UNPINNED': return `${actor} đã bỏ ghim một tin nhắn`;
    default: return esc(data.event || '');
  }
}
