import { SCHEMA_MAPPING } from './schema';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const AVATAR_SIGNED_URL_TTL_SECONDS = 3600;

const MIME_TO_EXT: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const AVATAR_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

interface SupabaseErrorLike {
  code?: string;
  statusCode?: string | number;
  message?: string;
  details?: string;
  hint?: string;
}

function getErrorText(error: unknown): string {
  if (!error) return '';
  if (error instanceof Error) return error.message;
  if (typeof error === 'object') {
    const err = error as SupabaseErrorLike;
    return `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.trim();
  }
  return String(error);
}

function getErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const err = error as SupabaseErrorLike;
  return String(err.code || '').toUpperCase();
}

export function isMissingAvatarColumnError(error: unknown): boolean {
  const code = getErrorCode(error);
  const text = getErrorText(error).toLowerCase();
  if (text.includes('set_own_avatar_path')) return false;
  if (code === '42703' || code === 'PGRST204') {
    return text.includes('avatar_path');
  }
  return (
    text.includes('avatar_path') &&
    (text.includes('does not exist') ||
      text.includes('could not find') ||
      text.includes('schema cache'))
  );
}

export function isMissingAvatarRpcError(error: unknown): boolean {
  const code = getErrorCode(error);
  const text = getErrorText(error).toLowerCase();
  if (code === '42883' || code === 'PGRST202') {
    return text.includes('set_own_avatar_path');
  }
  return (
    text.includes('set_own_avatar_path') &&
    (text.includes('does not exist') ||
      text.includes('could not find') ||
      text.includes('schema cache'))
  );
}

export function isMissingAvatarBucketError(error: unknown): boolean {
  const text = getErrorText(error).toLowerCase();
  return (
    (text.includes('bucket') && (text.includes('not found') || text.includes('does not exist'))) ||
    (text.includes('avatars') && text.includes('not found'))
  );
}

export function isRlsDeniedError(error: unknown): boolean {
  const code = getErrorCode(error);
  const text = getErrorText(error).toLowerCase();
  return (
    code === '42501' ||
    text.includes('row-level security') ||
    text.includes('permission denied') ||
    text.includes('violates row-level security') ||
    text.includes('unauthorized')
  );
}

export function formatAvatarStorageError(
  error: unknown,
  action: 'load' | 'upload' | 'save' | 'sign' | 'delete',
): string {
  if (isMissingAvatarRpcError(error)) {
    return 'Fungsi set_own_avatar_path belum tersedia di Supabase. Jalankan migrasi foto profil terlebih dahulu.';
  }
  if (isMissingAvatarColumnError(error)) {
    return 'Kolom profiles.avatar_path belum tersedia di Supabase. Jalankan migrasi foto profil terlebih dahulu.';
  }
  if (isMissingAvatarBucketError(error)) {
    return 'Bucket Storage privat "avatars" belum tersedia di Supabase. Jalankan migrasi foto profil terlebih dahulu.';
  }
  const text = getErrorText(error).toLowerCase();
  if (text.includes('maximum allowed size') || text.includes('payload too large') || text.includes('2mb')) {
    return 'Ukuran foto melebihi batas maksimal 2 MB.';
  }
  if (text.includes('mime type') && text.includes('not supported')) {
    return 'Format file tidak didukung. Gunakan gambar JPG, PNG, atau WebP.';
  }
  if (isRlsDeniedError(error)) {
    if (action === 'upload') {
      return 'Izin unggah foto profil ditolak oleh policy Storage bucket "avatars".';
    }
    if (action === 'save') {
      return 'Izin menyimpan path foto profil ditolak oleh kebijakan database.';
    }
    if (action === 'delete') {
      return 'Izin menghapus foto profil ditolak oleh policy Storage bucket "avatars".';
    }
    return 'Izin membaca foto profil ditolak oleh kebijakan database atau Storage.';
  }

  const rawMsg = getErrorText(error);
  if (action === 'load') return rawMsg || 'Gagal memuat data foto profil dari server.';
  if (action === 'upload') return rawMsg || 'Gagal mengunggah foto profil ke server.';
  if (action === 'save') return rawMsg || 'Gagal menyimpan path foto profil ke database.';
  if (action === 'sign') return rawMsg || 'Gagal membuat tautan sementara untuk foto profil.';
  return rawMsg || 'Gagal menghapus foto profil dari server.';
}

export type ValidateAvatarFileResult =
  | { ok: true; ext: 'jpg' | 'png' | 'webp' }
  | { ok: false; error: string };

export function validateAvatarFile(file: {
  type: string;
  size: number;
}): ValidateAvatarFileResult {
  const mime = (file.type || '').trim().toLowerCase();
  if (!ALLOWED_AVATAR_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Format file belum didukung. Pilih gambar JPG, PNG, atau WebP.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      error: 'File gambar kosong atau tidak valid.',
    };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      error: 'Ukuran foto melebihi batas maksimal 2 MB.',
    };
  }
  return { ok: true, ext: MIME_TO_EXT[mime] };
}

export function buildAvatarStoragePath(
  userId: string,
  fileId: string,
  ext: 'jpg' | 'png' | 'webp',
): string {
  return `${userId.trim()}/${fileId.trim().toLowerCase()}.${ext}`;
}

export function isValidAvatarPathForUser(
  storagePath: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!storagePath || !userId) return false;
  const trimmed = storagePath.trim();
  const uid = userId.trim();
  if (!trimmed || !uid) return false;
  if (trimmed.includes('..') || trimmed.includes('//') || trimmed.startsWith('/')) {
    return false;
  }
  const parts = trimmed.split('/');
  if (parts.length !== 2) return false;
  if (parts[0].toLowerCase() !== uid.toLowerCase()) return false;
  return AVATAR_FILENAME_RE.test(parts[1]);
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  // Fallback RFC4122 v4 untuk lingkungan lama tanpa crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface FetchAvatarPathResult {
  avatarPath: string | null;
  missingColumn: boolean;
  error: string | null;
}

/**
 * Query terpisah untuk membaca profiles.avatar_path milik user aktif
 * tanpa mengubah AuthContext, authGuard, atau /api/me.
 */
export async function fetchOwnAvatarPath(userId: string): Promise<FetchAvatarPathResult> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { avatarPath: null, missingColumn: false, error: null };
  }

  const col = SCHEMA_MAPPING.profileAvatarPathColumn;
  try {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(col)
      .eq(SCHEMA_MAPPING.profileIdColumn, userId)
      .maybeSingle();

    if (error) {
      return {
        avatarPath: null,
        missingColumn: isMissingAvatarColumnError(error),
        error: formatAvatarStorageError(error, 'load'),
      };
    }

    const row = data as unknown as Record<string, unknown> | null;
    const raw = row?.[col];
    const clean = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    return { avatarPath: clean, missingColumn: false, error: null };
  } catch (err) {
    return {
      avatarPath: null,
      missingColumn: isMissingAvatarColumnError(err),
      error: formatAvatarStorageError(err, 'load'),
    };
  }
}

export interface SignedUrlResult {
  signedUrl: string | null;
  missingBucket: boolean;
  error: string | null;
}

export async function createAvatarSignedUrl(
  storagePath: string,
  expiresInSeconds: number = AVATAR_SIGNED_URL_TTL_SECONDS,
): Promise<SignedUrlResult> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !storagePath) {
    return { signedUrl: null, missingBucket: false, error: null };
  }

  try {
    const { data, error } = await supabase.storage
      .from(SCHEMA_MAPPING.storageBuckets.avatars)
      .createSignedUrl(storagePath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return {
        signedUrl: null,
        missingBucket: isMissingAvatarBucketError(error),
        error: formatAvatarStorageError(error ?? new Error('Signed URL tidak tersedia.'), 'sign'),
      };
    }

    return { signedUrl: data.signedUrl, missingBucket: false, error: null };
  } catch (err) {
    return {
      signedUrl: null,
      missingBucket: isMissingAvatarBucketError(err),
      error: formatAvatarStorageError(err, 'sign'),
    };
  }
}

export interface UploadAvatarResult {
  ok: boolean;
  avatarPath: string | null;
  signedUrl: string | null;
  error: string | null;
  warning: string | null;
}

/**
 * Mengunggah foto baru -> menyimpan path lewat RPC set_own_avatar_path -> membuat signed URL
 * -> baru menghapus foto lama jika path baru sudah berhasil tersimpan.
 */
export async function uploadAndSaveOwnAvatar(params: {
  userId: string;
  file: File;
  previousPath: string | null;
}): Promise<UploadAvatarResult> {
  const { userId, file, previousPath } = params;
  const validation = validateAvatarFile(file);
  if ('error' in validation) {
    return {
      ok: false,
      avatarPath: null,
      signedUrl: null,
      error: validation.error,
      warning: null,
    };
  }

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !userId) {
    return {
      ok: false,
      avatarPath: null,
      signedUrl: null,
      error: 'Koneksi Supabase belum dikonfigurasi. Foto profil belum tersimpan ke server.',
      warning: null,
    };
  }

  const bucket = SCHEMA_MAPPING.storageBuckets.avatars;
  const newPath = buildAvatarStoragePath(userId, generateUuid(), validation.ext);

  try {
    const { error: uploadError } = await supabase.storage.from(bucket).upload(newPath, file, {
      contentType: file.type.toLowerCase(),
      cacheControl: '3600',
      upsert: false,
    });

    if (uploadError) {
      return {
        ok: false,
        avatarPath: null,
        signedUrl: null,
        error: formatAvatarStorageError(uploadError, 'upload'),
        warning: null,
      };
    }

    const { error: rpcError } = await supabase.rpc(SCHEMA_MAPPING.rpcs.setOwnAvatarPath, {
      p_avatar_path: newPath,
    });

    if (rpcError) {
      // Best-effort cleanup agar file baru tidak menjadi yatim di Storage
      await supabase.storage.from(bucket).remove([newPath]).catch(() => undefined);
      return {
        ok: false,
        avatarPath: null,
        signedUrl: null,
        error: formatAvatarStorageError(rpcError, 'save'),
        warning: null,
      };
    }

    const signedRes = await createAvatarSignedUrl(newPath);

    let warning: string | null = null;
    if (
      previousPath &&
      previousPath !== newPath &&
      isValidAvatarPathForUser(previousPath, userId)
    ) {
      const { error: removeOldError } = await supabase.storage
        .from(bucket)
        .remove([previousPath]);
      if (removeOldError) {
        warning = 'Foto baru berhasil disimpan, tetapi foto lama gagal dibersihkan dari Storage.';
      }
    }

    if (!signedRes.signedUrl) {
      warning = warning
        ? `${warning} ${signedRes.error || ''}`.trim()
        : signedRes.error || 'Foto tersimpan, tetapi gagal membuat tautan tampilan sementara.';
    }

    return {
      ok: true,
      avatarPath: newPath,
      signedUrl: signedRes.signedUrl,
      error: null,
      warning,
    };
  } catch (err) {
    return {
      ok: false,
      avatarPath: null,
      signedUrl: null,
      error: formatAvatarStorageError(err, 'upload'),
      warning: null,
    };
  }
}

export interface DeleteAvatarResult {
  ok: boolean;
  error: string | null;
  warning: string | null;
}

export async function deleteOwnAvatar(params: {
  userId: string;
  currentPath: string | null;
}): Promise<DeleteAvatarResult> {
  const { userId, currentPath } = params;
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !userId) {
    return {
      ok: false,
      error: 'Koneksi Supabase belum dikonfigurasi. Foto profil belum dihapus dari server.',
      warning: null,
    };
  }

  try {
    const { error: rpcError } = await supabase.rpc(SCHEMA_MAPPING.rpcs.setOwnAvatarPath, {
      p_avatar_path: null,
    });

    if (rpcError) {
      return {
        ok: false,
        error: formatAvatarStorageError(rpcError, 'save'),
        warning: null,
      };
    }

    if (currentPath && isValidAvatarPathForUser(currentPath, userId)) {
      const { error: removeError } = await supabase.storage
        .from(SCHEMA_MAPPING.storageBuckets.avatars)
        .remove([currentPath]);
      if (removeError) {
        return {
          ok: true,
          error: null,
          warning: 'Path foto profil telah dihapus, tetapi file lama gagal dihapus dari Storage.',
        };
      }
    }

    return { ok: true, error: null, warning: null };
  } catch (err) {
    return {
      ok: false,
      error: formatAvatarStorageError(err, 'delete'),
      warning: null,
    };
  }
}
