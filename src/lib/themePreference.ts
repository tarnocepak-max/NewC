import { SCHEMA_MAPPING } from './schema';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type { ThemePreference } from '../context/ThemePreferenceCore';

export type { ThemePreference };

export const THEME_PREF_CACHE_PREFIX = 'mj-theme-pref:';
export const THEME_ACTIVE_USER_KEY = 'mj-theme-active-user';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === 'dark' ? 'dark' : 'light';
}

export function buildUserThemeCacheKey(userId: string): string {
  return `${THEME_PREF_CACHE_PREFIX}${userId}`;
}

export function readCachedThemeForUser(
  userId: string | null | undefined,
  storage: StorageLike | null = getBrowserStorage(),
): ThemePreference | null {
  if (!userId || !storage) return null;
  try {
    const raw = storage.getItem(buildUserThemeCacheKey(userId));
    if (raw === 'light' || raw === 'dark') return raw;
    return null;
  } catch {
    return null;
  }
}

export function writeCachedThemeForUser(
  userId: string | null | undefined,
  theme: ThemePreference,
  storage: StorageLike | null = getBrowserStorage(),
): void {
  if (!userId || !storage) return;
  try {
    storage.setItem(buildUserThemeCacheKey(userId), normalizeThemePreference(theme));
  } catch {
    // Abaikan bila penyimpanan lokal diblokir atau kuota penuh
  }
}

export function readActiveUserHint(
  storage: StorageLike | null = getBrowserStorage(),
): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(THEME_ACTIVE_USER_KEY)?.trim();
    return raw ? raw : null;
  } catch {
    return null;
  }
}

export function writeActiveUserHint(
  userId: string | null | undefined,
  storage: StorageLike | null = getBrowserStorage(),
): void {
  if (!storage) return;
  try {
    if (!userId) {
      storage.removeItem(THEME_ACTIVE_USER_KEY);
      return;
    }
    storage.setItem(THEME_ACTIVE_USER_KEY, userId);
  } catch {
    // Abaikan bila penyimpanan lokal diblokir
  }
}

export function clearActiveUserHint(
  storage: StorageLike | null = getBrowserStorage(),
): void {
  writeActiveUserHint(null, storage);
}

/**
 * Mengambil tema awal saat boot aplikasi (sebelum verifikasi auth selesai)
 * hanya dari cache per-user milik user terakhir yang aktif di perangkat ini.
 * Jika tidak ada hint user aktif atau cache tidak ditemukan, default ke 'light'.
 */
export function readInitialBootTheme(
  storage: StorageLike | null = getBrowserStorage(),
): ThemePreference {
  const activeUserId = readActiveUserHint(storage);
  if (!activeUserId) return 'light';
  return readCachedThemeForUser(activeUserId, storage) ?? 'light';
}

export interface ThemeWriteGuard {
  nextVersion: () => number;
  isLatest: (version: number) => boolean;
  invalidate: () => number;
  getCurrent: () => number;
}

/**
 * Guard urutan monoton untuk mencegah pembacaan atau penulisan lama
 * menimpa preferensi terbaru saat pengguna menekan toggle dengan cepat
 * atau berpindah akun.
 */
export function createThemeWriteGuard(): ThemeWriteGuard {
  let version = 0;
  return {
    nextVersion: () => {
      version += 1;
      return version;
    },
    isLatest: (candidate: number) => candidate === version,
    invalidate: () => {
      version += 1;
      return version;
    },
    getCurrent: () => version,
  };
}

interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
}

export function isMissingUserPreferencesTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as SupabaseErrorLike;
  const code = (err.code || '').toUpperCase();
  if (code === '42P01' || code === 'PGRST205') return true;
  const text = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    text.includes('user_preferences') &&
    (text.includes('does not exist') ||
      text.includes('could not find the table') ||
      text.includes('schema cache'))
  );
}

export interface FetchThemePreferenceResult {
  theme: ThemePreference;
  found: boolean;
  missingTable: boolean;
  error: string | null;
}

export async function fetchUserThemePreference(
  userId: string,
): Promise<FetchThemePreferenceResult> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { theme: 'light', found: false, missingTable: false, error: null };
  }

  try {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.userPreferencesTable)
      .select('theme_preference')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      const missingTable = isMissingUserPreferencesTableError(error);
      return {
        theme: 'light',
        found: false,
        missingTable,
        error: missingTable
          ? 'Tabel user_preferences belum tersedia di Supabase. Jalankan migrasi terlebih dahulu.'
          : error.message || 'Gagal memuat preferensi tampilan.',
      };
    }

    if (!data) {
      return { theme: 'light', found: false, missingTable: false, error: null };
    }

    return {
      theme: normalizeThemePreference((data as { theme_preference?: unknown }).theme_preference),
      found: true,
      missingTable: false,
      error: null,
    };
  } catch (err) {
    const missingTable = isMissingUserPreferencesTableError(err);
    return {
      theme: 'light',
      found: false,
      missingTable,
      error: missingTable
        ? 'Tabel user_preferences belum tersedia di Supabase. Jalankan migrasi terlebih dahulu.'
        : err instanceof Error
          ? err.message
          : 'Gagal memuat preferensi tampilan.',
    };
  }
}

export interface SaveThemePreferenceResult {
  ok: boolean;
  missingTable: boolean;
  error: string | null;
}

export async function saveUserThemePreference(
  userId: string,
  theme: ThemePreference,
): Promise<SaveThemePreferenceResult> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { ok: true, missingTable: false, error: null };
  }

  const normalized = normalizeThemePreference(theme);
  try {
    const { error } = await supabase
      .from(SCHEMA_MAPPING.userPreferencesTable)
      .upsert(
        {
          user_id: userId,
          theme_preference: normalized,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );

    if (error) {
      const missingTable = isMissingUserPreferencesTableError(error);
      return {
        ok: false,
        missingTable,
        error: missingTable
          ? 'Gagal menyimpan ke server: tabel user_preferences belum tersedia di Supabase. Jalankan migrasi terlebih dahulu.'
          : error.message || 'Gagal menyimpan preferensi tampilan.',
      };
    }

    return { ok: true, missingTable: false, error: null };
  } catch (err) {
    const missingTable = isMissingUserPreferencesTableError(err);
    return {
      ok: false,
      missingTable,
      error: missingTable
        ? 'Gagal menyimpan ke server: tabel user_preferences belum tersedia di Supabase. Jalankan migrasi terlebih dahulu.'
        : err instanceof Error
          ? err.message
          : 'Gagal menyimpan preferensi tampilan.',
    };
  }
}
