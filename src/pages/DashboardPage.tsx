import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { GlowButton } from '../components/ui';
import { ROLE_LABELS } from '../config/navigation';
import { addDaysIsoWIB, formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerProgressRows,
  DEFAULT_QUOTA_FALLBACK,
  DEFAULT_SLA_HOURS_FALLBACK,
  fetchAppSettings,
  fetchAttendanceByDate,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  isWoCancelled,
  isWoCompleted,
  isWoInProgress,
  isWoUnassigned,
  isWoWaitingVerification,
} from '../lib/leaderOps';
import { fetchInstallerTasksForToday, isRevisionWorkOrder } from '../lib/installerOps';
import {
  fetchLatestReportsByWoIds,
  fetchWorkOrdersPaginatedAll,
  isPendingStatus,
  isRevisionStatus,
} from '../lib/reportsAndSla';
import {
  buildTiketWoReportPath,
  fetchLatestReportKpiCounts,
  getReportPeriodRangeWIB,
  type ReportKpiPeriod,
  type ReportResultCounts,
} from '../lib/reportResultKpi';
import { useRealtimeTables } from '../lib/useRealtimeTables';
import { SCHEMA_MAPPING } from '../lib/schema';
import { PaginationBar } from '../components/PaginationBar';
import { StatusText } from '../components/StatusText';
import { shouldShowKpiSkeleton, shouldShowPeriodSkeleton } from '../lib/kpiMotion';
import { KpiCard, type KpiCardProgress, type KpiComparison } from '../components/kpi/KpiCard';
import { ReportResultKpiSection } from '../components/kpi/ReportResultKpiSection';
import {
  TotalWoDonutIndicator,
  TotalWoLegend,
  type TotalWoBreakdown,
} from '../components/kpi/TotalWoDonutIndicator';
import { SlaAnalyticsAccordion } from '../components/kpi/SlaAnalyticsAccordion';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import type {
  AttendanceRecord,
  InstallerDirectoryItem,
  LeaveRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../types/app';

interface DashboardPageProps {
  onNavigate: (path: string) => void;
  onOpenVerification?: (woId: string) => void;
}

interface MetricItem {
  id: string;
  label: string;
  value: number | null;
  active?: boolean;
  helperText?: string | null;
  comparison?: KpiComparison | null;
  progress?: KpiCardProgress | null;
  freshnessLabelOverride?: string;
  showDonut?: boolean;
  onClick: () => void;
}

interface DispatchQueueItem {
  order: WorkOrderRow;
  reportAt: string | null;
  reportResult: string;
}

interface SuperadminContractorRow {
  contractor: string;
  total: number;
  belumAssign: number;
  proses: number;
  verifikasi: number;
  approved: number;
  completionPct: number;
}

export function DashboardPage({ onNavigate, onOpenVerification }: DashboardPageProps) {
  const { user, accessToken, isConfigured, isPreviewMode } = useAuth();
  const { onlineUsers } = usePresence();

  const todayIso = useMemo(() => getTodayIsoWIB(), []);
  const yesterdayIso = useMemo(() => addDaysIsoWIB(todayIso, -1), [todayIso]);
  const role = user?.role ?? 'installer';

  const [todayWos, setTodayWos] = useState<WorkOrderRow[]>([]);
  const [yesterdayTotal, setYesterdayTotal] = useState<number | null>(null);
  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [slaHours, setSlaHours] = useState(DEFAULT_SLA_HOURS_FALLBACK);
  const [dispatchQueue, setDispatchQueue] = useState<DispatchQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const dataReqSeqRef = useRef(0);

  // Khusus superadmin: angka "Staff Online" menukar tampilan tabel tunggal
  const [superadminView, setSuperadminView] = useState<'kontraktor' | 'online'>('kontraktor');

  // KPI Hasil Report interaktif (superadmin, dispatch, leader; installer tidak diubah)
  const canViewReportKpi = role === 'superadmin' || role === 'dispatch' || role === 'leader';
  const [reportPeriod, setReportPeriod] = useState<ReportKpiPeriod>('today');
  const [reportCounts, setReportCounts] = useState<ReportResultCounts | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);
  const [loadedPeriodKey, setLoadedPeriodKey] = useState<string | null>(null);
  const loadedPeriodKeyRef = useRef<string | null>(null);
  const reportReqSeqRef = useRef(0);
  const reportPeriodRange = useMemo(
    () => getReportPeriodRangeWIB(reportPeriod, todayIso),
    [reportPeriod, todayIso],
  );
  const activePeriodKey = `${reportPeriodRange.from}|${reportPeriodRange.to}`;

  // Paginasi klien untuk tabel utama
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(() => new Set());

  const toggleExpandCard = (id: string) => {
    setExpandedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const loadData = useCallback(async () => {
    if (!user) return;
    if (!isConfigured || isPreviewMode) {
      setLoading(false);
      setError(
        !isConfigured
          ? 'Supabase belum dikonfigurasi.'
          : 'Mode pratinjau tidak terhubung ke database Supabase.',
      );
      return;
    }

    const seq = ++dataReqSeqRef.current;
    setError(null);

    try {
      if (role === 'installer') {
        const res = await fetchInstallerTasksForToday(user);
        if (seq !== dataReqSeqRef.current) return;
        const sorted = [...res.rows].sort((a, b) =>
          (a.slotTime || '99:99').localeCompare(b.slotTime || '99:99', 'id'),
        );
        if (!res.error) {
          setTodayWos(sorted);
          hasLoadedOnceRef.current = true;
          setHasLoadedOnce(true);
          setLastUpdatedAt(new Date().toISOString());
        }
        setError(res.error);
        return;
      }

      const canCompareYesterday = role === 'superadmin' || role === 'dispatch';
      const yesterdayPromise = canCompareYesterday
        ? fetchWorkOrdersPaginatedAll({
            dateFrom: yesterdayIso,
            dateTo: yesterdayIso,
            user,
          }).catch(() => ({ rows: [] as WorkOrderRow[], totalCount: 0, truncated: false, error: 'Gagal memuat H-1.' }))
        : Promise.resolve(null);

      const [settingsRes, wosRes, instRes, attRes, leaveRes, yestRes] = await Promise.all([
        fetchAppSettings(),
        fetchWorkOrdersPaginatedAll({
          dateFrom: todayIso,
          dateTo: todayIso,
          user,
        }),
        fetchInstallersDirectory(accessToken, user),
        fetchAttendanceByDate(todayIso),
        fetchLeavesOverlapping(todayIso, todayIso),
        yesterdayPromise,
      ]);

      if (seq !== dataReqSeqRef.current) return;

      setDefaultQuota(settingsRes.settings.defaultQuota);
      setSlaHours(
        Number.isFinite(settingsRes.settings.slaHours) && settingsRes.settings.slaHours > 0
          ? settingsRes.settings.slaHours
          : DEFAULT_SLA_HOURS_FALLBACK,
      );

      // Jaga nilai lama saat refresh otomatis gagal (jangan menimpa dengan [])
      if (!wosRes.error) {
        setTodayWos(wosRes.rows);
        hasLoadedOnceRef.current = true;
        setHasLoadedOnce(true);
        setLastUpdatedAt(new Date().toISOString());
      }
      if (!instRes.error) {
        setInstallers(instRes.installers);
      }
      if (!attRes.error) {
        setAttendance(attRes.records);
      }
      if (!leaveRes.error) {
        setLeaves(leaveRes.leaves);
      }

      if (canCompareYesterday && yestRes && !yestRes.error) {
        const yestNonCancelled = yestRes.rows.filter((w) => !isWoCancelled(w.status)).length;
        setYesterdayTotal(yestNonCancelled);
      } else if (!hasLoadedOnceRef.current) {
        setYesterdayTotal(null);
      }

      if (role === 'dispatch' && !wosRes.error) {
        const waitingWos = wosRes.rows.filter((w) => isWoWaitingVerification(w.status));
        let reportsMap = new Map<string, WoReportRecord[]>();
        if (waitingWos.length > 0) {
          reportsMap = await fetchLatestReportsByWoIds(waitingWos.map((w) => w.id));
        }
        if (seq !== dataReqSeqRef.current) return;
        const queue: DispatchQueueItem[] = waitingWos
          .map((order) => {
            const latest = reportsMap.get(order.id)?.[0] ?? null;
            return {
              order,
              reportAt: latest?.createdAt ?? order.updatedAt ?? null,
              reportResult: latest?.status || '—',
            };
          })
          .sort((a, b) => {
            const ta = a.reportAt ? Date.parse(a.reportAt) : Number.MAX_SAFE_INTEGER;
            const tb = b.reportAt ? Date.parse(b.reportAt) : Number.MAX_SAFE_INTEGER;
            return ta - tb;
          });
        setDispatchQueue(queue);
      } else if (role !== 'dispatch') {
        setDispatchQueue([]);
      }

      const firstErr = wosRes.error || instRes.error || null;
      if (firstErr) setError(firstErr);
    } finally {
      if (seq === dataReqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [accessToken, isConfigured, isPreviewMode, role, todayIso, user, yesterdayIso]);

  useEffect(() => {
    hasLoadedOnceRef.current = false;
    setHasLoadedOnce(false);
    setLoading(true);
    setPage(1);
    setSuperadminView('kontraktor');
    void loadData();
  }, [loadData]);

  const handleRetryMain = useCallback(() => {
    if (!hasLoadedOnceRef.current) setLoading(true);
    void loadData();
  }, [loadData]);

  const loadReportKpi = useCallback(async () => {
    if (!user || !canViewReportKpi) return;
    if (!isConfigured || isPreviewMode) {
      setReportLoading(false);
      setReportCounts(null);
      setReportError(
        !isConfigured
          ? 'Supabase belum dikonfigurasi.'
          : 'Mode pratinjau tidak terhubung ke database Supabase.',
      );
      return;
    }

    const seq = ++reportReqSeqRef.current;
    // Hanya tampilkan skeleton pada muat pertama atau ganti periode (bukan refresh otomatis)
    const isPeriodChangeOrFirst = loadedPeriodKeyRef.current !== activePeriodKey;
    if (isPeriodChangeOrFirst) {
      setReportLoading(true);
    }
    setReportError(null);

    const res = await fetchLatestReportKpiCounts(reportPeriodRange.from, reportPeriodRange.to);
    if (seq !== reportReqSeqRef.current) return;

    if (res.error) {
      if (isPeriodChangeOrFirst) {
        setReportCounts(null);
      }
      setReportError(res.error);
    } else {
      setReportCounts(res.counts);
      setReportError(null);
      loadedPeriodKeyRef.current = activePeriodKey;
      setLoadedPeriodKey(activePeriodKey);
    }
    setReportLoading(false);
  }, [
    activePeriodKey,
    canViewReportKpi,
    isConfigured,
    isPreviewMode,
    reportPeriodRange.from,
    reportPeriodRange.to,
    user,
  ]);

  useEffect(() => {
    if (!canViewReportKpi) return;
    void loadReportKpi();
  }, [canViewReportKpi, loadReportKpi]);

  // Pembaruan real-time Supabase postgres_changes tanpa polling setInterval
  useRealtimeTables({
    channelName: `dashboard-${role}`,
    tables:
      role === 'installer'
        ? [SCHEMA_MAPPING.workOrdersTable, SCHEMA_MAPPING.verificationsTable]
        : [
            SCHEMA_MAPPING.workOrdersTable,
            SCHEMA_MAPPING.reportsTable,
            SCHEMA_MAPPING.verificationsTable,
            SCHEMA_MAPPING.attendanceTable,
          ],
    enabled: Boolean(user && isConfigured && !isPreviewMode),
    debounceMs: 400,
    onChange: () => {
      void loadData();
      if (canViewReportKpi) {
        void loadReportKpi();
      }
    },
  });

  // ---------- Agregasi per Peran ----------

  const superadminRecaps = useMemo<SuperadminContractorRow[]>(() => {
    if (role !== 'superadmin') return [];
    const map = new Map<
      string,
      { contractor: string; total: number; belumAssign: number; proses: number; verifikasi: number; approved: number; cancelled: number }
    >();
    for (const wo of todayWos) {
      const name = wo.contractor.trim() || 'Tanpa Kontraktor';
      let item = map.get(name);
      if (!item) {
        item = { contractor: name, total: 0, belumAssign: 0, proses: 0, verifikasi: 0, approved: 0, cancelled: 0 };
        map.set(name, item);
      }
      item.total += 1;
      if (isWoCancelled(wo.status)) {
        item.cancelled += 1;
        continue;
      }
      if (isWoUnassigned(wo)) item.belumAssign += 1;
      if (isWoCompleted(wo.status)) item.approved += 1;
      else if (isWoWaitingVerification(wo.status)) item.verifikasi += 1;
      else if (isWoInProgress(wo.status)) item.proses += 1;
    }
    return Array.from(map.values())
      .map((r) => {
        const denom = Math.max(0, r.total - r.cancelled);
        return {
          contractor: r.contractor,
          total: r.total,
          belumAssign: r.belumAssign,
          proses: r.proses,
          verifikasi: r.verifikasi,
          approved: r.approved,
          completionPct: denom > 0 ? Math.round((r.approved / denom) * 100) : 0,
        };
      })
      .sort((a, b) => a.contractor.localeCompare(b.contractor, 'id'));
  }, [role, todayWos]);

  const leaderProgressRows = useMemo(() => {
    if (role !== 'leader') return [];
    return buildInstallerProgressRows({
      installers,
      workOrders: todayWos,
      attendance,
      leaves,
      defaultQuota,
      targetDate: todayIso,
    }).sort((a, b) => b.totalWo - a.totalWo || (a.installer.fullName || '').localeCompare(b.installer.fullName || '', 'id'));
  }, [attendance, defaultQuota, installers, leaves, role, todayIso, todayWos]);

  const belumCheckInCount = useMemo(() => {
    if (role !== 'dispatch') return 0;
    const checkedInIds = new Set(
      attendance.filter((a) => Boolean(a.inAt)).map((a) => a.staffId),
    );
    const leaveIds = new Set(
      leaves
        .filter((lv) => lv.status.trim().toLowerCase() === 'approved')
        .map((lv) => lv.staffId),
    );
    return installers.filter((inst) => inst.active && !checkedInIds.has(inst.id) && !leaveIds.has(inst.id)).length;
  }, [attendance, installers, leaves, role]);

  const totalWoBreakdown = useMemo<TotalWoBreakdown>(() => {
    const out: TotalWoBreakdown = {
      approved: 0,
      proses: 0,
      belumAssign: 0,
      lainnya: 0,
    };
    for (const w of todayWos) {
      if (isWoCompleted(w.status)) {
        out.approved += 1;
      } else if (
        isWoCancelled(w.status) ||
        isWoWaitingVerification(w.status) ||
        isRevisionStatus(w.status) ||
        isPendingStatus(w.status)
      ) {
        out.lainnya += 1;
      } else if (isWoUnassigned(w)) {
        out.belumAssign += 1;
      } else if (isWoInProgress(w.status)) {
        out.proses += 1;
      } else {
        out.lainnya += 1;
      }
    }
    return out;
  }, [todayWos]);

  const activeInstallersCount = useMemo(
    () => installers.filter((inst) => inst.active).length,
    [installers],
  );

  const showMainSkeleton = shouldShowKpiSkeleton({ loading, hasLoadedOnce });
  const mainShowErrorDash = !showMainSkeleton && Boolean(error) && !hasLoadedOnce;
  const showReportSkeleton = shouldShowPeriodSkeleton({
    loading: reportLoading,
    loadedPeriodKey,
    activePeriodKey,
  });

  const metricItems = useMemo<MetricItem[]>(() => {
    const nonCancelled = todayWos.filter((w) => !isWoCancelled(w.status));
    const cancelledCount = todayWos.length - nonCancelled.length;
    const totalToday = nonCancelled.length;
    const reportedToday = nonCancelled.filter(
      (w) =>
        isWoWaitingVerification(w.status) ||
        isWoCompleted(w.status) ||
        isRevisionStatus(w.status),
    ).length;
    const totalReportedProgress: KpiCardProgress = {
      value: reportedToday,
      total: totalToday,
      variant: 'neon-info',
      label: `WO dilaporkan: ${reportedToday} dari ${totalToday} WO hari ini`,
    };

    const pctLabel = (count: number) => {
      if (totalToday <= 0) return '0% dari total hari ini';
      return `${Math.round((count / totalToday) * 100)}% dari total hari ini`;
    };

    const buildTotalComparison = (): KpiComparison | null => {
      if (showMainSkeleton || (role !== 'superadmin' && role !== 'dispatch')) return null;
      if (yesterdayTotal === null) return null;
      const diff = totalToday - yesterdayTotal;
      if (diff === 0) {
        return { text: `Sama dgn kemarin (${yesterdayTotal})`, tone: 'flat' };
      }
      const sign = diff > 0 ? '+' : '';
      if (yesterdayTotal > 0) {
        const pct = Math.round((diff / yesterdayTotal) * 100);
        return {
          text: `${sign}${diff} (${sign}${pct}%) vs kemarin`,
          tone: diff > 0 ? 'up' : 'down',
        };
      }
      return {
        text: `${sign}${diff} vs kemarin`,
        tone: diff > 0 ? 'up' : 'down',
      };
    };

    const totalHelperFallback =
      cancelledCount > 0 ? `${cancelledCount} WO batal hari ini` : 'Aktif tanpa batal';

    if (role === 'superadmin') {
      const belumAssign = nonCancelled.filter((w) => isWoUnassigned(w)).length;
      const proses = nonCancelled.filter((w) => isWoInProgress(w.status)).length;
      const verifikasi = nonCancelled.filter((w) => isWoWaitingVerification(w.status)).length;
      const approved = nonCancelled.filter((w) => isWoCompleted(w.status)).length;
      return [
        {
          id: 'total',
          label: 'Total WO',
          value: showMainSkeleton || mainShowErrorDash ? null : totalToday,
          comparison: buildTotalComparison(),
          helperText: totalHelperFallback,
          progress: totalReportedProgress,
          showDonut: true,
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}`),
        },
        {
          id: 'belum_assign',
          label: 'Belum Assign',
          value: showMainSkeleton || mainShowErrorDash ? null : belumAssign,
          helperText: pctLabel(belumAssign),
          progress: {
            value: belumAssign,
            total: totalToday,
            variant: 'neon-pending',
            label: `Proporsi Belum Assign: ${belumAssign} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}&status=__UNASSIGNED__`),
        },
        {
          id: 'proses',
          label: 'Proses',
          value: showMainSkeleton || mainShowErrorDash ? null : proses,
          helperText: pctLabel(proses),
          progress: {
            value: proses,
            total: totalToday,
            variant: 'neon-progress',
            label: `Proporsi Proses: ${proses} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}&status=on_progress`),
        },
        {
          id: 'verifikasi',
          label: 'Verifikasi',
          value: showMainSkeleton || mainShowErrorDash ? null : verifikasi,
          helperText: pctLabel(verifikasi),
          progress: {
            value: verifikasi,
            total: totalToday,
            variant: 'neon-warning',
            label: `Proporsi Verifikasi: ${verifikasi} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate('/verifikasi'),
        },
        {
          id: 'approved',
          label: 'Approved',
          value: showMainSkeleton || mainShowErrorDash ? null : approved,
          helperText: pctLabel(approved),
          progress: {
            value: approved,
            total: totalToday,
            variant: 'neon-success',
            label: `Proporsi Approved: ${approved} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}&status=approved`),
        },
        {
          id: 'online',
          label: 'Staff Online',
          value: onlineUsers.length,
          helperText: onlineUsers.length > 0 ? 'Terdeteksi aktif saat ini' : 'Belum ada staf online',
          progress: null,
          freshnessLabelOverride: 'Realtime presence',
          active: superadminView === 'online',
          onClick: () => {
            setSuperadminView((prev) => (prev === 'online' ? 'kontraktor' : 'online'));
            setPage(1);
          },
        },
      ];
    }

    if (role === 'dispatch') {
      const verifikasi = nonCancelled.filter((w) => isWoWaitingVerification(w.status)).length;
      const revisi = nonCancelled.filter((w) => isRevisionStatus(w.status)).length;
      const pending = nonCancelled.filter((w) => isPendingStatus(w.status)).length;
      return [
        {
          id: 'total',
          label: 'Total WO',
          value: showMainSkeleton || mainShowErrorDash ? null : totalToday,
          comparison: buildTotalComparison(),
          helperText: totalHelperFallback,
          progress: totalReportedProgress,
          showDonut: true,
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}`),
        },
        {
          id: 'verifikasi',
          label: 'Verifikasi',
          value: showMainSkeleton || mainShowErrorDash ? null : verifikasi,
          helperText: pctLabel(verifikasi),
          progress: {
            value: verifikasi,
            total: totalToday,
            variant: 'neon-warning',
            label: `Proporsi Verifikasi: ${verifikasi} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate('/verifikasi'),
        },
        {
          id: 'revisi',
          label: 'Revisi',
          value: showMainSkeleton || mainShowErrorDash ? null : revisi,
          helperText: pctLabel(revisi),
          progress: {
            value: revisi,
            total: totalToday,
            variant: 'neon-revision',
            label: `Proporsi Revisi: ${revisi} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}&status=revision`),
        },
        {
          id: 'pending',
          label: 'Pending',
          value: showMainSkeleton || mainShowErrorDash ? null : pending,
          helperText: pctLabel(pending),
          progress: {
            value: pending,
            total: totalToday,
            variant: 'neon-pending',
            label: `Proporsi Pending: ${pending} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate(`/tiket-wo?date=${todayIso}&status=pending`),
        },
        {
          id: 'belum_checkin',
          label: 'Belum Check-in',
          value: showMainSkeleton || mainShowErrorDash ? null : belumCheckInCount,
          helperText: `Dari ${activeInstallersCount} installer aktif`,
          progress: {
            value: belumCheckInCount,
            total: activeInstallersCount,
            variant: 'neon-danger',
            label: `Proporsi Belum Check-in: ${belumCheckInCount} dari ${activeInstallersCount} installer aktif`,
          },
          onClick: () => onNavigate('/progress?tab=recap&subtab=staff&status=absent'),
        },
      ];
    }

    if (role === 'leader') {
      const belumAssign = nonCancelled.filter((w) => isWoUnassigned(w)).length;
      const proses = nonCancelled.filter((w) => isWoInProgress(w.status)).length;
      const selesai = nonCancelled.filter((w) => isWoCompleted(w.status)).length;
      return [
        {
          id: 'total',
          label: 'Total WO',
          value: showMainSkeleton || mainShowErrorDash ? null : totalToday,
          helperText: totalHelperFallback,
          progress: totalReportedProgress,
          showDonut: true,
          onClick: () => onNavigate('/progress'),
        },
        {
          id: 'belum_assign',
          label: 'Belum Assign',
          value: showMainSkeleton || mainShowErrorDash ? null : belumAssign,
          helperText: pctLabel(belumAssign),
          progress: {
            value: belumAssign,
            total: totalToday,
            variant: 'neon-pending',
            label: `Proporsi Belum Assign: ${belumAssign} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate('/assign'),
        },
        {
          id: 'proses',
          label: 'Proses',
          value: showMainSkeleton || mainShowErrorDash ? null : proses,
          helperText: pctLabel(proses),
          progress: {
            value: proses,
            total: totalToday,
            variant: 'neon-progress',
            label: `Proporsi Proses: ${proses} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate('/progress'),
        },
        {
          id: 'selesai',
          label: 'Selesai',
          value: showMainSkeleton || mainShowErrorDash ? null : selesai,
          helperText: pctLabel(selesai),
          progress: {
            value: selesai,
            total: totalToday,
            variant: 'neon-success',
            label: `Proporsi Selesai: ${selesai} dari ${totalToday} WO hari ini`,
          },
          onClick: () => onNavigate('/laporan?tab=rekap'),
        },
      ];
    }

    // Installer (hanya animasi angka & skeleton, tanpa progress bar, tanpa pembanding H-1, tanpa SLA)
    const tugas = totalToday;
    const selesai = nonCancelled.filter((w) => isWoCompleted(w.status)).length;
    const revisi = nonCancelled.filter((w) => isRevisionWorkOrder(w)).length;
    const sisa = Math.max(0, tugas - selesai);
    return [
      {
        id: 'tugas',
        label: 'Tugas',
        value: showMainSkeleton || mainShowErrorDash ? null : tugas,
        helperText: cancelledCount > 0 ? `${cancelledCount} WO batal hari ini` : 'Tugas aktif hari ini',
        onClick: () => onNavigate('/tugas-saya'),
      },
      {
        id: 'selesai',
        label: 'Selesai',
        value: showMainSkeleton || mainShowErrorDash ? null : selesai,
        helperText: pctLabel(selesai),
        onClick: () => onNavigate('/tugas-saya'),
      },
      {
        id: 'sisa',
        label: 'Sisa',
        value: showMainSkeleton || mainShowErrorDash ? null : sisa,
        helperText: pctLabel(sisa),
        onClick: () => onNavigate('/tugas-saya'),
      },
      {
        id: 'revisi',
        label: 'Revisi',
        value: showMainSkeleton || mainShowErrorDash ? null : revisi,
        helperText: pctLabel(revisi),
        onClick: () => onNavigate('/tugas-saya'),
      },
    ];
  }, [
    activeInstallersCount,
    belumCheckInCount,
    mainShowErrorDash,
    onNavigate,
    onlineUsers.length,
    role,
    showMainSkeleton,
    superadminView,
    todayIso,
    todayWos,
    yesterdayTotal,
  ]);

  // ---------- Paginasi Tabel Tunggal ----------

  const tableRowsTotal = useMemo(() => {
    if (role === 'superadmin') {
      return superadminView === 'online' ? onlineUsers.length : superadminRecaps.length;
    }
    if (role === 'dispatch') return dispatchQueue.length;
    if (role === 'leader') return leaderProgressRows.length;
    return todayWos.length;
  }, [dispatchQueue.length, leaderProgressRows.length, onlineUsers.length, role, superadminRecaps.length, superadminView, todayWos.length]);

  const startIdx = (page - 1) * pageSize;
  const endIdx = startIdx + pageSize;

  const gridColsClass =
    role === 'superadmin'
      ? 'grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
      : role === 'dispatch'
        ? 'grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5'
        : 'grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4';

  const canViewSla = role === 'superadmin' || role === 'dispatch' || role === 'leader';

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="tactile-card rounded-[14px] border-status-cancel-border bg-status-cancel-bg px-4 py-3 text-[13px] text-status-cancel flex flex-wrap items-center justify-between gap-3"
        >
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={handleRetryMain}
            className="btn-press inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[10px] border border-status-cancel-border bg-surface text-status-cancel text-[12px] font-semibold cursor-pointer hover:bg-hover shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Grid KPI 3D Tactile */}
      <section
        aria-label={`Ringkasan WO hari ini (${formatDateWIB(todayIso)})`}
        className={`grid ${gridColsClass} gap-3 md:gap-3.5 items-stretch`}
      >
        {metricItems.map((item) => (
          <KpiCard
            key={item.id}
            id={item.id}
            label={item.label}
            value={item.value}
            loading={showMainSkeleton && item.id !== 'online'}
            error={mainShowErrorDash && item.id !== 'online'}
            active={item.active}
            helperText={item.helperText}
            comparison={item.comparison}
            progress={item.progress}
            updatedAtIso={lastUpdatedAt}
            freshnessLabelOverride={item.freshnessLabelOverride}
            onClick={item.onClick}
            donutSlot={
              item.showDonut ? (
                <TotalWoDonutIndicator breakdown={totalWoBreakdown} size={50} strokeWidth={6} />
              ) : undefined
            }
            supportingSlot={
              item.showDonut ? <TotalWoLegend breakdown={totalWoBreakdown} /> : undefined
            }
          />
        ))}
      </section>

      {/* KPI Hasil Report interaktif (superadmin, dispatch, leader; installer tidak diubah) */}
      {canViewReportKpi && (
        <ReportResultKpiSection
          period={reportPeriod}
          periodRange={reportPeriodRange}
          counts={reportCounts}
          loading={showReportSkeleton}
          error={reportError}
          onPeriodChange={setReportPeriod}
          onSelectResult={(result) =>
            onNavigate(
              buildTiketWoReportPath(result, reportPeriodRange.from, reportPeriodRange.to),
            )
          }
          onRetry={() => void loadReportKpi()}
        />
      )}

      {/* Panel SLA (tertutup default, hanya superadmin, dispatch, leader) */}
      {canViewSla && (
        <SlaAnalyticsAccordion
          role={role}
          workOrders={todayWos}
          slaHours={slaHours}
          parentLoading={showMainSkeleton}
          parentError={mainShowErrorDash}
          onOpenSlaPage={() => onNavigate('/sla')}
        />
      )}

      {/* Satu tabel utama sesuai peran */}
      <section className="space-y-2 md:space-y-0">
        <div className="wo-table-shell overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[14px] font-semibold text-ink">
              {role === 'superadmin' &&
                (superadminView === 'online'
                  ? 'Staff Online Saat Ini'
                  : `Rekap Kontraktor · ${formatDateWIB(todayIso)}`)}
              {role === 'dispatch' && `Antrean Verifikasi Terlama · ${formatDateWIB(todayIso)}`}
              {role === 'leader' && `Progress & Sisa Kuota Installer · ${formatDateWIB(todayIso)}`}
              {role === 'installer' && `Daftar WO Hari Ini · ${formatDateWIB(todayIso)}`}
            </h2>

            <div className="flex items-center gap-3 text-[12px] text-ink-secondary">
              {role === 'superadmin' && superadminView === 'online' && (
                <button
                  type="button"
                  onClick={() => {
                    setSuperadminView('kontraktor');
                    setPage(1);
                  }}
                  className="text-primary font-bold hover:underline cursor-pointer whitespace-nowrap min-h-[44px] md:min-h-0 inline-flex items-center"
                >
                  Kembali ke Rekap Kontraktor
                </button>
              )}
              {lastUpdatedAt && (
                <span className="tabular-nums whitespace-nowrap">
                  Diperbarui {formatDateTimeWIB(lastUpdatedAt)}
                </span>
              )}
            </div>
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65dvh]">
            {role === 'superadmin' && superadminView === 'kontraktor' && (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="wo-table-thead text-[12px] text-ink-secondary">
                  <tr>
                    <th className="p-3 font-semibold">Kontraktor</th>
                    <th className="p-3 font-semibold text-right">Total</th>
                    <th className="p-3 font-semibold text-right">Belum Assign</th>
                    <th className="p-3 font-semibold text-right">Proses</th>
                    <th className="p-3 font-semibold text-right">Verifikasi</th>
                    <th className="p-3 font-semibold text-right">Approved</th>
                    <th className="p-3 font-semibold text-right">% Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {showMainSkeleton ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="wo-table-row">
                        <td colSpan={7} className="p-2">
                          <div className="h-9 rounded-[8px] skeleton-shimmer" />
                        </td>
                      </tr>
                    ))
                  ) : superadminRecaps.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-ink-secondary">
                        Belum ada Work Order untuk hari ini ({formatDateWIB(todayIso)}).
                      </td>
                    </tr>
                  ) : (
                    superadminRecaps.slice(startIdx, endIdx).map((row) => (
                      <tr
                        key={row.contractor}
                        onClick={() =>
                          onNavigate(
                            `/tiket-wo?date=${todayIso}&contractor=${encodeURIComponent(row.contractor)}`,
                          )
                        }
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle font-semibold text-ink whitespace-nowrap">
                          {row.contractor}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-ink">
                          {row.total}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-pending">
                          {row.belumAssign}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-info">
                          {row.proses}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-pending">
                          {row.verifikasi}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-done font-semibold">
                          {row.approved}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-ink">
                          {row.completionPct}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {role === 'superadmin' && superadminView === 'online' && (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="wo-table-thead text-[12px] text-ink-secondary">
                  <tr>
                    <th className="p-3 font-semibold">Nama</th>
                    <th className="p-3 font-semibold">Email</th>
                    <th className="p-3 font-semibold">Peran</th>
                    <th className="p-3 font-semibold text-right">Aktif Sejak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {onlineUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 px-4 text-center text-ink-secondary">
                        Tidak ada staf lain yang terdeteksi online saat ini.
                      </td>
                    </tr>
                  ) : (
                    onlineUsers.slice(startIdx, endIdx).map((u) => (
                      <tr
                        key={u.userId}
                        onClick={() => onNavigate('/progress?tab=recap&subtab=staff&status=online')}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle font-semibold text-ink whitespace-nowrap">
                          {u.fullName}
                        </td>
                        <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                          {u.email || '—'}
                        </td>
                        <td className="wo-table-cell align-middle whitespace-nowrap text-ink">
                          {ROLE_LABELS[u.role]}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatDateTimeWIB(u.onlineAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {role === 'dispatch' && (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="wo-table-thead text-[12px] text-ink-secondary">
                  <tr>
                    <th className="p-3 font-semibold">Waktu Masuk</th>
                    <th className="p-3 font-semibold">WO Number</th>
                    <th className="p-3 font-semibold">Pelanggan</th>
                    <th className="p-3 font-semibold">Kontraktor / Area</th>
                    <th className="p-3 font-semibold">Installer</th>
                    <th className="p-3 font-semibold">Hasil</th>
                    <th className="p-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {showMainSkeleton ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="wo-table-row">
                        <td colSpan={7} className="p-2">
                          <div className="h-9 rounded-[8px] skeleton-shimmer" />
                        </td>
                      </tr>
                    ))
                  ) : dispatchQueue.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-ink-secondary">
                        Tidak ada WO yang menunggu verifikasi hari ini.
                      </td>
                    </tr>
                  ) : (
                    dispatchQueue.slice(startIdx, endIdx).map((item) => (
                      <tr
                        key={item.order.id}
                        onClick={() => {
                          if (onOpenVerification) onOpenVerification(item.order.id);
                          else onNavigate(`/verifikasi?wo=${encodeURIComponent(item.order.id)}`);
                        }}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatDateTimeWIB(item.reportAt)}
                        </td>
                        <td className="wo-table-cell align-middle font-code font-semibold text-primary tabular-nums whitespace-nowrap">
                          {item.order.ticketCode}
                        </td>
                        <td className="wo-table-cell align-middle min-w-[180px]">
                          <div className="font-medium text-ink truncate max-w-[220px]">
                            {item.order.customerName || '—'}
                          </div>
                          <div className="font-code text-[11px] text-ink-muted tabular-nums truncate max-w-[220px]">
                            {item.order.customerId || '—'}
                          </div>
                        </td>
                        <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                          {item.order.contractor || '—'} · {item.order.area || '—'}
                        </td>
                        <td className="wo-table-cell align-middle text-ink whitespace-nowrap">
                          {item.order.installer || '—'}
                        </td>
                        <td className="wo-table-cell align-middle text-ink whitespace-nowrap">
                          {item.reportResult}
                        </td>
                        <td className="wo-table-cell align-middle whitespace-nowrap">
                          <StatusText status={item.order.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {role === 'leader' && (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="wo-table-thead text-[12px] text-ink-secondary">
                  <tr>
                    <th className="p-3 font-semibold">Installer</th>
                    <th className="p-3 font-semibold">Kontraktor</th>
                    <th className="p-3 font-semibold text-right">Beban / Kuota</th>
                    <th className="p-3 font-semibold text-right">Sisa Kuota</th>
                    <th className="p-3 font-semibold text-right">Proses</th>
                    <th className="p-3 font-semibold text-right">Verifikasi</th>
                    <th className="p-3 font-semibold text-right">Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {showMainSkeleton ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="wo-table-row">
                        <td colSpan={7} className="p-2">
                          <div className="h-9 rounded-[8px] skeleton-shimmer" />
                        </td>
                      </tr>
                    ))
                  ) : leaderProgressRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-ink-secondary">
                        Belum ada data installer dalam cakupan Anda.
                      </td>
                    </tr>
                  ) : (
                    leaderProgressRows.slice(startIdx, endIdx).map((row) => (
                      <tr
                        key={row.installer.id}
                        onClick={() => onNavigate('/progress')}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle font-semibold text-ink whitespace-nowrap">
                          {row.installer.fullName || row.installer.email || row.installer.id}
                        </td>
                        <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                          {row.installer.contractorName || '—'}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-ink whitespace-nowrap">
                          {row.loadToday} / {row.effectiveQuota}
                        </td>
                        <td
                          className={`wo-table-cell align-middle text-right tabular-nums font-semibold whitespace-nowrap ${
                            row.remainingQuota <= 0 ? 'text-status-cancel' : 'text-status-done'
                          }`}
                        >
                          {Math.max(0, row.remainingQuota)}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-info">
                          {row.proses}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums text-status-pending">
                          {row.waitingVerification}
                        </td>
                        <td className="wo-table-cell align-middle text-right tabular-nums font-semibold text-status-done">
                          {row.selesai}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {role === 'installer' && (
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="wo-table-thead text-[12px] text-ink-secondary">
                  <tr>
                    <th className="p-3 font-semibold">Slot</th>
                    <th className="p-3 font-semibold">WO Number</th>
                    <th className="p-3 font-semibold">Pelanggan</th>
                    <th className="p-3 font-semibold">Area</th>
                    <th className="p-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {showMainSkeleton ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="wo-table-row">
                        <td colSpan={5} className="p-2">
                          <div className="h-9 rounded-[8px] skeleton-shimmer" />
                        </td>
                      </tr>
                    ))
                  ) : todayWos.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-4 text-center text-ink-secondary">
                        Belum ada tugas Work Order untuk hari ini.
                      </td>
                    </tr>
                  ) : (
                    todayWos.slice(startIdx, endIdx).map((wo) => (
                      <tr
                        key={wo.id}
                        onClick={() => onNavigate(`/tugas-saya?wo=${encodeURIComponent(wo.id)}`)}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle tabular-nums text-ink whitespace-nowrap">
                          {wo.slotTime || '—'}
                        </td>
                        <td className="wo-table-cell align-middle font-code font-semibold text-primary tabular-nums whitespace-nowrap">
                          {wo.ticketCode}
                        </td>
                        <td className="wo-table-cell align-middle min-w-[180px]">
                          <div className="font-medium text-ink truncate max-w-[220px]">
                            {wo.customerName || '—'}
                          </div>
                          <div className="font-code text-[11px] text-ink-muted tabular-nums truncate max-w-[220px]">
                            {wo.customerId || '—'}
                          </div>
                        </td>
                        <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                          {wo.area || '—'}
                        </td>
                        <td className="wo-table-cell align-middle whitespace-nowrap">
                          <StatusText status={wo.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          {/* Mobile cards for superadmin & leader views */}
          {(role === 'superadmin' || role === 'leader') && (
            <div className="md:hidden divide-y divide-border">
              {role === 'superadmin' && superadminView === 'kontraktor' && (
                showMainSkeleton ? (
                  <div className="p-3 space-y-2">
                    {[1, 2, 3].map((idx) => (
                      <div key={idx} className="h-[92px] rounded-[12px] skeleton-shimmer" />
                    ))}
                  </div>
                ) : superadminRecaps.length === 0 ? (
                  <div className="py-10 px-4 text-center text-[13px] text-ink-secondary">
                    Belum ada Work Order untuk hari ini ({formatDateWIB(todayIso)}).
                  </div>
                ) : (
                  superadminRecaps.slice(startIdx, endIdx).map((row) => (
                    <article
                      key={row.contractor}
                      onClick={() =>
                        onNavigate(
                          `/tiket-wo?date=${todayIso}&contractor=${encodeURIComponent(row.contractor)}`,
                        )
                      }
                      className="p-3.5 space-y-2.5 bg-white hover:bg-hover cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="text-[13px] font-semibold text-ink truncate">{row.contractor}</div>
                        <span className="shrink-0 inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
                          {row.completionPct}% Selesai
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[12px]">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Total</div>
                          <div className="font-semibold text-ink tabular-nums">{row.total}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Approved</div>
                          <div className="font-semibold text-status-done tabular-nums">{row.approved}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Belum Assign</div>
                          <div className="font-semibold text-status-pending tabular-nums">{row.belumAssign}</div>
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <MobileCardDetails>
                          <MobileDetailRow label="Proses" value={<span className="text-status-info tabular-nums">{row.proses}</span>} />
                          <MobileDetailRow label="Verifikasi" value={<span className="text-status-pending tabular-nums">{row.verifikasi}</span>} />
                        </MobileCardDetails>
                      </div>
                    </article>
                  ))
                )
              )}

              {role === 'superadmin' && superadminView === 'online' && (
                onlineUsers.length === 0 ? (
                  <div className="py-10 px-4 text-center text-[13px] text-ink-secondary">
                    Tidak ada staf lain yang terdeteksi online saat ini.
                  </div>
                ) : (
                  onlineUsers.slice(startIdx, endIdx).map((u) => (
                    <article
                      key={u.userId}
                      onClick={() => onNavigate('/progress?tab=recap&subtab=staff&status=online')}
                      className="p-3.5 space-y-1.5 bg-white hover:bg-hover cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-ink truncate">{u.fullName}</div>
                          <div className="text-[12px] text-ink-secondary truncate">{u.email || '—'}</div>
                        </div>
                        <span className="shrink-0 inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-ink">
                          {ROLE_LABELS[u.role]}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted tabular-nums">
                        Aktif sejak {formatDateTimeWIB(u.onlineAt)}
                      </div>
                    </article>
                  ))
                )
              )}

              {role === 'leader' && (
                showMainSkeleton ? (
                  <div className="p-3 space-y-2">
                    {[1, 2, 3].map((idx) => (
                      <div key={idx} className="h-[92px] rounded-[12px] skeleton-shimmer" />
                    ))}
                  </div>
                ) : leaderProgressRows.length === 0 ? (
                  <div className="py-10 px-4 text-center text-[13px] text-ink-secondary">
                    Belum ada data installer dalam cakupan Anda.
                  </div>
                ) : (
                  leaderProgressRows.slice(startIdx, endIdx).map((row) => (
                    <article
                      key={row.installer.id}
                      onClick={() => onNavigate('/progress')}
                      className="p-3.5 space-y-2.5 bg-white hover:bg-hover cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-ink truncate">
                            {row.installer.fullName || row.installer.email || row.installer.id}
                          </div>
                          <div className="text-[12px] text-ink-secondary truncate">
                            {row.installer.contractorName || '—'}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            row.remainingQuota <= 0
                              ? 'bg-status-cancel-bg text-status-cancel'
                              : 'bg-status-done-bg text-status-done'
                          }`}
                        >
                          Sisa {Math.max(0, row.remainingQuota)}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[12px]">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Beban</div>
                          <div className="font-semibold text-ink tabular-nums">
                            {row.loadToday} / {row.effectiveQuota}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Proses</div>
                          <div className="font-semibold text-status-info tabular-nums">{row.proses}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Selesai</div>
                          <div className="font-semibold text-status-done tabular-nums">{row.selesai}</div>
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <MobileCardDetails>
                          <MobileDetailRow
                            label="Verifikasi"
                            value={<span className="text-status-pending tabular-nums">{row.waitingVerification}</span>}
                          />
                        </MobileCardDetails>
                      </div>
                    </article>
                  ))
                )
              )}
            </div>
          )}

          <div className={role === 'dispatch' || role === 'installer' ? 'hidden md:block' : 'block'}>
            <PaginationBar
              page={page}
              pageSize={pageSize}
              total={tableRowsTotal}
              loading={showMainSkeleton}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
            />
          </div>
        </div>

        {/* Mobile WO cards for dispatch & installer roles */}
        {(role === 'dispatch' || role === 'installer') && (
          <div className="md:hidden space-y-2">
            {showMainSkeleton ? (
              <div className="space-y-2">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="h-[104px] rounded-[14px] skeleton-shimmer" />
                ))}
              </div>
            ) : role === 'dispatch' ? (
              dispatchQueue.length === 0 ? (
                <div className="wo-mobile-card px-4 py-8 text-center text-[13px] text-ink-secondary">
                  Tidak ada WO yang menunggu verifikasi hari ini.
                </div>
              ) : (
                dispatchQueue.slice(startIdx, endIdx).map((item) => (
                  <WorkOrderMobileCard
                    key={item.order.id}
                    ticketCode={item.order.ticketCode}
                    status={item.order.status}
                    customerName={item.order.customerName}
                    customerId={item.order.customerId}
                    slotTime={item.order.slotTime}
                    area={item.order.area}
                    expanded={expandedCardIds.has(item.order.id)}
                    onToggleExpand={() => toggleExpandCard(item.order.id)}
                    address={item.order.address}
                    fdtCode={item.order.fdtCode}
                    fatCode={item.order.fatCode}
                    category={item.order.serviceType}
                    contractor={item.order.contractor}
                    installer={item.order.installer}
                    phone={item.order.phone1}
                    extraDetailFields={[
                      { label: 'Waktu Masuk', value: formatDateTimeWIB(item.reportAt), mono: true },
                      { label: 'Hasil Lapor', value: item.reportResult },
                    ]}
                    actions={
                      <GlowButton
                        type="button"
                        outerGlowColor="#7135B5"
                        onClick={() => {
                          if (onOpenVerification) onOpenVerification(item.order.id);
                          else onNavigate(`/verifikasi?wo=${encodeURIComponent(item.order.id)}`);
                        }}
                        className="min-h-[44px] w-full px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-surface inline-flex items-center justify-center cursor-pointer"
                      >
                        Buka Verifikasi
                      </GlowButton>
                    }
                  />
                ))
              )
            ) : todayWos.length === 0 ? (
              <div className="wo-mobile-card px-4 py-8 text-center text-[13px] text-ink-secondary">
                Belum ada tugas Work Order untuk hari ini.
              </div>
            ) : (
              todayWos.slice(startIdx, endIdx).map((wo) => (
                <WorkOrderMobileCard
                  key={wo.id}
                  ticketCode={wo.ticketCode}
                  status={wo.status}
                  customerName={wo.customerName}
                  customerId={wo.customerId}
                  slotTime={wo.slotTime}
                  area={wo.area}
                  revisionTag={isRevisionWorkOrder(wo)}
                  expanded={expandedCardIds.has(wo.id)}
                  onToggleExpand={() => toggleExpandCard(wo.id)}
                  address={wo.address}
                  fdtCode={wo.fdtCode}
                  fatCode={wo.fatCode}
                  category={wo.serviceType}
                  contractor={wo.contractor}
                  installer={wo.installer}
                  phone={wo.phone1}
                  actions={
                    <GlowButton
                      type="button"
                      outerGlowColor="#7135B5"
                      onClick={() => onNavigate(`/tugas-saya?wo=${encodeURIComponent(wo.id)}`)}
                      className="min-h-[44px] w-full px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-surface inline-flex items-center justify-center cursor-pointer"
                    >
                      Buka Tugas
                    </GlowButton>
                  }
                />
              ))
            )}

            <div className="wo-mobile-card overflow-hidden">
              <PaginationBar
                page={page}
                pageSize={pageSize}
                total={tableRowsTotal}
                loading={showMainSkeleton}
                onPageChange={setPage}
                onPageSizeChange={(next) => {
                  setPageSize(next);
                  setPage(1);
                }}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
