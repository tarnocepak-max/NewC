import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  buildUserThemeCacheKey,
  clearActiveUserHint,
  createThemeWriteGuard,
  fetchUserThemePreference,
  normalizeThemePreference,
  readCachedThemeForUser,
  readInitialBootTheme,
  saveUserThemePreference,
  writeActiveUserHint,
  writeCachedThemeForUser,
} from '../lib/themePreference';
import {
  ThemePreferenceContext,
  useOptionalThemePreference,
  type ThemePreference,
  type ThemePreferenceContextValue,
} from './ThemePreferenceCore';

export type { ThemePreference, ThemePreferenceContextValue };
export { useOptionalThemePreference };

export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, isPreviewMode } = useAuth();
  const userId = user?.id ?? null;

  const [theme, setThemeState] = useState<ThemePreference>(() => readInitialBootTheme());
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const userIdRef = useRef<string | null>(userId);
  const themeRef = useRef<ThemePreference>(theme);
  const writeGuardRef = useRef(createThemeWriteGuard());

  userIdRef.current = userId;
  themeRef.current = theme;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      writeGuardRef.current.invalidate();
    };
  }, []);

  // Sinkronisasi saat status autentikasi / identitas user berubah (login, logout, ganti akun)
  useEffect(() => {
    const guard = writeGuardRef.current;

    if (authLoading) {
      return;
    }

    if (!userId) {
      guard.invalidate();
      clearActiveUserHint();
      setThemeState('light');
      themeRef.current = 'light';
      setLoading(false);
      setSaving(false);
      setError(null);
      return;
    }

    // Ganti user: batalkan request lama, tandai user aktif, terapkan cache per-user (default light)
    const fetchVersion = guard.nextVersion();
    writeActiveUserHint(userId);
    const cached = readCachedThemeForUser(userId);
    const initialForUser: ThemePreference = cached ?? 'light';
    setThemeState(initialForUser);
    themeRef.current = initialForUser;
    setSaving(false);
    setError(null);

    if (isPreviewMode || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    void fetchUserThemePreference(userId).then((res) => {
      if (!mountedRef.current) return;
      if (userIdRef.current !== userId || !guard.isLatest(fetchVersion)) return;

      setLoading(false);
      if (res.error) {
        // Jangan menimpa cache lokal yang sudah ada bila gagal jaringan/migrasi,
        // tetapi tetap tampilkan pesan error yang jelas agar user tidak mengira sudah sinkron.
        setError(res.error);
        return;
      }

      if (res.found) {
        setThemeState(res.theme);
        themeRef.current = res.theme;
        writeCachedThemeForUser(userId, res.theme);
      } else if (!cached) {
        setThemeState('light');
        themeRef.current = 'light';
      }
    });
  }, [authLoading, isPreviewMode, userId]);

  // Sinkronisasi lintas tab hanya untuk key cache milik user aktif saat ini
  useEffect(() => {
    if (!userId || typeof window === 'undefined') return;
    const expectedKey = buildUserThemeCacheKey(userId);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== expectedKey || userIdRef.current !== userId) return;
      const synced = normalizeThemePreference(event.newValue);
      writeGuardRef.current.nextVersion();
      setThemeState(synced);
      themeRef.current = synced;
      setError(null);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [userId]);

  const applyTheme = useCallback(
    (nextInput: ThemePreference) => {
      const normalized = normalizeThemePreference(nextInput);
      const activeId = userIdRef.current;
      const version = writeGuardRef.current.nextVersion();

      // Terapkan secara optimistik agar UI responsif tanpa reload halaman
      setThemeState(normalized);
      themeRef.current = normalized;
      setError(null);

      if (activeId) {
        writeActiveUserHint(activeId);
        writeCachedThemeForUser(activeId, normalized);
      }

      if (!activeId || isPreviewMode || !isSupabaseConfigured) {
        setSaving(false);
        return;
      }

      setSaving(true);
      void saveUserThemePreference(activeId, normalized).then((res) => {
        if (!mountedRef.current) return;
        if (userIdRef.current !== activeId || !writeGuardRef.current.isLatest(version)) return;

        setSaving(false);
        if (!res.ok) {
          setError(res.error || 'Gagal menyimpan preferensi tampilan.');
        }
      });
    },
    [isPreviewMode],
  );

  const toggleTheme = useCallback(() => {
    applyTheme(themeRef.current === 'dark' ? 'light' : 'dark');
  }, [applyTheme]);

  const value = useMemo<ThemePreferenceContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      loading,
      saving,
      error,
      setTheme: applyTheme,
      toggleTheme,
    }),
    [theme, loading, saving, error, applyTheme, toggleTheme],
  );

  return (
    <ThemePreferenceContext.Provider value={value}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

const FALLBACK_CONTEXT_VALUE: ThemePreferenceContextValue = {
  theme: 'light',
  isDark: false,
  loading: false,
  saving: false,
  error: null,
  setTheme: () => {},
  toggleTheme: () => {},
};

export function useThemePreference(): ThemePreferenceContextValue {
  const ctx = useOptionalThemePreference();
  return ctx ?? FALLBACK_CONTEXT_VALUE;
}
