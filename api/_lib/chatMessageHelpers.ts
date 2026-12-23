import {
  CHAT_MESSAGE_CATEGORIES,
  isCategoryRequiredForRole,
  normalizeChatCategory,
  type ChatMessageCategory,
} from '../../src/lib/chatCategories.js';
import type { AuthenticatedCaller } from './authGuard.js';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  type VerifiedChatAttachment,
} from './chatAttachmentValidation.js';

export const MESSAGES_TABLE = 'messages';
export const MAX_MESSAGE_LENGTH = 4000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const UNKNOWN_SENDER_LABEL = 'Pengguna tidak dikenal';

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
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

export function isMissingColumnError(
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
  return msg.includes('column') && msg.includes(col) && (msg.includes('does not exist') || msg.includes('could not find'));
}

export function pickStr(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = raw[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export function pickNullableStr(raw: Record<string, unknown>, keys: string[]): string | null {
  const val = pickStr(raw, keys);
  return val || null;
}

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function isCallerAssignedToWorkOrder(
  caller: Pick<AuthenticatedCaller, 'userId'>,
  woRow: Record<string, unknown>,
): boolean {
  if (!isValidUuid(caller.userId)) return false;
  const rawInstallerId = woRow.installer_id;
  if (typeof rawInstallerId !== 'string') return false;
  const installerId = rawInstallerId.trim();
  if (!installerId || !isValidUuid(installerId)) return false;
  return installerId.toLowerCase() === caller.userId.toLowerCase();
}

export function normalizeAttachmentsOutput(raw: unknown): VerifiedChatAttachment[] {
  if (!Array.isArray(raw)) return [];
  const items: VerifiedChatAttachment[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const path = typeof obj.path === 'string' ? obj.path.trim() : '';
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim() : '';
    const sizeBytes = typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? obj.sizeBytes : 0;
    const fileName = typeof obj.fileName === 'string' ? obj.fileName.trim() : '';
    if (path) {
      items.push({ path, mimeType, sizeBytes, fileName: fileName || 'foto' });
    }
  }
  return items;
}

export type PayloadValidationResult =
  | {
      ok: true;
      woId: string;
      body: string;
      rawAttachments: unknown[];
      category: ChatMessageCategory | null;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code: string;
    };

export function validateChatMessageRequest(
  payloadBody: Record<string, unknown>,
  callerRole: AuthenticatedCaller['role'],
): PayloadValidationResult {
  const rawWoId = typeof payloadBody.woId === 'string' ? payloadBody.woId.trim() : '';
  const rawMessageValue = payloadBody.body;
  const rawAttachmentsValue = payloadBody.attachments;
  const rawCategoryValue = payloadBody.category;

  if (!rawWoId || !isValidUuid(rawWoId)) {
    return {
      ok: false,
      status: 400,
      error: 'ID Work Order tidak valid (harus berupa UUID).',
      code: 'INVALID_WO_ID',
    };
  }

  if (rawMessageValue !== undefined && rawMessageValue !== null && typeof rawMessageValue !== 'string') {
    return { ok: false, status: 400, error: 'Format pesan tidak valid.', code: 'INVALID_MESSAGE_BODY' };
  }

  const rawMessage = typeof rawMessageValue === 'string' ? rawMessageValue.trim() : '';
  if (rawMessage.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Pesan melebihi batas maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
      code: 'MESSAGE_TOO_LONG',
    };
  }

  if (rawAttachmentsValue !== undefined && rawAttachmentsValue !== null && !Array.isArray(rawAttachmentsValue)) {
    return { ok: false, status: 400, error: 'Format lampiran foto tidak valid.', code: 'INVALID_ATTACHMENTS' };
  }

  const rawAttachments = Array.isArray(rawAttachmentsValue) ? rawAttachmentsValue : [];
  if (!rawMessage && rawAttachments.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Pesan atau foto tidak boleh kosong dua-duanya.',
      code: 'EMPTY_MESSAGE',
    };
  }

  if (
    rawAttachments.length > 0 &&
    callerRole !== 'superadmin' &&
    callerRole !== 'dispatch' &&
    callerRole !== 'installer'
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Lampiran foto hanya dapat dikirim oleh superadmin, dispatch, dan teknisi.',
      code: 'ATTACHMENT_ROLE_RESTRICTED',
    };
  }

  if (rawAttachments.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      ok: false,
      status: 400,
      error: `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
      code: 'TOO_MANY_ATTACHMENTS',
    };
  }

  // Validasi kategori berdasarkan satu konstanta tunggal
  let category: ChatMessageCategory | null = null;
  const requiresCategory = isCategoryRequiredForRole(callerRole);

  if (rawCategoryValue === undefined || rawCategoryValue === null || rawCategoryValue === '') {
    if (requiresCategory) {
      return {
        ok: false,
        status: 400,
        error: `Teknisi wajib memilih kategori pesan (${CHAT_MESSAGE_CATEGORIES.join(', ')}).`,
        code: 'CATEGORY_REQUIRED',
      };
    }
  } else if (typeof rawCategoryValue !== 'string') {
    return {
      ok: false,
      status: 400,
      error: `Kategori pesan tidak valid. Pilih salah satu: ${CHAT_MESSAGE_CATEGORIES.join(', ')}.`,
      code: 'INVALID_CATEGORY',
    };
  } else {
    const trimmedCategory = rawCategoryValue.trim();
    if (!trimmedCategory) {
      if (requiresCategory) {
        return {
          ok: false,
          status: 400,
          error: `Teknisi wajib memilih kategori pesan (${CHAT_MESSAGE_CATEGORIES.join(', ')}).`,
          code: 'CATEGORY_REQUIRED',
        };
      }
    } else {
      const normalized = normalizeChatCategory(trimmedCategory);
      if (!normalized) {
        return {
          ok: false,
          status: 400,
          error: `Kategori pesan tidak valid. Pilih salah satu: ${CHAT_MESSAGE_CATEGORIES.join(', ')}.`,
          code: 'INVALID_CATEGORY',
        };
      }
      category = normalized;
    }
  }

  return { ok: true, woId: rawWoId, body: rawMessage, rawAttachments, category };
}
