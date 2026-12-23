import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  History,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { ROLE_LABELS } from '../config/navigation';
import { AttendanceDetailModal } from '../components/attendance/AttendanceDetailModal';
import { AttendanceCard } from '../components/installer/AttendanceCard';
import {
  addDaysIsoWIB,
  formatDateTimeWIB,
  formatDateWIB,
  getTodayIsoWIB,
} from '../lib/date';
import { buildGoogleMapsUrl, formatCoords, formatWorkDuration } from '../lib/geo';
import {
  exportAttendanceSnapshotExcel,
  fetchAttendanceInRange,
} from '../lib/installerMonitoring';
import { fetchAttendanceHistoryForStaff } from '../lib/leaderOps';
import { SCHEMA_MAPPING } from '../lib/schema';
import { useRealtimeTables } from '../lib/useRealtimeTables';
import {
  fetchAllAttendanceByDate,
  fetchAllStaffDirectory,
  fetchLatestInstallerLocations,
  fetchLeavesInRange,
  getAttendanceSignedUrl,
  isLocationFresh,
} from '../lib/opsPrompt6';
import type {
  AppRole,
  AttendanceRecord,
  AttendanceStaffRow,
  ContractorRecord,
  InstallerLastLocation,
  LeaveRecord,
  StaffDirectoryRecord,
} from '../types/app';

type DatePreset = 'today' | '7d' | '30d' | 'custom';

interface DetailModalState {
  staffName: string;
  roleLabel: string;
  contractorName: string | null;
  attendance: AttendanceRecord | null;
  activeLeave: LeaveRecord | null;
  lastLocation: InstallerLastLocation | null;
}

function getAttendanceBadgeMeta(row: {
  attendance: AttendanceRecord | null;
  activeLeave: LeaveRecord | null;
}): { label: string; className: string } {
  if (row.attendance?.outAt) {
    return {
      label: 'Selesai',
      className: 'bg-status-neutral-bg border-status-neutral-border text-status-neutral',
    };
  }
  if (row.attendance?.inAt) {
    return {
      label: 'Hadir',
      className: 'bg-status-done-bg border-status-done-border text-status-done',
    };
  }
  if (row.activeLeave) {
    return {
      label: `Cuti (${row.activeLeave.kind})`,
      className: 'bg-status-info-bg border-status-info-border text-status-info',
    };
  }
  return {
    label: 'Belum Absen',
    className: 'bg-status-pending-bg border-status-pending-border text-status-pending',
  };
}

