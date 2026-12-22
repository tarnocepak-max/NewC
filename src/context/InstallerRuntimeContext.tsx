import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { getHighAccuracyPosition } from '../lib/geo';
import {
  clockInAttendance,
  clockOutAttendance,
  fetchMyTodayAttendance,
  insertInstallerLocation,
  retrySyncNow,
  subscribeSyncQueue,
} from '../lib/installerOps';
import type { AttendanceRecord, GeoFix, SyncQueueSnapshot } from '../types/app';

const LOCATION_INTERVAL_MS = 120_000; // 2 menit
const AUTO_SYNC_INTERVAL_MS = 45_000;

interface InstallerRuntimeValue {
  attendance: AttendanceRecord | null;
  attendanceLoading: boolean;
  attendanceError: string | null;
  isClockedIn: boolean;
  isClockedOut: boolean;
  isOnline: boolean;
  lastLocationSentAt: string | null;
  lastLocationError: string | null;
  syncSnapshot: SyncQueueSnapshot;
  pendingCount: number;
  refreshAttendance: () => Promise<void>;
  clockIn: (selfieBlob: Blob, fix: GeoFix) => Promise<{ ok: boolean; error: string | null }>;
  clockOut: (selfieBlob: Blob, fix: GeoFix) => Promise<{ ok: boolean; error: string | null }>;
  triggerSync: () => Promise<void>;
}

const EMPTY_SYNC: SyncQueueSnapshot = {
  uploads: [],
  reports: [],
  syncing: false,
  lastSyncAt: null,
  lastError: null,
};

const InstallerRuntimeContext = createContext<InstallerRuntimeValue | null>(null);

