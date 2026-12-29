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
import { getTodayIsoWIB } from '../lib/date';
import { hasAttendanceExemptAck, saveAttendanceExemptAck } from '../lib/attendanceGate';
import {
  clockInAttendance,
  clockOutAttendance,
  fetchMyTodayApprovedLeave,
  fetchMyTodayAttendance,
  insertInstallerLocation,
  retrySyncNow,
  setActiveQueueUserId,
  subscribeSyncQueue,
} from '../lib/installerOps';
import type { AttendanceRecord, GeoFix, LeaveRecord, SyncQueueSnapshot } from '../types/app';

export type AttendanceGateStatus = 'checking' | 'error' | 'exempt' | 'required' | 'passed';

const LOCATION_INTERVAL_MS = 120_000; // 2 menit
const AUTO_SYNC_INTERVAL_MS = 45_000;

interface InstallerRuntimeValue {
  attendance: AttendanceRecord | null;
  attendanceLoading: boolean;
  attendanceError: string | null;
  attendanceChecked: boolean;
  gateWorkDate: string;
  todayApprovedLeave: LeaveRecord | null;
  gateCheckError: string | null;
  gateStatus: AttendanceGateStatus;
  isClockedIn: boolean;
  isClockedOut: boolean;
  isOnline: boolean;
  lastLocationSentAt: string | null;
  lastLocationError: string | null;
  syncSnapshot: SyncQueueSnapshot;
  pendingCount: number;
  refreshAttendance: () => Promise<void>;
  acknowledgeLeaveExempt: () => void;
  clockIn: (
    selfieBlob: Blob,
    fix: GeoFix,
    address?: string | null,
  ) => Promise<{ ok: boolean; error: string | null; alreadySaved?: boolean }>;
  clockOut: (
    selfieBlob: Blob,
    fix: GeoFix,
    address?: string | null,
  ) => Promise<{ ok: boolean; error: string | null; alreadySaved?: boolean }>;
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
  const [attendanceChecked, setAttendanceChecked] = useState(false);
  const [gateWorkDate, setGateWorkDate] = useState<string>(() => getTodayIsoWIB());
  const [todayApprovedLeave, setTodayApprovedLeave] = useState<LeaveRecord | null>(null);
  const [gateCheckError, setGateCheckError] = useState<string | null>(null);
  const [exemptAcked, setExemptAcked] = useState(false);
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
  const checkSeqRef = useRef(0);
  const checkedUserIdRef = useRef<string | null>(null);
  const gateWorkDateRef = useRef<string>(gateWorkDate);
  const clockInBusyRef = useRef(false);
  const clockOutBusyRef = useRef(false);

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

  // Ikat antrean offline IndexedDB ke akun aktif (jangan hapus saat logout)
  useEffect(() => {
    setActiveQueueUserId(isActiveInstaller ? user?.id ?? null : null);
  }, [isActiveInstaller, user?.id]);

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
    if (!isActiveInstaller || !isOnline || pendingCount === 0 || !user?.id) return;

