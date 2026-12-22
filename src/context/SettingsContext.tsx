import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { SCHEMA_MAPPING } from '../lib/schema';
import {
  buildDefaultFullSettings,
  fetchFullAppSettings,
} from '../lib/settingsOps';
import {
  loadLocalSoundOverride,
  saveLocalSoundOverride,
} from '../lib/sound';
import type { FullAppSettings, NotificationSoundSettings } from '../types/app';

interface SettingsContextValue {
  settings: FullAppSettings;
  effectiveSound: NotificationSoundSettings;
  loading: boolean;
  error: string | null;
  refreshSettings: () => Promise<void>;
  patchSettingsLocal: (partial: Partial<FullAppSettings>) => void;
  setLocalSoundOverride: (pref: NotificationSoundSettings | null) => void;
  hasLocalSoundOverride: boolean;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user, isPreviewMode } = useAuth();
  const [settings, setSettings] = useState<FullAppSettings>(() => buildDefaultFullSettings());
  const [localSound, setLocalSound] = useState<Partial<NotificationSoundSettings> | null>(() =>
    loadLocalSoundOverride(),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canLoad = Boolean(isSupabaseConfigured && !isPreviewMode && user && user.active);

  const refreshSettings = useCallback(async () => {
    if (!canLoad) return;
    setLoading(true);
    const res = await fetchFullAppSettings();
    setSettings(res.settings);
    setError(res.error);
    setLoading(false);
  }, [canLoad]);

  useEffect(() => {
    if (!canLoad) {
      setSettings(buildDefaultFullSettings());
      setError(null);
      return;
    }
    void refreshSettings();
  }, [canLoad, refreshSettings]);

  // Subscribe ke perubahan tabel settings melalui Supabase Realtime agar menu/kolom/email/suara langsung sinkron
  useEffect(() => {
    if (!canLoad) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('morajaws-settings-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: SCHEMA_MAPPING.settingsTable },
        () => {
          void refreshSettings();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [canLoad, refreshSettings]);

  const patchSettingsLocal = useCallback((partial: Partial<FullAppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const setLocalSoundOverride = useCallback((pref: NotificationSoundSettings | null) => {
    saveLocalSoundOverride(pref);
    setLocalSound(pref);
  }, []);

  const effectiveSound = useMemo<NotificationSoundSettings>(() => {
    return {
      enabled:
        typeof localSound?.enabled === 'boolean'
          ? localSound.enabled
          : settings.notificationSound.enabled,
      preset: localSound?.preset ?? settings.notificationSound.preset,
      volume:
        typeof localSound?.volume === 'number'
          ? localSound.volume
          : settings.notificationSound.volume,
    };
  }, [localSound, settings.notificationSound]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      effectiveSound,
      loading,
      error,
      refreshSettings,
      patchSettingsLocal,
      setLocalSoundOverride,
      hasLocalSoundOverride: Boolean(localSound),
    }),
    [
      settings,
      effectiveSound,
      loading,
      error,
      refreshSettings,
      patchSettingsLocal,
      setLocalSoundOverride,
      localSound,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings harus digunakan di dalam SettingsProvider.');
  }
  return ctx;
}
