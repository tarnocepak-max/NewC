export interface MessageReadRow {
  woId: string;
  userId: string;
  lastReadAt: string;
}

export interface ReadStatusProfile {
  fullName: string | null;
  role: string;
}

export interface MessageReadCandidate {
  id?: string;
  senderId: string | null;
  createdAt: string | null;
}

export const READ_RECEIPT_ALLOWED_ROLES = new Set(['superadmin', 'dispatch', 'installer']);

export function isReadReceiptEligibleRole(role: string | null | undefined): boolean {
  return READ_RECEIPT_ALLOWED_ROLES.has((role ?? '').trim().toLowerCase());
}

export function parseTimestampMs(value: string | null | undefined): number | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();

  // Column errors must NEVER be treated as a missing table.
  if (code === '42703' || code === 'PGRST204') return false;
  if (
    msg.includes('column') &&
    (msg.includes('does not exist') || msg.includes('could not find'))
  ) {
    return false;
  }

  if (code === '42P01' || code === 'PGRST205') return true;
  return (
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

export function getNewerTimestamp(
  current: string | null | undefined,
  candidate: string | null | undefined,
): string | null {
  const currentMs = parseTimestampMs(current);
  const candidateMs = parseTimestampMs(candidate);

  if (currentMs === null && candidateMs === null) return null;
  if (currentMs === null) return candidate?.trim() ?? null;
  if (candidateMs === null) return current?.trim() ?? null;
  return candidateMs > currentMs ? (candidate?.trim() ?? null) : (current?.trim() ?? null);
}

export function shouldAdvanceLastReadAt(
  currentLastReadAt: string | null | undefined,
  nextLastReadAt: string | null | undefined,
): boolean {
  const nextMs = parseTimestampMs(nextLastReadAt);
  if (nextMs === null) return false;
  const currentMs = parseTimestampMs(currentLastReadAt);
  if (currentMs === null) return true;
  return nextMs > currentMs;
}

export function getLatestMessageCreatedAt(messages: MessageReadCandidate[]): string | null {
  let bestStr: string | null = null;
  let bestMs = -Infinity;

  for (const msg of messages) {
    if (msg.id && msg.id.startsWith('tmp_')) continue;
    const ms = parseTimestampMs(msg.createdAt);
    if (ms === null || !msg.createdAt) continue;
    if (ms > bestMs) {
      bestMs = ms;
      bestStr = msg.createdAt.trim();
    }
  }

  return bestStr;
}

export function computeMessageReadByIds(
  message: { senderId: string | null; createdAt: string | null },
  woReads: MessageReadRow[],
  profilesMap: Map<string, ReadStatusProfile>,
): string[] {
  const msgMs = parseTimestampMs(message.createdAt);
  if (msgMs === null || woReads.length === 0) return [];

  const readerIds = new Set<string>();
  for (const read of woReads) {
    if (!read.userId) continue;
    if (message.senderId && read.userId === message.senderId) continue;

    const readMs = parseTimestampMs(read.lastReadAt);
    if (readMs === null || readMs < msgMs) continue;

    const profile = profilesMap.get(read.userId);
    if (!isReadReceiptEligibleRole(profile?.role)) continue;

    readerIds.add(read.userId);
  }

  return Array.from(readerIds);
}

export function isOwnMessageRead(
  message: { senderId: string | null; createdAt: string | null },
  currentUserId: string | null,
  woReads: MessageReadRow[],
  profilesMap: Map<string, ReadStatusProfile>,
): boolean {
  if (!currentUserId || !message.senderId || message.senderId !== currentUserId) {
    return false;
  }
  return computeMessageReadByIds(message, woReads, profilesMap).length > 0;
}

export function countUnreadMessagesForWo(
  messages: Array<{ senderId: string | null; createdAt: string | null }>,
  currentUserId: string | null,
  myLastReadAt: string | null | undefined,
): number {
  if (!currentUserId) return 0;

  const hasReadRow = Boolean(myLastReadAt && myLastReadAt.trim() !== '');
  const lastReadMs = hasReadRow ? parseTimestampMs(myLastReadAt) : null;

  let unread = 0;
  for (const msg of messages) {
    if (msg.senderId === currentUserId) continue;

    if (!hasReadRow || lastReadMs === null) {
      unread += 1;
      continue;
    }

    const msgMs = parseTimestampMs(msg.createdAt);
    if (msgMs !== null && msgMs > lastReadMs) {
      unread += 1;
    }
  }

  return unread;
}
