import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { SCHEMA_MAPPING } from '../lib/schema';
import { getMsUntilNextMidnightWIB, getTodayIsoWIB } from '../lib/date';
import {
  ACTIVE_REVISION_STATUSES,
  ASSIGN_EXCLUDED_STATUSES,
  INSTALLER_TODAY_EXCLUDED_STATUSES,
} from '../lib/woStatus';
import {
  fetchVerificationSummary,
  subscribeVerificationRefresh,
} from '../lib/verificationOps';
import {
  fetchUnreadChatTotal,
  subscribeChatUnreadRefresh,
} from '../lib/chatOps';
import type { AppRole } from '../types/app';

export interface BadgeCounts {
  verifikasi: number;
  livechat: number;
  assign: number;
  tugas: number;
  chat: number;
}

export const EMPTY_BADGE_COUNTS: BadgeCounts = {
  verifikasi: 0,
  livechat: 0,
  assign: 0,
  tugas: 0,
  chat: 0,
};

export function getBadgeCountForMenu(
  role: AppRole,
  menuId: string,
  counts: BadgeCounts,
): number {
  if (role === 'superadmin') {
    if (menuId === 'verifikasi') return counts.verifikasi;
    if (menuId === 'livechat') return counts.livechat;
    return 0;
  }
  if (role === 'dispatch') {
    if (menuId === 'verifikasi') return counts.verifikasi;
    if (menuId === 'livechat') return counts.livechat;
    return 0;
  }
  if (role === 'leader') {
    if (menuId === 'assign') return counts.assign;
    if (menuId === 'livechat') return counts.livechat;
    return 0;
  }
  if (role === 'installer') {
    if (menuId === 'tugas_saya') return counts.tugas;
    if (menuId === 'livechat') return counts.chat;
    return 0;
  }
  return 0;
}

function getRealtimeTablesForRole(role: AppRole | null): string[] {
  if (role === 'superadmin') {
    return [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.reportsTable,
      SCHEMA_MAPPING.verificationsTable,
      SCHEMA_MAPPING.detailTables.messages,
      SCHEMA_MAPPING.messageReadsTable,
    ];
  }
  if (role === 'installer') {
    return [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.detailTables.messages,
      SCHEMA_MAPPING.messageReadsTable,
    ];
  }
  if (role === 'dispatch') {
    return [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.reportsTable,
      SCHEMA_MAPPING.verificationsTable,
      SCHEMA_MAPPING.detailTables.messages,
      SCHEMA_MAPPING.messageReadsTable,
    ];
  }
  if (role === 'leader') {
    return [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.detailTables.messages,
      SCHEMA_MAPPING.messageReadsTable,
    ];
  }
  return [];
}

function toSafeCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.floor(parsed));
    }
  }
  return 0;
}

// Unread count now reuses fetchUnreadChatTotal(user) directly as the single
// source of truth so ALL unread messages (no today-only filter) match LiveChatPage.

async function fetchWaitingVerificationCount(
  warnedMissingRpcRef: { current: boolean },
): Promise<number> {
  // SUMBER DATA TUNGGAL: sama persis dengan KPI "Menunggu Verifikasi" dan antrean halaman Verifikasi
  // (RPC get_verification_summary -> view v_pending_verification_wos, tanpa filter tanggal).
  const res = await fetchVerificationSummary();
  if (res.state !== 'ready') {
    if (!warnedMissingRpcRef.current) {
      warnedMissingRpcRef.current = true;
      console.warn('[useBadgeCounts] Ringkasan verifikasi gagal:', res.message);
    }
    return 0;
  }
  return toSafeCount(res.counts.total);
}

