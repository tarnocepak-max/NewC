import type { SupabaseClient } from '@supabase/supabase-js';

export const CHAT_ATTACHMENTS_BUCKET = 'chat-attachments';
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const UUID_PART_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

export interface VerifiedChatAttachment {
  path: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

export interface AttachmentValidationFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
}

export interface AttachmentValidationSuccess {
  ok: true;
  attachments: VerifiedChatAttachment[];
}

export type AttachmentValidationResult = AttachmentValidationSuccess | AttachmentValidationFailure;

function sanitizeDisplayFileName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t\0-\x1f\x7f<>:"/\\|?*]+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 120);
}

export function isValidAttachmentPathForOwner(
  path: string,
  woId: string,
  userId: string,
): { valid: true; folder: string; fileName: string; normalizedPath: string } | { valid: false } {
  if (!path || typeof path !== 'string') return { valid: false };
  const trimmed = path.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('//') || trimmed.startsWith('/') || trimmed.includes('\\')) {
    return { valid: false };
  }
  const segments = trimmed.split('/');
  if (segments.length !== 3) return { valid: false };

  const [segWo, segUser, segFile] = segments;
  if (!UUID_PART_RE.test(segWo) || !UUID_PART_RE.test(segUser) || !FILE_NAME_RE.test(segFile)) {
    return { valid: false };
  }
  if (segWo.toLowerCase() !== woId.toLowerCase() || segUser.toLowerCase() !== userId.toLowerCase()) {
    return { valid: false };
  }

  return {
    valid: true,
    folder: `${segWo}/${segUser}`,
    fileName: segFile,
    normalizedPath: `${segWo}/${segUser}/${segFile}`,
  };
}

function isBucketMissingError(error: { message?: string; statusCode?: string | number } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('bucket not found') || msg.includes('does not exist');
}

export async function validateAndVerifyChatAttachments(params: {
  admin: SupabaseClient;
  rawAttachments: unknown[];
  woId: string;
  userId: string;
}): Promise<AttachmentValidationResult> {
  const { admin, rawAttachments, woId, userId } = params;

  if (rawAttachments.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      ok: false,
      status: 400,
      code: 'TOO_MANY_ATTACHMENTS',
      error: `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
    };
  }

  const seenPaths = new Set<string>();
  const verified: VerifiedChatAttachment[] = [];

  for (const item of rawAttachments) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ATTACHMENT_ITEM',
        error: 'Format lampiran foto tidak valid.',
      };
    }

    const record = item as Record<string, unknown>;
    const rawPath = typeof record.path === 'string' ? record.path.trim() : '';
    const parsed = isValidAttachmentPathForOwner(rawPath, woId, userId);

    if (!parsed.valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ATTACHMENT_PATH',
        error: 'Path lampiran tidak valid atau bukan milik Work Order dan pengirim ini.',
      };
    }

    const dedupeKey = parsed.normalizedPath.toLowerCase();
    if (seenPaths.has(dedupeKey)) {
      return {
        ok: false,
        status: 400,
        code: 'DUPLICATE_ATTACHMENT',
        error: 'Terdapat duplikasi path foto dalam satu pesan.',
      };
    }
    seenPaths.add(dedupeKey);

    const { data: listed, error: listError } = await admin.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .list(parsed.folder, { limit: 100, search: parsed.fileName });

    if (listError) {
      if (isBucketMissingError(listError)) {
        return {
          ok: false,
          status: 503,
          code: 'ATTACHMENTS_STORAGE_UNAVAILABLE',
          error: 'Bucket penyimpanan foto (chat-attachments) belum tersedia.',
        };
      }
      console.error('[chat-messages] storage list failed', { message: listError.message });
      return {
        ok: false,
        status: 500,
        code: 'ATTACHMENT_VERIFY_FAILED',
        error: 'Gagal memverifikasi file lampiran di penyimpanan.',
      };
    }

    const found = (listed ?? []).find((entry) => entry.name === parsed.fileName);
    if (!found) {
      return {
        ok: false,
        status: 400,
        code: 'ATTACHMENT_NOT_FOUND',
        error: 'File foto lampiran tidak ditemukan di penyimpanan.',
      };
    }

    const meta = (found.metadata && typeof found.metadata === 'object'
      ? found.metadata
      : {}) as Record<string, unknown>;
    const rawSize = meta.size;
    const sizeBytes =
      typeof rawSize === 'number' && Number.isFinite(rawSize)
        ? rawSize
        : typeof rawSize === 'string' && rawSize.trim() !== '' && Number.isFinite(Number(rawSize))
          ? Number(rawSize)
          : NaN;

    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return {
        ok: false,
        status: 400,
        code: 'ATTACHMENT_SIZE_INVALID',
        error: 'Ukuran file lampiran tidak valid atau file kosong.',
      };
    }

    if (sizeBytes > MAX_ATTACHMENT_BYTES) {
      return {
        ok: false,
        status: 400,
        code: 'ATTACHMENT_TOO_LARGE',
        error: 'Ukuran setiap foto tidak boleh melebihi 5 MB.',
      };
    }

    const rawMime = typeof meta.mimetype === 'string' ? meta.mimetype.trim().toLowerCase() : '';
    if (!ALLOWED_ATTACHMENT_MIMES.has(rawMime)) {
      return {
        ok: false,
        status: 400,
        code: 'ATTACHMENT_TYPE_NOT_ALLOWED',
        error: 'Format foto hanya boleh JPG/JPEG, PNG, atau WebP.',
      };
    }

    verified.push({
      path: parsed.normalizedPath,
      mimeType: rawMime,
      sizeBytes,
      fileName: sanitizeDisplayFileName(record.fileName, parsed.fileName),
    });
  }

  return { ok: true, attachments: verified };
}
