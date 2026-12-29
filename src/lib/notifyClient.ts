export type NotifyEmailPayload =
  | {
      event: 'assign' | 'revision';
      woId: string;
      recipientUserId: string;
      note?: string;
    }
  | {
      event: 'test';
      recipientEmail?: string;
      recipientName?: string;
      actorName?: string;
    };

export interface NotifyEmailResult {
  ok: boolean;
  skipped: boolean;
  reason?: string;
  id?: string | null;
  to?: string;
}

/**
 * Mengirim permintaan notifikasi email ke endpoint server /api/notify (Resend).
 * Bersifat best-effort / non-blocking: tidak pernah melempar exception agar alur WO tetap berjalan.
 */
export async function sendWoEmailNotification(
  accessToken: string | null,
  payload: NotifyEmailPayload,
): Promise<NotifyEmailResult> {
  if (!accessToken) {
    return { ok: false, skipped: true, reason: 'Token sesi belum tersedia.' };
  }

  try {
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
      id?: string | null;
      to?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        skipped: true,
        reason: data.error || data.reason || `HTTP ${res.status}`,
      };
    }

    return {
      ok: data.ok === true,
      skipped: data.skipped === true,
      reason: data.reason,
      id: data.id ?? null,
      to: data.to,
    };
  } catch {
    return {
      ok: false,
      skipped: true,
      reason: 'Tidak dapat menghubungi endpoint /api/notify.',
    };
  }
}
