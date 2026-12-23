export const TYPING_BROADCAST_EVENT = 'typing';
export const TYPING_THROTTLE_MS = 2000;
export const TYPING_EXPIRE_MS = 4000;

export interface TypingBroadcastPayload {
  userId: string;
  fullName: string;
  role: string;
  isTyping: boolean;
}

export interface ActiveTyperEntry {
  userId: string;
  fullName: string;
  role: string;
  expiresAtMs: number;
}

const EMIT_ALLOWED_ROLES = new Set(['superadmin', 'dispatch', 'installer']);

/**
 * Leader berada dalam mode pantau baca-saja dan tidak pernah mengirim sinyal mengetik.
 */
export function canRoleBroadcastTyping(role: string | null | undefined): boolean {
  return EMIT_ALLOWED_ROLES.has((role ?? '').trim().toLowerCase());
}

export function normalizeIncomingTypingPayload(
  raw: unknown,
  currentUserId: string | null,
): TypingBroadcastPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userId = typeof obj.userId === 'string' ? obj.userId.trim() : '';
  const role = typeof obj.role === 'string' ? obj.role.trim().toLowerCase() : '';
  const isTyping = typeof obj.isTyping === 'boolean' ? obj.isTyping : null;

  if (!userId || isTyping === null) return null;
  if (currentUserId && userId === currentUserId) return null;
  if (!canRoleBroadcastTyping(role)) return null;

  const rawName = typeof obj.fullName === 'string' ? obj.fullName.trim() : '';
  const safeName = rawName.slice(0, 60) || (role === 'installer' ? 'Teknisi' : 'Tim Dispatch');

  return {
    userId,
    fullName: safeName,
    role,
    isTyping,
  };
}

export function applyTypingEvent(
  current: Record<string, ActiveTyperEntry>,
  payload: TypingBroadcastPayload,
  nowMs = Date.now(),
): Record<string, ActiveTyperEntry> {
  if (!payload.isTyping) {
    if (!(payload.userId in current)) return current;
    const next = { ...current };
    delete next[payload.userId];
    return next;
  }

  return {
    ...current,
    [payload.userId]: {
      userId: payload.userId,
      fullName: payload.fullName,
      role: payload.role,
      expiresAtMs: nowMs + TYPING_EXPIRE_MS,
    },
  };
}

export function pruneExpiredTypers(
  current: Record<string, ActiveTyperEntry>,
  nowMs = Date.now(),
): Record<string, ActiveTyperEntry> {
  let removed = false;
  const next: Record<string, ActiveTyperEntry> = {};

  for (const [uid, entry] of Object.entries(current)) {
    if (entry.expiresAtMs > nowMs) {
      next[uid] = entry;
    } else {
      removed = true;
    }
  }

  return removed ? next : current;
}

export function formatTypingIndicatorText(typers: ActiveTyperEntry[]): string {
  if (typers.length === 0) return '';
  if (typers.length === 1) {
    return `${typers[0].fullName} sedang mengetik...`;
  }
  if (typers.length === 2) {
    return `${typers[0].fullName} dan ${typers[1].fullName} sedang mengetik...`;
  }
  return `${typers.length} orang sedang mengetik...`;
}
