import { getServerSchemaConfig, getSupabaseAdmin } from './_lib/supabaseAdmin.js';
import {
  readJsonBody,
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';
import {
  validateAndVerifyChatAttachments,
  type VerifiedChatAttachment,
} from './_lib/chatAttachmentValidation.js';
import {
  MAX_MESSAGE_LENGTH,
  MESSAGES_TABLE,
  UNKNOWN_SENDER_LABEL,
  isCallerAssignedToWorkOrder,
  isMissingColumnError,
  isMissingTableError,
  isValidUuid,
  normalizeAttachmentsOutput,
  pickNullableStr,
  pickStr,
  validateChatMessageRequest,
} from './_lib/chatMessageHelpers.js';
import { normalizeChatCategory } from '../src/lib/chatCategories.js';

export { MAX_MESSAGE_LENGTH, MESSAGES_TABLE, isCallerAssignedToWorkOrder, isValidUuid };

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  const caller = await requireAuth(req, res, ['superadmin', 'dispatch', 'leader', 'installer']);
  if (!caller) return;

  // Peran Leader hanya baca (mode pantau) — ditolak di sisi server.
  if (caller.role === 'leader') {
    sendJson(res, 403, {
      error: 'Peran Leader hanya memiliki akses baca (mode pantau) dan tidak dapat mengirim pesan LiveChat.',
      code: 'LEADER_READ_ONLY',
    });
    return;
  }

  const payloadBody = await readJsonBody(req);
  const validation = validateChatMessageRequest(payloadBody, caller.role);
  if (!validation.ok) {
    sendJson(res, validation.status, {
      error: validation.error,
      code: validation.code,
    });
    return;
  }

  const { woId: rawWoId, body: rawMessage, rawAttachments, category } = validation;
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  // Verifikasi keberadaan WO dan status soft-delete (deleted_at) secara fail-closed
  const { data: woData, error: woError } = await admin
    .from(schema.woTable)
    .select('id, installer_id, deleted_at')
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

  // Validasi lampiran foto di bucket chat-attachments
  let verifiedAttachments: VerifiedChatAttachment[] = [];
  if (rawAttachments.length > 0) {
    const check = await validateAndVerifyChatAttachments({
      admin,
      rawAttachments,
      woId: rawWoId,
      userId: caller.userId,
    });
    if (!check.ok) {
      sendJson(res, check.status, {
        error: check.error,
        code: check.code,
      });
      return;
    }
    verifiedAttachments = check.attachments;
  }

  const hasAttachments = verifiedAttachments.length > 0;
  const hasCategory = category !== null;

  const insertPayload: Record<string, unknown> = {
    wo_id: rawWoId,
    sender_id: caller.userId,
    body: rawMessage,
  };
  const selectColList = ['id', 'wo_id', 'sender_id', 'body'];

  if (hasAttachments) {
    insertPayload.attachments = verifiedAttachments;
    selectColList.push('attachments');
  }
  if (hasCategory) {
    insertPayload.category = category;
    selectColList.push('category');
  }
  selectColList.push('created_at');

  const insertRes = await admin
    .from(MESSAGES_TABLE)
    .insert(insertPayload)
    .select(selectColList.join(', '))
    .single();

  if (insertRes.error || !insertRes.data) {
    const missingTable = isMissingTableError(insertRes.error);
    const missingAttachmentsCol = hasAttachments && isMissingColumnError(insertRes.error, 'attachments');
    const missingCategoryCol = hasCategory && isMissingColumnError(insertRes.error, 'category');
    console.error('[chat-messages] insert failed', { code: insertRes.error?.code ?? 'NO_DATA' });

    if (missingAttachmentsCol) {
      sendJson(res, 503, {
        error: 'Fitur lampiran foto belum aktif karena migrasi database belum dijalankan.',
        code: 'ATTACHMENTS_SCHEMA_UNAVAILABLE',
      });
      return;
    }
    if (missingCategoryCol) {
      sendJson(res, 503, {
        error: 'Fitur kategori pesan belum aktif karena kolom category belum tersedia.',
        code: 'CATEGORY_SCHEMA_UNAVAILABLE',
      });
      return;
    }

    sendJson(res, missingTable ? 503 : 500, {
      error: missingTable
        ? 'Layanan penyimpanan pesan belum tersedia.'
        : 'Gagal menyimpan pesan. Silakan coba beberapa saat lagi.',
      code: missingTable ? 'MESSAGES_TABLE_UNAVAILABLE' : 'MESSAGE_INSERT_FAILED',
    });
    return;
  }

  const raw = insertRes.data as unknown as Record<string, unknown>;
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
      body: typeof raw.body === 'string' ? raw.body.trim() : rawMessage,
      attachments: hasAttachments ? normalizeAttachmentsOutput(raw.attachments) : [],
      category: hasCategory ? normalizeChatCategory(raw.category) ?? category : null,
      createdAt: pickNullableStr(raw, ['created_at']) || new Date().toISOString(),
      deliveryState: 'sent',
      readByIds: [],
    },
  });
}
