import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from './chatAttachmentRules.js';
import { compressImageBlobToMaxBytes, type BlobReencoder } from './chatCameraPhoto.js';
import type { DraftChatAttachment } from '../types/app.js';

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

export function formatGalleryBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolveChatImageMime(file: Pick<File, 'type' | 'name'>): string {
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

function generateGalleryDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `att_${crypto.randomUUID()}`;
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildCompressedGalleryFileName(originalName: string, mimeType: string): string {
  const ext = EXT_BY_MIME[mimeType.toLowerCase()] || 'jpg';
  const trimmed = (originalName || '').trim();
  if (!trimmed) return `foto.${ext}`;
  const withoutExt = trimmed.replace(/\.[a-z0-9]+$/i, '');
  const base = withoutExt || 'foto';
  return `${base}.${ext}`;
}

export interface PrepareGalleryOptions {
  maxBytes?: number;
  reencode?: BlobReencoder;
  createPreviewUrl?: (file: File) => string;
}

/**
 * Validasi & siapkan beberapa file galeri sekaligus untuk LiveChat:
 * - Hanya menerima JPG/JPEG, PNG, WebP (sesuai bucket chat-attachments).
 * - Batas maksimal 5 foto per pesan.
 * - Tidak memberi watermark GPS/waktu.
 * - Foto > 5 MB dikompres bertahap terlebih dahulu dengan helper bersama;
 *   hanya ditolak bila tetap melebihi 5 MB atau gagal dikodekan ulang.
 */
export async function prepareGalleryChatFiles(
  fileList: File[] | FileList,
  currentCount: number,
  options?: PrepareGalleryOptions,
): Promise<{ accepted: DraftChatAttachment[]; errors: string[]; compressedCount: number }> {
  const files = Array.from(fileList);
  const accepted: DraftChatAttachment[] = [];
  const errors: string[] = [];
  let compressedCount = 0;
  const maxBytes = options?.maxBytes ?? MAX_ATTACHMENT_BYTES;
  const makePreview = options?.createPreviewUrl ?? ((file: File) => URL.createObjectURL(file));

  let remaining = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - currentCount);

  if (files.length > 0 && remaining === 0) {
    errors.push(`Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`);
    return { accepted, errors, compressedCount };
  }

  for (const file of files) {
    if (remaining <= 0) {
      errors.push(
        `Sebagian file dilewati karena batas maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
      );
      break;
    }

    const mime = resolveChatImageMime(file);
    if (!mime || !ALLOWED_ATTACHMENT_MIMES.has(mime)) {
      errors.push(
        `"${file.name || 'file'}" tidak didukung. Pilih foto berformat JPG/JPEG, PNG, atau WebP.`,
      );
      continue;
    }

    if (file.size <= 0) {
      errors.push(`"${file.name || 'file'}" kosong dan tidak dapat diunggah.`);
      continue;
    }

    let finalFile = file;
    let finalMime = mime;

    if (file.size > maxBytes) {
      const compressed = await compressImageBlobToMaxBytes(file, maxBytes, options?.reencode);
      if (!compressed.ok) {
        errors.push(
          `"${file.name || 'file'}" melebihi batas 5 MB (${formatGalleryBytesCompact(file.size)}) dan gagal dikompresi.`,
        );
        continue;
      }
      finalMime = compressed.mimeType;
      const nextName = buildCompressedGalleryFileName(file.name, finalMime);
      finalFile = new File([compressed.blob], nextName, {
        type: finalMime,
        lastModified: Date.now(),
      });
      compressedCount += 1;
    }

    accepted.push({
      id: generateGalleryDraftId(),
      file: finalFile,
      previewUrl: makePreview(finalFile),
      mimeType: finalMime,
      sizeBytes: finalFile.size,
      fileName: finalFile.name || `foto.${EXT_BY_MIME[finalMime] || 'jpg'}`,
      status: 'pending',
      uploadedPath: null,
      errorMessage: null,
    });
    remaining -= 1;
  }

  return { accepted, errors, compressedCount };
}
