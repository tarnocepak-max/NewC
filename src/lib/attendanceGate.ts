const EXEMPT_ACK_PREFIX = 'mj_att_exempt_ack_';

export function buildAttendanceExemptAckKey(userId: string, workDateIso: string): string {
  return `${EXEMPT_ACK_PREFIX}${userId}_${workDateIso}`;
}

export function hasAttendanceExemptAck(userId: string, workDateIso: string): boolean {
  if (!userId || !workDateIso) return false;
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    return window.sessionStorage.getItem(buildAttendanceExemptAckKey(userId, workDateIso)) === '1';
  } catch {
    return false;
  }
}

export function saveAttendanceExemptAck(userId: string, workDateIso: string): void {
  if (!userId || !workDateIso) return;
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(buildAttendanceExemptAckKey(userId, workDateIso), '1');
  } catch {
    // Abaikan jika sessionStorage tidak tersedia atau diblokir
  }
}

export function clearAllAttendanceExemptAcks(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(EXEMPT_ACK_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Abaikan jika sessionStorage tidak tersedia atau diblokir
  }
}
