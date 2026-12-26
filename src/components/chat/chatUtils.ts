import {
  addDaysIsoWIB,
  extractIsoDateWIB,
  formatClockWIB,
  formatDateWIB,
  getTodayIsoWIB,
} from '../../lib/date';
import type { ChatMessageItem } from '../../types/app';

export const GROUP_WINDOW_MS = 3 * 60 * 1000;
export const TIME_DIVIDER_GAP_MS = 30 * 60 * 1000;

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

export function formatChatDayLabelWIB(iso: string | null | undefined): string {
  if (!iso) return '';
  const targetIso = extractIsoDateWIB(iso);
  if (!targetIso) return '';
  const todayIso = getTodayIsoWIB();
  if (targetIso === todayIso) return 'Hari ini';
  if (targetIso === addDaysIsoWIB(todayIso, -1)) return 'Kemarin';
  return formatDateWIB(targetIso);
}

export function getMessageDividerLabel(
  prev: ChatMessageItem | undefined,
  curr: ChatMessageItem,
): string | null {
  if (!curr.createdAt) return null;
  const currDate = new Date(curr.createdAt);
  if (Number.isNaN(currDate.getTime())) return null;

  const currDay = extractIsoDateWIB(curr.createdAt);
  const prevDay = prev?.createdAt ? extractIsoDateWIB(prev.createdAt) : '';

  if (!prev || (currDay && prevDay && currDay !== prevDay)) {
    const dayLabel = formatChatDayLabelWIB(curr.createdAt);
    const clock = formatClockWIB(currDate);
    return dayLabel ? `${dayLabel} · ${clock}` : clock;
  }

  const prevMs = prev.createdAt ? new Date(prev.createdAt).getTime() : NaN;
  const currMs = currDate.getTime();
  if (!Number.isNaN(prevMs) && Math.abs(currMs - prevMs) >= TIME_DIVIDER_GAP_MS) {
    return formatClockWIB(currDate);
  }

  return null;
}

export function isSameSenderGroup(
  prev: ChatMessageItem | undefined,
  curr: ChatMessageItem,
): boolean {
  if (!prev) return false;
  if (prev.deliveryState === 'failed' || curr.deliveryState === 'failed') return false;

  const prevDay = prev.createdAt ? extractIsoDateWIB(prev.createdAt) : '';
  const currDay = curr.createdAt ? extractIsoDateWIB(curr.createdAt) : '';
  if (prevDay && currDay && prevDay !== currDay) return false;

  const prevSender = prev.senderId || prev.senderName;
  const currSender = curr.senderId || curr.senderName;
  if (!prevSender || prevSender !== currSender) return false;

  const prevMs = prev.createdAt ? new Date(prev.createdAt).getTime() : NaN;
  const currMs = curr.createdAt ? new Date(curr.createdAt).getTime() : NaN;
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) return false;

  return Math.abs(currMs - prevMs) <= GROUP_WINDOW_MS;
}
