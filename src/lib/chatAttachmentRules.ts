import type { UserProfile } from '../types/app.js';

export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export function canUserUploadChatAttachment(user: UserProfile | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'superadmin' || user.role === 'dispatch' || user.role === 'installer';
}
