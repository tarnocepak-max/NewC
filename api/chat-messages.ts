import { getServerSchemaConfig, getSupabaseAdmin } from './_lib/supabaseAdmin.js';
import {
  readJsonBody,
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
  type AuthenticatedCaller,
} from './_lib/authGuard.js';

export const MESSAGES_TABLE = 'messages';
export const MAX_MESSAGE_LENGTH = 4000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNKNOWN_SENDER_LABEL = 'Pengguna tidak dikenal';

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  if (code === '42P01' || code === 'PGRST205') return true;
  if (code === '42703' || code === 'PGRST204') return false;
  return (
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist') && !msg.includes('column'))
  );
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
  columnName: string,
): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  const col = columnName.toLowerCase();
  if (code === '42703' || code === 'PGRST204') {
    return msg.includes(col);
  }
  return msg.includes(`column`) && msg.includes(col) && (msg.includes('does not exist') || msg.includes('could not find'));
}

function pickStr(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = raw[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickNullableStr(raw: Record<string, unknown>, keys: string[]): string | null {
  const val = pickStr(raw, keys);
  return val || null;
}

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function isCallerAssignedToWorkOrder(
  caller: Pick<AuthenticatedCaller, 'userId' | 'email' | 'fullName'>,
  woRow: Record<string, unknown>,
): boolean {
  const installerId = pickStr(woRow, ['installer_id']);
  if (installerId) {
    return installerId === caller.userId;
  }

  const installerText = pickStr(woRow, ['installer']).toLowerCase();
  if (!installerText) return false;

  if (installerText === caller.userId.toLowerCase()) return true;
  if (caller.email && installerText === caller.email.trim().toLowerCase()) return true;
  if (caller.fullName && installerText === caller.fullName.trim().toLowerCase()) return true;
  return false;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  const caller = await requireAuth(req, res, ['superadmin', 'dispatch', 'leader', 'installer']);
  if (!caller) return;

  // Enforce Leader read-only policy on the server
  if (caller.role === 'leader') {
    sendJson(res, 403, {
      error: 'Peran Leader hanya memiliki akses baca (mode pantau) dan tidak dapat mengirim pesan LiveChat.',
      code: 'LEADER_READ_ONLY',
    });
    return;
  }

  const payloadBody = await readJsonBody(req);
  const rawWoId = typeof payloadBody.woId === 'string' ? payloadBody.woId.trim() : '';
  const rawMessageValue = payloadBody.body;

  if (!rawWoId || !isValidUuid(rawWoId)) {
    sendJson(res, 400, {
      error: 'ID Work Order tidak valid (harus berupa UUID).',
      code: 'INVALID_WO_ID',
    });
    return;
  }

  if (typeof rawMessageValue !== 'string') {
    sendJson(res, 400, {
      error: 'Format pesan tidak valid.',
      code: 'INVALID_MESSAGE_BODY',
    });
    return;
  }

  const rawMessage = rawMessageValue.trim();
  if (!rawMessage) {
    sendJson(res, 400, {
      error: 'Pesan tidak boleh kosong.',
      code: 'EMPTY_MESSAGE',
    });
    return;
  }

  if (rawMessage.length > MAX_MESSAGE_LENGTH) {
    sendJson(res, 400, {
      error: `Pesan melebihi batas maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
      code: 'MESSAGE_TOO_LONG',
    });
    return;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  // Verifikasi keberadaan WO dan status soft-delete (deleted_at) secara fail-closed
  const { data: woData, error: woError } = await admin
    .from(schema.woTable)
    .select('id, installer_id, installer, deleted_at')
    .eq('id', rawWoId)
    .maybeSingle();

  if (woError) {
    if (isMissingColumnError(woError, 'deleted_at')) {
      sendJson(res, 503, {
        error: 'Status penghapusan Work Order tidak dapat diverifikasi pada skema database saat ini.',
        code: 'SOFT_DELETE_UNVERIFIABLE',
      });
      return;
    }
    console.error('[chat-messages] work order lookup failed', { code: woError.code ?? 'UNKNOWN' });
    sendJson(res, 500, {
      error: 'Gagal memverifikasi Work Order terkait.',
      code: 'WO_LOOKUP_FAILED',
    });
    return;
  }

  if (!woData) {
    sendJson(res, 404, {
      error: 'Work Order tidak ditemukan.',
      code: 'WO_NOT_FOUND',
    });
    return;
  }

  const woRow = woData as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(woRow, 'deleted_at')) {
    sendJson(res, 503, {
      error: 'Status penghapusan Work Order tidak dapat diverifikasi pada skema database saat ini.',
      code: 'SOFT_DELETE_UNVERIFIABLE',
    });
    return;
  }

  if (woRow.deleted_at !== null && woRow.deleted_at !== undefined && String(woRow.deleted_at).trim() !== '') {
    sendJson(res, 410, {
      error: 'Work Order telah dihapus sehingga pesan tidak dapat dikirim.',
      code: 'WO_SOFT_DELETED',
    });
    return;
  }

  if (caller.role === 'installer' && !isCallerAssignedToWorkOrder(caller, woRow)) {
    sendJson(res, 403, {
      error: 'Anda tidak memiliki akses untuk mengirim pesan pada Work Order ini.',
      code: 'OUT_OF_SCOPE',
    });
    return;
  }

  // Kontrak INSERT tunggal sesuai kolom aktual public.messages (id, wo_id, sender_id, body, created_at).
  // sender_id selalu berasal dari hasil verifikasi JWT server; payload frontend diabaikan.
  const insertPayload = {
    wo_id: rawWoId,
    sender_id: caller.userId,
    body: rawMessage,
  };

  const insertRes = await admin
    .from(MESSAGES_TABLE)
    .insert(insertPayload)
    .select('id, wo_id, sender_id, body, created_at')
    .single();

  if (insertRes.error || !insertRes.data) {
    const missingTable = isMissingTableError(insertRes.error);
    console.error('[chat-messages] insert failed', {
      code: insertRes.error?.code ?? 'NO_DATA',
    });
    sendJson(res, missingTable ? 503 : 500, {
      error: missingTable
        ? 'Layanan penyimpanan pesan belum tersedia.'
        : 'Gagal menyimpan pesan. Silakan coba beberapa saat lagi.',
      code: missingTable ? 'MESSAGES_TABLE_UNAVAILABLE' : 'MESSAGE_INSERT_FAILED',
    });
    return;
  }

  const raw = insertRes.data as Record<string, unknown>;
  const savedId = pickStr(raw, ['id']);
  if (!savedId) {
    sendJson(res, 500, {
      error: 'Gagal menyimpan pesan. Silakan coba beberapa saat lagi.',
      code: 'MESSAGE_INSERT_FAILED',
    });
    return;
  }

  sendJson(res, 201, {
    ok: true,
    message: {
      id: savedId,
      woId: pickStr(raw, ['wo_id']) || rawWoId,
      senderId: pickNullableStr(raw, ['sender_id']) || caller.userId,
      senderName: caller.fullName || UNKNOWN_SENDER_LABEL,
      senderRole: caller.role,
      body: pickStr(raw, ['body']) || rawMessage,
      createdAt: pickNullableStr(raw, ['created_at']) || new Date().toISOString(),
      deliveryState: 'sent',
      readByIds: [],
    },
  });
}
