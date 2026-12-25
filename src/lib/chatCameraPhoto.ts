import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_ATTACHMENT_BYTES,
} from './chatAttachmentRules.js';
import type { DraftChatAttachment, GeoFix } from '../types/app.js';

export interface CameraCapturePayload {
  blob: Blob;
  fix: GeoFix | null;
  capturedAtIso: string;
}

export interface CompressionAttempt {
  scale: number;
  quality: number;
}

export type BlobReencoder = (blob: Blob, scale: number, quality: number) => Promise<Blob | null>;

export const CAMERA_COMPRESSION_STEPS: CompressionAttempt[] = [
  { scale: 1.0, quality: 0.82 },
  { scale: 0.85, quality: 0.68 },
  { scale: 0.7, quality: 0.54 },
  { scale: 0.55, quality: 0.4 },
  { scale: 0.4, quality: 0.28 },
];

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * LiveChat tidak lagi membatasi role tertentu khusus kamera:
 * Installer, Dispatch, dan Superadmin sama-sama dapat memakai Kamera (cap GPS)
 * maupun Lampiran galeri (tanpa watermark). Kamera WO & foto bukti WO tetap tanpa galeri.
 */
export function isCameraOnlyChatAttachmentRole(_role: string | null | undefined): boolean {
  return false;
}

export function hasValidGpsFix(fix: GeoFix | null | undefined): fix is GeoFix {
  return Boolean(
    fix &&
      typeof fix.lat === 'number' &&
      typeof fix.lng === 'number' &&
      Number.isFinite(fix.lat) &&
      Number.isFinite(fix.lng),
  );
}

export function hasValidCaptureTimestamp(capturedAtIso: string | null | undefined): boolean {
  if (!capturedAtIso || typeof capturedAtIso !== 'string') return false;
  const trimmed = capturedAtIso.trim();
  if (!trimmed) return false;
  const parsedMs = Date.parse(trimmed);
  return Number.isFinite(parsedMs);
}

export function validateWatermarkCameraResult(
  result: CameraCapturePayload | null | undefined,
  currentCount: number,
): { ok: true } | { ok: false; error: string } {
  if (currentCount >= MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      ok: false,
      error: `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
    };
  }
  if (!result || !result.blob || result.blob.size <= 0) {
    return {
      ok: false,
      error: 'Gagal mengambil foto dari kamera. Silakan coba lagi atau gunakan chat teks.',
    };
  }
  if (!hasValidGpsFix(result.fix)) {
    return {
      ok: false,
      error:
        'Koordinat GPS tidak tersedia. Foto tanpa cap GPS tidak dapat dikirim; chat teks tetap bisa digunakan.',
    };
  }
  if (!hasValidCaptureTimestamp(result.capturedAtIso)) {
    return {
      ok: false,
      error:
        'Waktu pengambilan foto tidak valid. Foto tanpa cap waktu tidak dapat dikirim; chat teks tetap bisa digunakan.',
    };
  }
  return { ok: true };
}

export function buildSafeCameraFileName(capturedAtIso: string, mimeType: string): string {
  const ext = MIME_EXT_MAP[mimeType.toLowerCase()] || 'jpg';
  const parsed = new Date(capturedAtIso);
  if (!Number.isFinite(parsed.getTime())) {
    return `kamera-gps.${ext}`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    parsed.getUTCFullYear(),
    pad(parsed.getUTCMonth() + 1),
    pad(parsed.getUTCDate()),
    '-',
    pad(parsed.getUTCHours()),
    pad(parsed.getUTCMinutes()),
    pad(parsed.getUTCSeconds()),
  ].join('');
  return `kamera-gps-${stamp}.${ext}`;
}

async function defaultBrowserReencode(blob: Blob, scale: number, quality: number): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar kamera.'));
      el.src = objectUrl;
    });

    const baseW = img.naturalWidth || img.width || 1280;
    const baseH = img.naturalHeight || img.height || 960;
    const outW = Math.max(1, Math.round(baseW * scale));
    const outH = Math.max(1, Math.round(baseH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, outW, outH);

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((out) => resolve(out), 'image/jpeg', quality);
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageBlobToMaxBytes(
  blob: Blob,
  maxBytes: number = MAX_ATTACHMENT_BYTES,
  reencode: BlobReencoder = defaultBrowserReencode,
): Promise<{ ok: true; blob: Blob; mimeType: string } | { ok: false; error: string }> {
  const rawMime = (blob.type || '').trim().toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : (blob.type || '').trim().toLowerCase();

  if (blob.size <= 0) {
    return { ok: false, error: 'File foto kosong dan tidak dapat dikirim.' };
  }

  if (blob.size <= maxBytes && ALLOWED_ATTACHMENT_MIMES.has(rawMime)) {
    return { ok: true, blob, mimeType: rawMime };
  }

  for (const step of CAMERA_COMPRESSION_STEPS) {
    let encoded: Blob | null = null;
    try {
      encoded = await reencode(blob, step.scale, step.quality);
    } catch {
      encoded = null;
    }
    if (encoded && encoded.size > 0 && encoded.size <= maxBytes) {
      const outMime = (encoded.type || '').trim().toLowerCase();
      const mimeType = ALLOWED_ATTACHMENT_MIMES.has(outMime) ? outMime : 'image/jpeg';
      return { ok: true, blob: encoded, mimeType };
    }
  }

  return {
    ok: false,
    error: 'Ukuran foto masih melebihi batas 5 MB setelah dikompresi. Ambil foto ulang.',
  };
}

function generateDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `att_${crypto.randomUUID()}`;
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function prepareCameraChatAttachment(
  result: CameraCapturePayload,
  currentCount: number,
  options?: { reencode?: BlobReencoder; maxBytes?: number },
): Promise<{ ok: true; attachment: DraftChatAttachment } | { ok: false; error: string }> {
  const validation = validateWatermarkCameraResult(result, currentCount);
  if (!validation.ok) return validation;

  const compressed = await compressImageBlobToMaxBytes(
    result.blob,
    options?.maxBytes ?? MAX_ATTACHMENT_BYTES,
    options?.reencode,
  );
  if (!compressed.ok) return compressed;

  const fileName = buildSafeCameraFileName(result.capturedAtIso, compressed.mimeType);
  const file = new File([compressed.blob], fileName, {
    type: compressed.mimeType,
    lastModified: Date.now(),
  });

  return {
    ok: true,
    attachment: {
      id: generateDraftId(),
      file,
      previewUrl: URL.createObjectURL(file),
      mimeType: compressed.mimeType,
      sizeBytes: file.size,
      fileName,
      status: 'pending',
      uploadedPath: null,
      errorMessage: null,
    },
  };
}