export function InstallerRuntimeProvider({ children }: { children: ReactNode }) {
  const { user, isPreviewMode } = useAuth();
  const isActiveUser = Boolean(
    user && user.active && !user.mustChangePassword && !isPreviewMode && isSupabaseConfigured,
  );
  const isActiveInstaller = Boolean(isActiveUser && user?.role === 'installer');

  const [attendance, setAttendance] = useState<AttendanceRecord | null>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isVisible, setIsVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );
  const [lastLocationSentAt, setLastLocationSentAt] = useState<string | null>(null);
  const [lastLocationError, setLastLocationError] = useState<string | null>(null);
  const [syncSnapshot, setSyncSnapshot] = useState<SyncQueueSnapshot>(EMPTY_SYNC);

  const locationSendingRef = useRef(false);

  // Monitor status online/offline dan visibility tab
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void retrySyncNow();
    };
    const onOffline = () => setIsOnline(false);
    const onVisibility = () => {
      setIsVisible(document.visibilityState === 'visible');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Subscribe ke IndexedDB offline queue
  useEffect(() => {
    const unsubscribe = subscribeSyncQueue((snap) => {
      setSyncSnapshot(snap);
    });
    return unsubscribe;
  }, []);

  // Auto-sync antrean saat online
  const pendingCount = syncSnapshot.uploads.length + syncSnapshot.reports.length;
  useEffect(() => {
    if (!isActiveInstaller || !isOnline || pendingCount === 0) return;

    void retrySyncNow();
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void retrySyncNow();
      }
    }, AUTO_SYNC_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isActiveInstaller, isOnline, pendingCount]);

  // Ambil absensi hari ini (WIB) untuk pengguna aktif
  const refreshAttendance = useCallback(async () => {
    if (!user || !isActiveUser) {
      setAttendance(null);
      setAttendanceError(null);
      return;
    }
    setAttendanceLoading(true);
    const res = await fetchMyTodayAttendance(user.id);
    setAttendance(res.record);
    setAttendanceError(res.error);
    setAttendanceLoading(false);
  }, [isActiveUser, user]);

  useEffect(() => {
    if (!user || !isActiveUser) {
      setAttendance(null);
      setAttendanceError(null);
      setLastLocationSentAt(null);
      setLastLocationError(null);
      return;
    }
    void refreshAttendance();
  }, [isActiveUser, refreshAttendance, user]);

  const isClockedIn = Boolean(attendance && !attendance.outAt);
  const isClockedOut = Boolean(attendance && attendance.outAt);

  // Kirim posisi ke installer_locations tiap 2 menit hanya saat:
  // (1) user installer aktif, (2) baris attendance ada & out_at null, (3) tab aplikasi terbuka
  useEffect(() => {
    if (!isActiveInstaller || !isClockedIn || !isVisible || !isOnline) {
      return;
    }

    let cancelled = false;

    const sendCurrentLocation = async () => {
      if (cancelled || locationSendingRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      locationSendingRef.current = true;
      try {
        const fix = await getHighAccuracyPosition(15000);
        if (cancelled) return;
        const res = await insertInstallerLocation(fix, user?.id);
        if (cancelled) return;
        if (res.ok) {
          setLastLocationSentAt(new Date().toISOString());
          setLastLocationError(null);
        } else {
          setLastLocationError(res.error);
        }
      } catch (err) {
        if (!cancelled) {
          setLastLocationError(err instanceof Error ? err.message : 'Gagal membaca GPS.');
        }
      } finally {
        locationSendingRef.current = false;
      }
    };

    void sendCurrentLocation();
    const timer = window.setInterval(() => {
      void sendCurrentLocation();
    }, LOCATION_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isActiveInstaller, isClockedIn, isOnline, isVisible]);

  const clockIn = useCallback(
    async (selfieBlob: Blob, fix: GeoFix) => {
      if (!user || !isActiveUser) {
        return { ok: false, error: 'Supabase belum aktif atau sesi tidak valid.' };
      }
      const res = await clockInAttendance({
        staffId: user.id,
        fix,
        selfieBlob,
      });
      if (res.ok && res.record) {
        setAttendance(res.record);
        setAttendanceError(null);
      }
      return { ok: res.ok, error: res.error };
    },
    [isActiveUser, user],
  );

  const clockOut = useCallback(
    async (selfieBlob: Blob, fix: GeoFix) => {
      if (!user || !isActiveUser) {
        return { ok: false, error: 'Supabase belum aktif atau sesi tidak valid.' };
      }
      const res = await clockOutAttendance(user.id, { selfieBlob, fix });
      if (res.ok && res.outAt) {
        setAttendance((prev) =>
          prev
            ? {
                ...prev,
                outAt: res.outAt,
                outLat: res.outLat ?? prev.outLat ?? null,
                outLng: res.outLng ?? prev.outLng ?? null,
                outSelfiePath: res.outSelfiePath ?? prev.outSelfiePath ?? null,
              }
            : prev,
        );
        setAttendanceError(null);
      }
      return { ok: res.ok, error: res.error };
    },
    [isActiveUser, user],
  );

  const triggerSync = useCallback(async () => {
    await retrySyncNow();
  }, []);

  const value = useMemo<InstallerRuntimeValue>(
    () => ({
      attendance,
      attendanceLoading,
      attendanceError,
      isClockedIn,
      isClockedOut,
      isOnline,
      lastLocationSentAt,
      lastLocationError,
      syncSnapshot,
      pendingCount,
      refreshAttendance,
      clockIn,
      clockOut,
      triggerSync,
    }),
    [
      attendance,
      attendanceLoading,
      attendanceError,
      isClockedIn,
      isClockedOut,
      isOnline,
      lastLocationSentAt,
      lastLocationError,
      syncSnapshot,
      pendingCount,
      refreshAttendance,
      clockIn,
      clockOut,
      triggerSync,
    ],
  );

  return (
    <InstallerRuntimeContext.Provider value={value}>
      {children}
    </InstallerRuntimeContext.Provider>
  );
}

export function useInstallerRuntime(): InstallerRuntimeValue {
  const ctx = useContext(InstallerRuntimeContext);
  if (!ctx) {
    throw new Error('useInstallerRuntime harus digunakan di dalam InstallerRuntimeProvider.');
  }
  return ctx;
}