async function fetchLeaderAssignTodayCount(): Promise<number> {
  const supabase = getSupabaseClient();
  if (!supabase) return 0;
  const cols = SCHEMA_MAPPING.woColumns;
  const todayIso = getTodayIsoWIB();
  const excludedList = `(${ASSIGN_EXCLUDED_STATUSES.join(',')})`;

  const runQuery = async (usePlainDate: boolean) => {
    let query = supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select(cols.id, { count: 'exact', head: true })
      .is('deleted_at', null)
      .is(cols.installerId, null)
      .not(cols.status, 'in', excludedList);

    if (usePlainDate) {
      query = query.eq(cols.scheduledAt, todayIso);
    } else {
      query = query
        .gte(cols.scheduledAt, `${todayIso}T00:00:00+07:00`)
        .lte(cols.scheduledAt, `${todayIso}T23:59:59.999+07:00`);
    }

    return query;
  };

  let res = await runQuery(false);
  if (res.error && /invalid input syntax for type date/i.test(res.error.message)) {
    res = await runQuery(true);
  }

  if (res.error) {
    console.warn('[useBadgeCounts] Gagal menghitung WO unassigned hari ini:', res.error.message);
    return 0;
  }
  return toSafeCount(res.count);
}

async function fetchInstallerTugasCount(installerId: string): Promise<number> {
  const supabase = getSupabaseClient();
  if (!supabase || !installerId) return 0;
  const cols = SCHEMA_MAPPING.woColumns;
  const todayIso = getTodayIsoWIB();
  const excludedTodayList = `(${INSTALLER_TODAY_EXCLUDED_STATUSES.join(',')})`;

  const runTodayQuery = async (usePlainDate: boolean) => {
    let query = supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select(cols.id, { count: 'exact', head: true })
      .eq(cols.installerId, installerId)
      .is('deleted_at', null)
      .not(cols.status, 'in', excludedTodayList);

    if (usePlainDate) {
      query = query.eq(cols.scheduledAt, todayIso);
    } else {
      query = query
        .gte(cols.scheduledAt, `${todayIso}T00:00:00+07:00`)
        .lte(cols.scheduledAt, `${todayIso}T23:59:59.999+07:00`);
    }

    return query;
  };

  const todayPromise = (async () => {
    let res = await runTodayQuery(false);
    if (res.error && /invalid input syntax for type date/i.test(res.error.message)) {
      res = await runTodayQuery(true);
    }
    return res;
  })();

  const revisionPromise = supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select(cols.id, { count: 'exact', head: true })
    .eq(cols.installerId, installerId)
    .is('deleted_at', null)
    .in(cols.status, ACTIVE_REVISION_STATUSES);

  const [todayRes, revisionRes] = await Promise.all([todayPromise, revisionPromise]);

  if (todayRes.error) {
    console.warn('[useBadgeCounts] Gagal menghitung tugas hari ini:', todayRes.error.message);
  }
  if (revisionRes.error) {
    console.warn('[useBadgeCounts] Gagal menghitung tugas revisi:', revisionRes.error.message);
  }

  return toSafeCount(todayRes.count) + toSafeCount(revisionRes.count);
}

/**
 * Mengambil dan memperbarui badge angka menu secara realtime.
 * - Verifikasi: sumber data tunggal RPC get_verification_summary() (waiting),
 *   sama persis dengan dot neon, KPI "Menunggu Verifikasi", dan antrean default halaman Verifikasi.
 * - LiveChat/Chat: satu sumber data `fetchUnreadChatTotal(user)` (SEMUA pesan belum dibaca
 *   lintas tanggal, tanpa filter hari ini, mengikuti RLS & scope role, tanpa pesan sendiri).
 * - Assign: count exact WO unassigned terjadwal hari ini WIB (tunduk RLS leader).
 * - Tugas: count exact WO installer hari ini WIB belum selesai + revisi lintas tanggal.
 * - Reset otomatis tepat pukul 00:00 WIB & saat aplikasi kembali aktif (visibilitychange/focus).
 */