export function AttendancePage() {
  const { user, accessToken, isPreviewMode } = useAuth();
  const { onlineUserIds, onlineUsers, presenceReady } = usePresence();

  const canMonitor =
    user?.role === 'superadmin' || user?.role === 'dispatch' || user?.role === 'leader';

  const todayIso = useMemo(() => getTodayIsoWIB(), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [dateFrom, setDateFrom] = useState<string>(() => todayIso);
  const [dateTo, setDateTo] = useState<string>(() => todayIso);
  const [contractorFilter, setContractorFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'online' | 'present' | 'out' | 'absent' | 'leave'
  >(() => {
    const p = new URLSearchParams(window.location.search).get('status');
    if (p && ['all', 'online', 'present', 'out', 'absent', 'leave'].includes(p)) {
      return p as 'all' | 'online' | 'present' | 'out' | 'absent' | 'leave';
    }
    return 'all';
  });
  const [search, setSearch] = useState('');

  const [staffList, setStaffList] = useState<StaffDirectoryRecord[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [locationsMap, setLocationsMap] = useState<Map<string, InstallerLastLocation>>(
    () => new Map(),
  );
  const [myHistory, setMyHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const [selfieModal, setSelfieModal] = useState<{ title: string; subtitle: string; url: string } | null>(
    null,
  );
  const [selfieLoadingId, setSelfieLoadingId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<DetailModalState | null>(null);

  const [historyStaff, setHistoryStaff] = useState<StaffDirectoryRecord | null>(null);
  const [historyRecords, setHistoryRecords] = useState<AttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const isRange = dateFrom !== dateTo;

  const applyPreset = (preset: 'today' | '7d' | '30d') => {
    const currentToday = getTodayIsoWIB();
    setDatePreset(preset);
    if (preset === 'today') {
      setDateFrom(currentToday);
      setDateTo(currentToday);
    } else if (preset === '7d') {
      setDateFrom(addDaysIsoWIB(currentToday, -6));
      setDateTo(currentToday);
    } else {
      setDateFrom(addDaysIsoWIB(currentToday, -29));
      setDateTo(currentToday);
    }
  };

  const loadData = useCallback(async () => {
    if (!user || isPreviewMode) return;
    setLoading(true);
    setError(null);

    try {
      const historyPromise = fetchAttendanceHistoryForStaff(user.id, 14);
      if (!canMonitor) {
        const hist = await historyPromise;
        setMyHistory(hist.records);
        if (hist.error) setError(hist.error);
        setLastUpdatedAt(new Date().toISOString());
        return;
      }

      const attPromise =
        dateFrom === dateTo
          ? fetchAllAttendanceByDate(dateTo)
          : fetchAttendanceInRange(dateFrom, dateTo);

      const [staffRes, attRes, leaveRes, locRes, histRes] = await Promise.all([
        fetchAllStaffDirectory(user, accessToken),
        attPromise,
        fetchLeavesInRange(dateFrom, dateTo),
        fetchLatestInstallerLocations(600),
        historyPromise,
      ]);

      setStaffList(staffRes.staff);
      setContractors(staffRes.contractors);
      setAttendanceRecords(attRes.records);
      setLeaves(leaveRes.leaves);
      setLocationsMap(locRes.byStaffId);
      setMyHistory(histRes.records);
      setLastUpdatedAt(new Date().toISOString());

      const firstErr = staffRes.error || attRes.error || leaveRes.error || locRes.error;
      if (firstErr) setError(firstErr);
    } finally {
      setLoading(false);
    }
  }, [accessToken, canMonitor, dateFrom, dateTo, isPreviewMode, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeTables({
    channelName: `attendance-monitor-${user?.role ?? 'staff'}`,
    tables: [SCHEMA_MAPPING.attendanceTable, SCHEMA_MAPPING.leavesTable],
    enabled: Boolean(user && canMonitor && !isPreviewMode),
    debounceMs: 400,
    onChange: () => {
      void loadData();
    },
  });

  // Auto-refresh setiap 60 detik hanya saat tab aktif
  useEffect(() => {
    if (!user || isPreviewMode) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isPreviewMode, loadData, user]);

  const openStaffHistory = useCallback(async (staff: StaffDirectoryRecord) => {
    setHistoryStaff(staff);
    setHistoryRecords([]);
    setHistoryError(null);
    setHistoryLoading(true);
    const res = await fetchAttendanceHistoryForStaff(staff.id, 30);
    setHistoryRecords(res.records);
    setHistoryError(res.error);
    setHistoryLoading(false);
  }, []);

  const rows = useMemo<Array<AttendanceStaffRow & { daysInRange: number }>>(() => {
    const attByStaff = new Map<string, AttendanceRecord[]>();
    for (const rec of attendanceRecords) {
      const list = attByStaff.get(rec.staffId) ?? [];
      list.push(rec);
      attByStaff.set(rec.staffId, list);
    }

    const leaveByStaff = new Map<string, LeaveRecord>();
    for (const lv of leaves) {
      if (lv.status.trim().toLowerCase() === 'approved') {
        leaveByStaff.set(lv.staffId, lv);
      }
    }

    const nowMs = Date.now();
    return staffList.map((staff) => {
      const recs = (attByStaff.get(staff.id) ?? []).slice().sort((a, b) =>
        b.workDate.localeCompare(a.workDate),
      );
      const attendance = recs[0] ?? null;
      const activeLeave = leaveByStaff.get(staff.id) ?? null;
      const lastLocation = locationsMap.get(staff.id) ?? null;
      const presenceOnline = onlineUserIds.has(staff.id);
      const locationOnline = isLocationFresh(lastLocation, nowMs);
      return {
        staff,
        attendance,
        activeLeave,
        lastLocation,
        presenceOnline,
        locationOnline,
        isOnline: presenceOnline || locationOnline,
        daysInRange: recs.length,
      };
    });
  }, [attendanceRecords, leaves, locationsMap, onlineUserIds, staffList]);

  const summary = useMemo(() => {
    let onlineCount = 0;
    let presentCount = 0;
    let clockedOutCount = 0;
    let leaveCount = 0;
    let absentCount = 0;

    for (const row of rows) {
      if (row.isOnline) onlineCount += 1;
      if (row.attendance?.outAt) {
        presentCount += 1;
        clockedOutCount += 1;
      } else if (row.attendance?.inAt) {
        presentCount += 1;
      } else if (row.activeLeave) {
        leaveCount += 1;
      } else if (row.staff.active) {
        absentCount += 1;
      }
    }

    return {
      total: rows.length,
      onlineCount,
      presentCount,
      clockedOutCount,
      leaveCount,
      absentCount,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (contractorFilter && row.staff.contractorId !== contractorFilter) return false;
      if (roleFilter !== 'all' && row.staff.role !== roleFilter) return false;
      if (statusFilter === 'online' && !row.isOnline) return false;
      if (statusFilter === 'present' && !row.attendance?.inAt) return false;
      if (statusFilter === 'out' && !row.attendance?.outAt) return false;
      if (statusFilter === 'leave' && !row.activeLeave) return false;
      if (statusFilter === 'absent' && (row.attendance?.inAt || row.activeLeave)) return false;

      if (q) {
        const hay = `${row.staff.fullName ?? ''} ${row.staff.email} ${row.staff.contractorName ?? ''} ${ROLE_LABELS[row.staff.role]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, roleFilter, rows, search, statusFilter]);

  const onlineStaffRows = useMemo(() => rows.filter((r) => r.isOnline), [rows]);

  const openSelfie = async (path: string | null | undefined, key: string, title: string, subtitle: string) => {
    if (!path) return;
    setSelfieLoadingId(key);
    const url = await getAttendanceSignedUrl(path);
    setSelfieLoadingId(null);
    if (!url) {
      setError('Foto selfie tidak dapat dimuat. Pastikan bucket `attendance` dan kebijakan RLS baca aktif.');
      return;
    }
    setSelfieModal({ title, subtitle, url });
  };

  const openRowDetail = (row: AttendanceStaffRow) => {
    setDetailState({
      staffName: row.staff.fullName || row.staff.email || row.staff.id,
      roleLabel: ROLE_LABELS[row.staff.role],
      contractorName: row.staff.contractorName || 'Internal',
      attendance: row.attendance,
      activeLeave: row.activeLeave,
      lastLocation: row.lastLocation,
    });
  };

  const dateRangeLabel = isRange
    ? `${formatDateWIB(dateFrom)} – ${formatDateWIB(dateTo)}`
    : formatDateWIB(dateTo);

  return (
    <div className="space-y-4">
      <AttendanceCard onChanged={() => void loadData()} />

      {error && (
        <div className="bg-status-cancel-bg border border-status-cancel-border rounded-[10px] px-4 py-3 text-[12px] text-status-cancel">
          {error}
        </div>
      )}

      {canMonitor && (
        <>
          {/* Ringkasan metrik harian / rentang */}
          <section className="grid grid-cols-2 md:grid-cols-5 tactile-card rounded-[18px] divide-y md:divide-y-0 md:divide-x divide-border overflow-hidden">
            <div className="px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Total Staf</div>
              <div className="font-display text-[20px] font-semibold text-ink tabular-nums mt-0.5">
                {summary.total}
              </div>
            </div>
            <div className="px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Online Sekarang</div>
              <div className="font-display text-[20px] font-semibold text-status-done tabular-nums mt-0.5">
                {summary.onlineCount}
              </div>
            </div>
            <div className="px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Sudah Absen Masuk</div>
              <div className="font-display text-[20px] font-semibold text-primary tabular-nums mt-0.5">
                {summary.presentCount}
              </div>
            </div>
            <div className="px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Belum Absen</div>
              <div className="font-display text-[20px] font-semibold text-status-pending tabular-nums mt-0.5">
                {summary.absentCount}
              </div>
            </div>
            <div className="px-4 py-3.5 col-span-2 md:col-span-1">
              <div className="text-[12px] text-ink-muted">Cuti Disetujui</div>
              <div className="font-display text-[20px] font-semibold text-status-info tabular-nums mt-0.5">
                {summary.leaveCount}
              </div>
            </div>
          </section>

          {/* Daftar Staff Online (Realtime Presence + heartbeat GPS 5 mnt) */}
          <section className="tactile-card rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[13px] font-semibold text-ink">
                  Staff Online Saat Ini
                </h2>
                <p className="text-[12px] text-ink-muted tabular-nums">
                  Realtime Presence {presenceReady ? 'terhubung' : 'menghubungkan...'} · auto-refresh 60 dtk
                  {lastUpdatedAt ? ` · diperbarui ${formatDateTimeWIB(lastUpdatedAt)}` : ''}
                </p>
              </div>
              <span className="status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center font-semibold border bg-status-done-bg border-status-done-border text-status-done tabular-nums">
                {onlineStaffRows.length > 0 ? onlineStaffRows.length : onlineUsers.length} aktif
              </span>
            </div>

            {onlineStaffRows.length === 0 ? (
              <div className="px-4 py-4 text-[12px] text-ink-muted">
                {isPreviewMode
                  ? 'Mode pratinjau: status staff online memerlukan koneksi Supabase Realtime.'
                  : 'Belum ada staf terdeteksi online pada sesi ini.'}
              </div>
            ) : (
              <div className="px-4 py-3 flex flex-wrap gap-2 text-[12px]">
                {onlineStaffRows.map((row) => {
                  const signals: string[] = [];
                  if (row.presenceOnline) signals.push('Presence');
                  if (row.locationOnline) signals.push('GPS ≤5m');
                  return (
                    <button
                      key={row.staff.id}
                      type="button"
                      onClick={() => openRowDetail(row)}
                      className="tactile-control min-h-[44px] px-3 rounded-[10px] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="font-medium text-ink">
                        {row.staff.fullName || row.staff.email || 'Staf'}
                      </span>
                      <span className="text-ink-muted" aria-hidden="true">·</span>
                      <span className="text-ink-secondary">{ROLE_LABELS[row.staff.role]}</span>
                      <span className="status-badge-tactile rounded-[8px] px-2 inline-flex items-center font-semibold border bg-status-done-bg border-status-done-border text-status-done">
                        {signals.join(' + ')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Filter & Monitoring Absensi */}
          <section className="tactile-card rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-border space-y-2.5">
              {/* Preset rentang tanggal + tanggal custom */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-secondary border border-border"
                  role="group"
                  aria-label="Preset rentang tanggal absensi"
                >
                  {(
                    [
                      ['today', 'Hari Ini'],
                      ['7d', '7 Hari'],
                      ['30d', '30 Hari'],
                    ] as Array<['today' | '7d' | '30d', string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyPreset(id)}
                      className={`px-3 min-h-[44px] rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        datePreset === id
                          ? 'bg-surface text-primary shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <input
                  type="date"
                  aria-label="Tanggal absensi"
                  value={dateTo}
                  onChange={(e) => {
                    const nextDate = e.target.value || getTodayIsoWIB();
                    setDatePreset('custom');
                    setDateFrom(nextDate);
                    setDateTo(nextDate);
                  }}
                  className="tactile-control min-h-[44px] px-3 text-[12px] rounded-[10px] text-ink tabular-nums flex-1 sm:flex-none min-w-[140px]"
                />

                <span className="text-[12px] text-ink-muted tabular-nums ml-auto">
                  {filteredRows.length} staf · {dateRangeLabel}
                </span>
              </div>

              {/* Filter & aksi */}
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter kontraktor"
                  value={contractorFilter}
                  onChange={(e) => setContractorFilter(e.target.value)}
                  className="tactile-control min-h-[44px] px-3 text-[12px] rounded-[10px] text-ink flex-1 sm:flex-none min-w-[150px]"
                >
                  <option value="">Semua Kontraktor</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter peran"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | AppRole)}
                  className="tactile-control min-h-[44px] px-3 text-[12px] rounded-[10px] text-ink flex-1 sm:flex-none min-w-[130px]"
                >
                  <option value="all">Semua Peran</option>
                  <option value="installer">Installer</option>
                  <option value="leader">Leader</option>
                  <option value="dispatch">Dispatch</option>
                  <option value="superadmin">Superadmin</option>
                </select>

                <select
                  aria-label="Filter status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as 'all' | 'online' | 'present' | 'out' | 'absent' | 'leave',
                    )
                  }
                  className="tactile-control min-h-[44px] px-3 text-[12px] rounded-[10px] text-ink flex-1 sm:flex-none min-w-[145px]"
                >
                  <option value="all">Semua Status</option>
                  <option value="online">Online Sekarang</option>
                  <option value="present">Sudah Absen Masuk</option>
                  <option value="out">Sudah Pulang</option>
                  <option value="absent">Belum Absen</option>
                  <option value="leave">Sedang Cuti</option>
                </select>

                <div className="relative flex-1 min-w-[190px]">
                  <Search
                    className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama, email, kontraktor..."
                    className="tactile-control w-full min-h-[44px] pl-9 pr-3 text-[12px] rounded-[10px] text-ink"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    exportAttendanceSnapshotExcel(
                      filteredRows.map((row) => {
                        const badge = getAttendanceBadgeMeta(row);
                        return {
                          staffName: row.staff.fullName || row.staff.email || row.staff.id,
                          email: row.staff.email,
                          role: ROLE_LABELS[row.staff.role],
                          contractorName: row.staff.contractorName || 'Internal',
                          isOnline: row.isOnline,
                          statusText: badge.label,
                          attendance: row.attendance,
                        };
                      }),
                      dateTo,
                    )
                  }
                  disabled={filteredRows.length === 0}
                  className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12px] font-semibold text-ink inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 w-full sm:w-auto"
                >
                  <Download className="w-4 h-4" strokeWidth={1.75} />
                  <span>Export Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => void loadData()}
                  disabled={loading}
                  className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12px] font-semibold text-ink inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 w-full sm:w-auto"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-secondary border-b border-border text-ink-muted">
                    <th className="px-4 py-2.5 font-medium">Staf</th>
                    <th className="px-3 py-2.5 font-medium">Peran / Kontraktor</th>
                    <th className="px-3 py-2.5 font-medium">Online</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">
                      {isRange ? 'Kehadiran / Terakhir' : 'Masuk (WIB)'}
                    </th>
                    <th className="px-3 py-2.5 font-medium">Pulang (WIB)</th>
                    <th className="px-3 py-2.5 font-medium">Durasi</th>
                    <th className="px-3 py-2.5 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading && filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-ink-muted">
                        Memuat data absensi...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-ink-muted">
                        {isPreviewMode
                          ? 'Mode pratinjau: hubungkan Supabase untuk menampilkan data absensi.'
                          : 'Tidak ada data staf yang cocok dengan filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const att = row.attendance;
                      const staffName = row.staff.fullName || row.staff.email || row.staff.id;
                      const badge = getAttendanceBadgeMeta(row);
                      const durationEndMs = att?.outAt
                        ? new Date(att.outAt).getTime()
                        : att?.workDate === getTodayIsoWIB()
                          ? Date.now()
                          : null;
                      const duration =
                        att?.inAt && durationEndMs !== null
                          ? formatWorkDuration(att.inAt, durationEndMs)
                          : '—';

                      return (
                        <tr
                          key={row.staff.id}
                          onClick={() => openRowDetail(row)}
                          className="hover:bg-hover cursor-pointer"
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-ink">{staffName}</div>
                            {row.staff.email && (
                              <div className="text-ink-muted">{row.staff.email}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="text-ink">{ROLE_LABELS[row.staff.role]}</div>
                            <div className="text-ink-muted">
                              {row.staff.contractorName || 'Internal'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {row.isOnline ? (
                              <div className="space-y-1">
                                <span className="status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center font-semibold border bg-status-done-bg border-status-done-border text-status-done">
                                  Online
                                </span>
                                <div className="text-[11px] text-ink-muted">
                                  {[
                                    row.presenceOnline ? 'Presence' : null,
                                    row.locationOnline ? 'GPS ≤5m' : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span className="status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center font-semibold border bg-status-neutral-bg border-status-neutral-border text-status-neutral">
                                  Offline
                                </span>
                                {row.lastLocation && (
                                  <div className="text-[11px] text-ink-muted tabular-nums">
                                    {formatDateTimeWIB(row.lastLocation.recordedAt)}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center font-semibold border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {isRange ? (
                              <div>
                                <div className="font-medium text-ink">{row.daysInRange} hari hadir</div>
                                <div className="text-[11px] text-ink-muted">
                                  {att?.inAt ? formatDateTimeWIB(att.inAt) : '—'}
                                </div>
                              </div>
                            ) : att?.inAt ? (
                              formatDateTimeWIB(att.inAt)
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {att?.outAt ? formatDateTimeWIB(att.outAt) : '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {duration}
                          </td>
                          <td
                            className="px-3 py-2.5 whitespace-nowrap text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openRowDetail(row)}
                                className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void openStaffHistory(row.staff)}
                                className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Riwayat</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (< md) */}
            <div className="md:hidden p-2.5 bg-background space-y-2.5">
              {loading && filteredRows.length === 0 ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div key={`att-skel-${idx}`} className="tactile-card rounded-[14px] p-3.5 space-y-2">
                    <div className="h-4 w-2/3 rounded-[8px] skeleton-shimmer" />
                    <div className="h-3 w-1/2 rounded-[8px] skeleton-shimmer" />
                    <div className="h-10 w-full rounded-[10px] skeleton-shimmer" />
                  </div>
                ))
              ) : filteredRows.length === 0 ? (
                <div className="tactile-card rounded-[14px] p-6 text-center text-[12.5px] text-ink-muted">
                  {isPreviewMode
                    ? 'Mode pratinjau: hubungkan Supabase untuk menampilkan data absensi.'
                    : 'Tidak ada data staf yang cocok dengan filter.'}
                </div>
              ) : (
                filteredRows.map((row) => {
                  const att = row.attendance;
                  const staffName = row.staff.fullName || row.staff.email || row.staff.id;
                  const badge = getAttendanceBadgeMeta(row);
                  const durationEndMs = att?.outAt
                    ? new Date(att.outAt).getTime()
                    : att?.workDate === getTodayIsoWIB()
                      ? Date.now()
                      : null;
                  const duration =
                    att?.inAt && durationEndMs !== null
                      ? formatWorkDuration(att.inAt, durationEndMs)
                      : '—';

                  return (
                    <article
                      key={row.staff.id}
                      className="tactile-card rounded-[14px] p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-[13.5px] text-ink truncate">
                            {staffName}
                          </div>
                          <div className="text-[11.5px] text-ink-muted truncate mt-0.5">
                            {ROLE_LABELS[row.staff.role]} · {row.staff.contractorName || 'Internal'}
                          </div>
                        </div>
                        <div className="flex flex-wrap justify-end gap-1 shrink-0">
                          <span
                            className={`status-badge-tactile rounded-[8px] px-2 inline-flex items-center font-semibold border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {row.isOnline && (
                            <span className="status-badge-tactile rounded-[8px] px-2 inline-flex items-center font-semibold border bg-status-done-bg border-status-done-border text-status-done">
                              Online
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border text-[12px]">
                        <div>
                          <div className="text-[11px] text-ink-muted">
                            {isRange ? 'Hadir' : 'Masuk'}
                          </div>
                          <div className="font-medium text-ink tabular-nums mt-0.5">
                            {isRange
                              ? `${row.daysInRange} hr`
                              : att?.inAt
                                ? formatDateTimeWIB(att.inAt)
                                : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-ink-muted">Pulang</div>
                          <div className="text-ink-secondary tabular-nums mt-0.5">
                            {att?.outAt ? formatDateTimeWIB(att.outAt) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-ink-muted">Durasi</div>
                          <div className="text-ink-secondary tabular-nums mt-0.5">{duration}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                        <button
                          type="button"
                          onClick={() => openRowDetail(row)}
                          className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-4 h-4" strokeWidth={1.75} />
                          <span>Detail & Peta</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openStaffHistory(row.staff)}
                          className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <History className="w-4 h-4" strokeWidth={1.75} />
                          <span>Riwayat</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}

      {/* Riwayat Pribadi (14 hari terakhir) */}
      <section className="tactile-card rounded-[18px] overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
          <h2 className="font-display text-[13px] font-semibold text-ink">
            Riwayat Absensi Saya (14 Hari Terakhir)
          </h2>
          <span className="text-[12px] text-ink-muted tabular-nums">{myHistory.length} baris</span>
        </div>

        {/* Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-secondary border-b border-border text-ink-muted">
                <th className="px-4 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">Masuk (WIB)</th>
                <th className="px-3 py-2 font-medium">Pulang (WIB)</th>
                <th className="px-3 py-2 font-medium">Koordinat Masuk</th>
                <th className="px-3 py-2 font-medium text-right">Bukti & Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {myHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                    Belum ada riwayat absensi tercatat.
                  </td>
                </tr>
              ) : (
                myHistory.map((item) => (
                  <tr key={`${item.staffId}-${item.workDate}`} className="hover:bg-hover">
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums text-ink font-medium">
                      {formatDateWIB(item.workDate)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-ink-secondary">
                      {item.inAt ? formatDateTimeWIB(item.inAt) : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-ink-secondary">
                      {item.outAt ? formatDateTimeWIB(item.outAt) : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-ink-secondary">
                      {item.lat !== null && item.lng !== null
                        ? formatCoords(item.lat, item.lng)
                        : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailState({
                              staffName: user?.fullName || user?.email || 'Saya',
                              roleLabel: user ? ROLE_LABELS[user.role] : '',
                              contractorName: null,
                              attendance: item,
                              activeLeave: null,
                              lastLocation: null,
                            })
                          }
                          className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Detail</span>
                        </button>
                        {item.selfiePath && (
                          <button
                            type="button"
                            disabled={selfieLoadingId === `hist-in-${item.workDate}`}
                            onClick={() =>
                              void openSelfie(
                                item.selfiePath,
                                `hist-in-${item.workDate}`,
                                'Selfie Absen Masuk',
                                formatDateWIB(item.workDate),
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Masuk</span>
                          </button>
                        )}
                        {item.outSelfiePath && (
                          <button
                            type="button"
                            disabled={selfieLoadingId === `hist-out-${item.workDate}`}
                            onClick={() =>
                              void openSelfie(
                                item.outSelfiePath,
                                `hist-out-${item.workDate}`,
                                'Selfie Absen Pulang',
                                formatDateWIB(item.workDate),
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Pulang</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden p-2.5 bg-background space-y-2.5">
          {myHistory.length === 0 ? (
            <div className="tactile-card rounded-[14px] p-5 text-center text-[12px] text-ink-muted">
              Belum ada riwayat absensi tercatat.
            </div>
          ) : (
            myHistory.map((item) => {
              const durationEndMs = item.outAt
                ? new Date(item.outAt).getTime()
                : item.workDate === getTodayIsoWIB()
                  ? Date.now()
                  : null;
              const duration =
                item.inAt && durationEndMs !== null
                  ? formatWorkDuration(item.inAt, durationEndMs)
                  : '—';

              return (
                <article
                  key={`${item.staffId}-${item.workDate}`}
                  className="tactile-card rounded-[14px] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[13px] text-ink tabular-nums">
                      {formatDateWIB(item.workDate)}
                    </span>
                    <span className="text-[12px] text-ink-secondary tabular-nums">{duration}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[12px] pt-2 border-t border-border tabular-nums">
                    <div>
                      <div className="text-[11px] text-ink-muted">Masuk</div>
                      <div className="text-ink">
                        {item.inAt ? formatDateTimeWIB(item.inAt) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-ink-muted">Pulang</div>
                      <div className="text-ink">
                        {item.outAt ? formatDateTimeWIB(item.outAt) : '—'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailState({
                        staffName: user?.fullName || user?.email || 'Saya',
                        roleLabel: user ? ROLE_LABELS[user.role] : '',
                        contractorName: null,
                        attendance: item,
                        activeLeave: null,
                        lastLocation: null,
                      })
                    }
                    className="w-full tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4" strokeWidth={1.75} />
                    <span>Lihat Detail, Selfie & Peta</span>
                  </button>
                </article>
              );
            })
          )}
        </div>
      </section>

      {/* Drawer Riwayat per Orang (30 Hari) */}
      {historyStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Riwayat Absensi ${historyStaff.fullName || historyStaff.email}`}
          className="fixed inset-0 z-50 flex justify-end bg-deep/40"
          onClick={() => setHistoryStaff(null)}
        >
          <div
            className="w-full max-w-lg bg-surface border-l border-border h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-[15px] font-semibold text-ink truncate">
                  {historyStaff.fullName || historyStaff.email || historyStaff.id}
                </h2>
                <p className="text-[12px] text-ink-muted truncate mt-0.5">
                  Riwayat Absensi 30 Hari · {ROLE_LABELS[historyStaff.role]} ·{' '}
                  {historyStaff.contractorName || 'Internal'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStaff(null)}
                aria-label="Tutup riwayat staf"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-background space-y-2.5">
              {historyError && (
                <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3.5 py-2.5 text-[12px] text-status-cancel">
                  {historyError}
                </div>
              )}

              {historyLoading ? (
                <div className="py-10 text-center text-[12.5px] text-ink-muted">
                  Memuat riwayat absensi 30 hari...
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="tactile-card rounded-[14px] p-6 text-center text-[12.5px] text-ink-muted">
                  Belum ada catatan absensi dalam 30 hari terakhir.
                </div>
              ) : (
                historyRecords.map((rec) => {
                  const durationEndMs = rec.outAt
                    ? new Date(rec.outAt).getTime()
                    : rec.workDate === getTodayIsoWIB()
                      ? Date.now()
                      : null;
                  const duration =
                    rec.inAt && durationEndMs !== null
                      ? formatWorkDuration(rec.inAt, durationEndMs)
                      : '—';
                  return (
                    <article
                      key={`${rec.staffId}-${rec.workDate}`}
                      className="tactile-card rounded-[14px] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[13px] text-ink tabular-nums">
                          {formatDateWIB(rec.workDate)}
                        </span>
                        <span className="status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center font-semibold border bg-status-done-bg border-status-done-border text-status-done tabular-nums">
                          {duration}
                        </span>
                      </div>
                      <div className="text-[12px] text-ink-secondary tabular-nums">
                        Masuk: {rec.inAt ? formatDateTimeWIB(rec.inAt) : '—'} · Pulang:{' '}
                        {rec.outAt ? formatDateTimeWIB(rec.outAt) : '—'}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailState({
                              staffName:
                                historyStaff.fullName || historyStaff.email || historyStaff.id,
                              roleLabel: ROLE_LABELS[historyStaff.role],
                              contractorName: historyStaff.contractorName || 'Internal',
                              attendance: rec,
                              activeLeave: null,
                              lastLocation: locationsMap.get(historyStaff.id) ?? null,
                            })
                          }
                          className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Detail & Peta</span>
                        </button>
                        {rec.lat !== null && rec.lng !== null && (
                          <a
                            href={buildGoogleMapsUrl({ lat: rec.lat, lng: rec.lng })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink-secondary text-[12px] font-medium inline-flex items-center gap-1"
                          >
                            <span>Maps</span>
                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox selfie cepat */}
      {selfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selfieModal.title}
          className="fixed inset-0 z-50 bg-deep/75 flex items-center justify-center p-4"
          onClick={() => setSelfieModal(null)}
        >
          <div
            className="tactile-card rounded-[18px] max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-[13px] font-semibold text-ink truncate">
                  {selfieModal.title}
                </div>
                <div className="text-[11px] text-ink-muted truncate">{selfieModal.subtitle}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelfieModal(null)}
                aria-label="Tutup foto"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-deep">
              <img
                src={selfieModal.url}
                alt={selfieModal.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Absensi + Peta Leaflet */}
      <AttendanceDetailModal
        open={detailState !== null}
        staffName={detailState?.staffName ?? ''}
        roleLabel={detailState?.roleLabel}
        contractorName={detailState?.contractorName}
        attendance={detailState?.attendance ?? null}
        activeLeave={detailState?.activeLeave ?? null}
        lastLocation={detailState?.lastLocation ?? null}
        onClose={() => setDetailState(null)}
      />
    </div>
  );
}