    void retrySyncNow(user.id);
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void retrySyncNow(user.id);
      }
    }, AUTO_SYNC_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isActiveInstaller, isOnline, pendingCount, user?.id]);

  // Ambil absensi dan cuti approved hari ini (WIB) untuk pengguna aktif
  const refreshAttendance = useCallback(async () => {
    const todayIso = getTodayIsoWIB();
    gateWorkDateRef.current = todayIso;
    setGateWorkDate(todayIso);

    if (!user || !isActiveUser) {
      checkSeqRef.current += 1;
      checkedUserIdRef.current = null;
      setAttendance(null);
      setAttendanceError(null);
      setTodayApprovedLeave(null);
      setGateCheckError(null);
      setExemptAcked(false);
      setAttendanceChecked(true);
      setAttendanceLoading(false);
      return;
    }

    const seq = ++checkSeqRef.current;
    setAttendanceLoading(true);
    setGateCheckError(null);

    try {
      const [attRes, leaveRes] = await Promise.all([
        fetchMyTodayAttendance(user.id),
        fetchMyTodayApprovedLeave(user.id, todayIso),
      ]);

      if (seq !== checkSeqRef.current) return;

      const combinedError = attRes.error || leaveRes.error;
      if (combinedError) {
        setAttendance(attRes.error ? null : attRes.record);
        setTodayApprovedLeave(leaveRes.error ? null : leaveRes.leave);
        setAttendanceError(attRes.error);
        setGateCheckError(combinedError);
        setExemptAcked(false);
      } else {
        setAttendance(attRes.record);
        setAttendanceError(null);
        setTodayApprovedLeave(leaveRes.leave);
        setGateCheckError(null);
        // Status cuti tetap selalu dicek ulang ke server; kunci sessionStorage hanya melewati kartu jika masih approved
        setExemptAcked(leaveRes.leave ? hasAttendanceExemptAck(user.id, todayIso) : false);
      }
    } catch (err) {
      if (seq !== checkSeqRef.current) return;
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memeriksa status absensi dan cuti. Periksa koneksi jaringan Anda.';
      setAttendanceError(msg);
      setGateCheckError(msg);
      setExemptAcked(false);
    } finally {
      if (seq === checkSeqRef.current) {
        checkedUserIdRef.current = user.id;
        setAttendanceChecked(true);
        setAttendanceLoading(false);
      }
    }
  }, [isActiveUser, user]);

  useEffect(() => {
    if (!user || !isActiveUser) {
      checkSeqRef.current += 1;
      checkedUserIdRef.current = null;
      setAttendance(null);
      setAttendanceError(null);
      setTodayApprovedLeave(null);
      setGateCheckError(null);
      setExemptAcked(false);
      setAttendanceChecked(!isActiveUser);
      setAttendanceLoading(false);
      setLastLocationSentAt(null);
      setLastLocationError(null);
      return;
    }
    if (checkedUserIdRef.current === user.id) {
      return;
    }
    setAttendanceChecked(false);
    setExemptAcked(false);
    void refreshAttendance();
  }, [isActiveUser, refreshAttendance, user?.id]);

  // Pantau pergantian hari WIB (00.00) saat aplikasi dibiarkan terbuka
  useEffect(() => {
    if (!user || !isActiveUser) return;

    const checkDayRollover = () => {
      const currentTodayIso = getTodayIsoWIB();
      if (currentTodayIso === gateWorkDateRef.current) return;
      gateWorkDateRef.current = currentTodayIso;
      checkedUserIdRef.current = null;
      setGateWorkDate(currentTodayIso);
      setAttendance(null);
      setAttendanceError(null);
      setTodayApprovedLeave(null);
      setGateCheckError(null);
      setExemptAcked(false);
      setAttendanceChecked(false);
      void refreshAttendance();
    };

    const timer = window.setInterval(checkDayRollover, 60_000);
    const onFocus = () => checkDayRollover();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkDayRollover();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isActiveUser, refreshAttendance, user]);

  const acknowledgeLeaveExempt = useCallback(() => {
    if (!user || !todayApprovedLeave) return;
    const todayIso = getTodayIsoWIB();
    gateWorkDateRef.current = todayIso;
    setGateWorkDate(todayIso);
    saveAttendanceExemptAck(user.id, todayIso);
    setExemptAcked(true);
  }, [todayApprovedLeave, user]);

  const isClockedIn = Boolean(attendance && !attendance.outAt);
  const isClockedOut = Boolean(attendance && attendance.outAt);

  const gateStatus: AttendanceGateStatus = useMemo(() => {
    if (!isActiveUser) return 'passed';
    if (!attendanceChecked || (attendanceLoading && !gateCheckError && !attendance?.inAt)) {
      return 'checking';
    }
    if (gateCheckError) return 'error';
    if (attendance?.inAt) return 'passed';
    if (todayApprovedLeave) {
      return exemptAcked ? 'passed' : 'exempt';
    }
    return 'required';
  }, [
    attendance?.inAt,
    attendanceChecked,
    attendanceLoading,
    exemptAcked,
    gateCheckError,
    isActiveUser,
    todayApprovedLeave,
  ]);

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
    async (selfieBlob: Blob, fix: GeoFix, address?: string | null) => {
      if (!user || !isActiveUser) {
        return { ok: false, error: 'Supabase belum aktif atau sesi tidak valid.' };
      }
      if (clockInBusyRef.current) {
        return { ok: false, error: 'Absen masuk sedang diproses. Mohon tunggu sebentar.' };
      }
      clockInBusyRef.current = true;
      try {
        const res = await clockInAttendance({
          staffId: user.id,
          fix,
          selfieBlob,
          address,
        });
        if (res.ok && res.record) {
          setAttendance(res.record);
          setAttendanceError(null);
          setGateCheckError(null);
          setAttendanceChecked(true);
        }
        return { ok: res.ok, error: res.error, alreadySaved: res.alreadySaved };
      } finally {
        clockInBusyRef.current = false;
      }
    },
    [isActiveUser, user],
  );

  const clockOut = useCallback(
    async (selfieBlob: Blob, fix: GeoFix, address?: string | null) => {
      if (!user || !isActiveUser) {
        return { ok: false, error: 'Supabase belum aktif atau sesi tidak valid.' };
      }
      if (clockOutBusyRef.current) {
        return { ok: false, error: 'Absen pulang sedang diproses. Mohon tunggu sebentar.' };
      }
      clockOutBusyRef.current = true;
      try {
        const res = await clockOutAttendance(user.id, { selfieBlob, fix, address });
        if (res.ok && res.outAt) {
          setAttendance((prev) =>
            prev
              ? {
                  ...prev,
                  outAt: res.outAt,
                  outLat: res.outLat ?? prev.outLat ?? null,
                  outLng: res.outLng ?? prev.outLng ?? null,
                  outSelfiePath: res.outSelfiePath ?? prev.outSelfiePath ?? null,
                  outAddress: res.outAddress ?? prev.outAddress ?? null,
                }
              : prev,
          );
          setAttendanceError(null);
        }
        return { ok: res.ok, error: res.error, alreadySaved: res.alreadySaved };
      } finally {
        clockOutBusyRef.current = false;
      }
    },
    [isActiveUser, user],
  );

  const triggerSync = useCallback(async () => {
    await retrySyncNow(isActiveInstaller ? user?.id ?? null : null);
  }, [isActiveInstaller, user?.id]);

  const value = useMemo<InstallerRuntimeValue>(
    () => ({
      attendance,
      attendanceLoading,
      attendanceError,
      attendanceChecked,
      gateWorkDate,
      todayApprovedLeave,
      gateCheckError,
      gateStatus,
      isClockedIn,
      isClockedOut,
      isOnline,
      lastLocationSentAt,
      lastLocationError,
      syncSnapshot,
      pendingCount,
      refreshAttendance,
      acknowledgeLeaveExempt,
      clockIn,
      clockOut,
      triggerSync,
    }),
    [
      attendance,
      attendanceLoading,
      attendanceError,
      attendanceChecked,
      gateWorkDate,
      todayApprovedLeave,
      gateCheckError,
      gateStatus,
      isClockedIn,
      isClockedOut,
      isOnline,
      lastLocationSentAt,
      lastLocationError,
      syncSnapshot,
      pendingCount,
      refreshAttendance,
      acknowledgeLeaveExempt,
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
