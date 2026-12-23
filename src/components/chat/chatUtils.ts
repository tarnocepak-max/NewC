import { formatClockWIB } from '../../lib/date';
import type { ChatMessageItem } from '../../types/app';

export const GROUP_WINDOW_MS = 3 * 60 * 1000;

export const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Superadmin',
  dispatch: 'Dispatch',
  leader: 'Leader',
  installer: 'Teknisi',
};

export function getInitials(label: string): string {
  const cleaned = (label || '').trim();
  if (!cleaned || cleaned === '—') return 'WO';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function formatRoleLabel(role: string): string {
  const key = (role || '').trim().toLowerCase();
  return ROLE_LABELS[key] || role || '';
}

export function formatMessageTimeWIB(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return formatClockWIB(date);
}

export function isSameSenderGroup(
  prev: ChatMessageItem | undefined,
  curr: ChatMessageItem,
): boolean {
  if (!prev) return false;
  if (prev.deliveryState === 'failed' || curr.deliveryState === 'failed') return false;

  const prevSender = prev.senderId || prev.senderName;
  const currSender = curr.senderId || curr.senderName;
  if (!prevSender || prevSender !== currSender) return false;

  const prevMs = prev.createdAt ? new Date(prev.createdAt).getTime() : NaN;
  const currMs = curr.createdAt ? new Date(curr.createdAt).getTime() : NaN;
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) return false;

  return Math.abs(currMs - prevMs) <= GROUP_WINDOW_MS;
}