export function useBadgeCounts(role: AppRole | null | undefined): BadgeCounts {
  const { user, isPreviewMode, isConfigured } = useAuth();
  const [counts, setCounts] = useState<BadgeCounts>(EMPTY_BADGE_COUNTS);
  const requestIdRef = useRef(0);
  const warnedVerifyRpcRef = useRef(false);

  const userId = user?.id ?? null;
  const activeRole = role ?? null;
  const canQuery = Boolean(
    isConfigured &&
      isSupabaseConfigured &&
      !isPreviewMode &&
      userId &&
      user &&
      (activeRole === 'superadmin' ||
        activeRole === 'dispatch' ||
        activeRole === 'leader' ||
        activeRole === 'installer'),
  );

  const refresh = useCallback(async () => {
    if (!canQuery || !userId || !activeRole || !user) {
      setCounts(EMPTY_BADGE_COUNTS);
      return;
    }

    const reqId = ++requestIdRef.current;

    if (activeRole === 'superadmin' || activeRole === 'dispatch') {
      const [verifikasi, livechat] = await Promise.all([
        fetchWaitingVerificationCount(warnedVerifyRpcRef),
        fetchUnreadChatTotal(user),
      ]);
      if (requestIdRef.current !== reqId) return;
      setCounts({ ...EMPTY_BADGE_COUNTS, verifikasi, livechat });
      return;
    }

    if (activeRole === 'leader') {
      const [assign, livechat] = await Promise.all([
        fetchLeaderAssignTodayCount(),
        fetchUnreadChatTotal(user),
      ]);
      if (requestIdRef.current !== reqId) return;
      setCounts({ ...EMPTY_BADGE_COUNTS, assign, livechat });
      return;
    }

    if (activeRole === 'installer') {
      const [tugas, chat] = await Promise.all([
        fetchInstallerTugasCount(userId),
        fetchUnreadChatTotal(user),
      ]);
      if (requestIdRef.current !== reqId) return;
      setCounts({ ...EMPTY_BADGE_COUNTS, tugas, chat });
      return;
    }

    if (requestIdRef.current !== reqId) return;
    setCounts(EMPTY_BADGE_COUNTS);
  }, [activeRole, canQuery, user, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  // Reset filter tanggal harian otomatis pukul 00:00 WIB untuk semua peran aktif
  useEffect(() => {
    if (!canQuery) return;
    let timeoutId: number | null = null;
    const scheduleNext = () => {
      timeoutId = window.setTimeout(() => {
        void refresh();
        scheduleNext();
      }, getMsUntilNextMidnightWIB());
    };
    scheduleNext();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [canQuery, refresh]);

  // Hitung ulang saat tab/aplikasi kembali aktif (mengantisipasi timer berhenti di latar belakang)
  useEffect(() => {
    if (!canQuery || typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    const handleFocus = () => {
      void refresh();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [canQuery, refresh]);

  // Sinkronisasi langsung ketika halaman Verifikasi menekan "Muat Ulang" atau menyimpan verifikasi
  useEffect(() => {
    if (!canQuery || (activeRole !== 'superadmin' && activeRole !== 'dispatch')) return;
    return subscribeVerificationRefresh(() => {
      void refresh();
    });
  }, [activeRole, canQuery, refresh]);

  // Sinkronisasi langsung ketika percakapan LiveChat ditandai sudah dibaca
  useEffect(() => {
    if (!canQuery) return;
    return subscribeChatUnreadRefresh(() => {
      void refresh();
    });
  }, [canQuery, refresh]);

  // Langganan Supabase Realtime dengan debounce & unsubscribe bersih
  useEffect(() => {
    if (!canQuery || !activeRole || !userId) return;
    const tables = getRealtimeTablesForRole(activeRole);
    if (tables.length === 0) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refresh();
      }, 350);
    };

    const channel = supabase.channel(`morajaws-menu-badges-${activeRole}-${userId}`);
    for (const table of tables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleRefresh,
      );
    }

    channel.subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [activeRole, canQuery, refresh, userId]);

  return canQuery ? counts : EMPTY_BADGE_COUNTS;
}
