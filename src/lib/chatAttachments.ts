import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  ALLOWED_ATTACHMENT_MIMES,
  canUserUploadChatAttachment,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from './chatAttachmentRules';
import {
  prepareGalleryChatFiles,
  type PrepareGalleryOptions,
} from './chatGalleryPhoto';
import type { ChatMessageAttachment, DraftChatAttachment } from '../types/app';

export {
  ALLOWED_ATTACHMENT_ACCEPT,
  ALLOWED_ATTACHMENT_MIMES,
  canUserUploadChatAttachment,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  prepareGalleryChatFiles,
  type PrepareGalleryOptions,
};

const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_BUFFER_MS = 60 * 1000;

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

interface CachedSignedUrl {
  url: string;
  expiresAtMs: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();
const inFlightSignedUrl = new Map<string, Promise<string | null>>();

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatAttachmentSummary(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? 'Foto' : `${count} foto`;
}

export function normalizeAttachmentsList(raw: unknown): ChatMessageAttachment[] {
  if (!Array.isArray(raw)) return [];
  const items: ChatMessageAttachment[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const path = typeof obj.path === 'string' ? obj.path.trim() : '';
    if (!path) continue;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
    const sizeBytes =
      typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? obj.sizeBytes : 0;
    const fileName = typeof obj.fileName === 'string' ? obj.fileName.trim() : '';
    items.push({ path, mimeType, sizeBytes, fileName: fileName || 'foto' });
  }
  return items;
}

function resolveFileMime(file: File): string {
  const mime = (file.type || '').trim().toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_ATTACHMENT_MIMES.has(mime)) return mime;
  const extMatch = /\.([a-z0-9]+)$/i.exec(file.name || '');
  if (extMatch) {
    const ext = extMatch[1].toLowerCase();
    if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  }
  return '';
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function validateSelectedChatFiles(
  fileList: File[] | FileList,
  currentCount: number,
): { accepted: DraftChatAttachment[]; errors: string[] } {
  const files = Array.from(fileList);
  const accepted: DraftChatAttachment[] = [];
  const errors: string[] = [];
  let remaining = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - currentCount);

  if (files.length > 0 && remaining === 0) {
    errors.push(`Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`);
    return { accepted, errors };
  }

  for (const file of files) {
    if (remaining <= 0) {
      errors.push(`Sebagian file dilewati karena batas maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`);
      break;
    }

    const mime = resolveFileMime(file);
    if (!mime || !ALLOWED_ATTACHMENT_MIMES.has(mime)) {
      errors.push(`"${file.name}" ditolak. Format harus JPG/JPEG, PNG, atau WebP.`);
      continue;
    }

    if (file.size <= 0) {
      errors.push(`"${file.name}" kosong dan tidak dapat diunggah.`);
      continue;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      errors.push(`"${file.name}" melebihi batas maksimal 5 MB (${formatBytesCompact(file.size)}).`);
      continue;
    }

    accepted.push({
      id: `att_${generateUuid()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      mimeType: mime,
      sizeBytes: file.size,
      fileName: file.name || `foto.${EXT_BY_MIME[mime] || 'jpg'}`,
      status: 'pending',
      uploadedPath: null,
      errorMessage: null,
    });
    remaining -= 1;
  }

  return { accepted, errors };
}

export function revokeDraftAttachmentUrls(items: DraftChatAttachment[]): void {
  for (const item of items) {
    if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(item.previewUrl);
    }
  }
}

export async function uploadChatAttachment(params: {
  woId: string;
  userId: string;
  attachment: DraftChatAttachment;
}): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const { woId, userId, attachment } = params;

  if (attachment.uploadedPath) {
    return { ok: true, path: attachment.uploadedPath };
  }

  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Klien Supabase belum siap.' };
  }

  const ext = EXT_BY_MIME[attachment.mimeType] || 'jpg';
  const storagePath = `${woId}/${userId}/${generateUuid()}.${ext}`;
  const bucket = SCHEMA_MAPPING.storageBuckets.chatAttachments;

  const { error } = await supabase.storage.from(bucket).upload(storagePath, attachment.file, {
    contentType: attachment.mimeType,
    cacheControl: '3600',
    upsert: false,
  });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('bucket') && (msg.includes('not found') || msg.includes('does not exist'))) {
      return {
        ok: false,
        error: 'Bucket penyimpanan foto (chat-attachments) belum dibuat di Supabase.',
      };
    }
    if (msg.includes('row-level security') || msg.includes('policy') || msg.includes('unauthorized')) {
      return {
        ok: false,
        error: 'Izin unggah foto ditolak. Pastikan policy bucket chat-attachments sudah dijalankan.',
      };
    }
    return { ok: false, error: error.message || 'Gagal mengunggah foto.' };
  }

  return { ok: true, path: storagePath };
}

export async function getChatAttachmentSignedUrl(
  storagePath: string,
  options?: { forceRefresh?: boolean },
): Promise<string | null> {
  if (!storagePath || !isSupabaseConfigured) return null;

  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAtMs > now + SIGNED_URL_BUFFER_MS) {
      return cached.url;
    }
  } else {
    signedUrlCache.delete(storagePath);
  }

  const pending = inFlightSignedUrl.get(storagePath);
  if (pending) return pending;

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const bucket = SCHEMA_MAPPING.storageBuckets.chatAttachments;
  const request = supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS)
    .then(({ data, error }) => {
      if (error || !data?.signedUrl) return null;
      signedUrlCache.set(storagePath, {
        url: data.signedUrl,
        expiresAtMs: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
      });
      return data.signedUrl;
    })
    .catch(() => null)
    .finally(() => {
      inFlightSignedUrl.delete(storagePath);
    });

  inFlightSignedUrl.set(storagePath, request);
  return request;
}
