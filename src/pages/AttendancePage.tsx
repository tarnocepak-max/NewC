import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { ExternalLink, Image as ImageIcon, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { ROLE_LABELS } from '../config/navigation';
import { AttendanceCard } from '../components/installer/AttendanceCard';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { GlowButton } from '../components/ui';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import { buildGoogleMapsUrl, formatCoords, formatWorkDuration } from '../lib/geo';
import { fetchAttendanceHistoryForStaff } from '../lib/leaderOps';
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

export function AttendancePage() {
  const { user, accessToken, isPreviewMode } = useAuth();
  const { onlineUserIds, onlineUsers, presenceReady } = usePresence();

  const canMonitor =
    user?.role === 'superadmin' || user?.role === 'dispatch' || user?.role === 'leader';

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIsoWIB());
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

  const [selfieModal, setSelfieModal] = useState<{ title: string; subtitle: string; url: string } | null>(
    null,
  );
  const [selfieLoadingId, setSelfieLoadingId] = useState<string | null>(null);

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
        return;
      }

      const [staffRes, attRes, leaveRes, locRes, histRes] = await Promise.all([
        fetchAllStaffDirectory(user, accessToken),
        fetchAllAttendanceByDate(selectedDate),
        fetchLeavesInRange(selectedDate, selectedDate),
        fetchLatestInstallerLocations(600),
        historyPromise,
      ]);

      setStaffList(staffRes.staff);
      setContractors(staffRes.contractors);
      setAttendanceRecords(attRes.records);
      setLeaves(leaveRes.leaves);
      setLocationsMap(locRes.byStaffId);
      setMyHistory(histRes.records);

      const firstErr = staffRes.error || attRes.error || leaveRes.error || locRes.error;
      if (firstErr) setError(firstErr);
    } finally {
      setLoading(false);
    }
  }, [accessToken, canMonitor, isPreviewMode, selectedDate, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const rows = useMemo<AttendanceStaffRow[]>(() => {
    const attByStaff = new Map<string, AttendanceRecord>();
    for (const rec of attendanceRecords) attByStaff.set(rec.staffId, rec);

    const leaveByStaff = new Map<string, LeaveRecord>();
    for (const lv of leaves) {
      if (lv.status.trim().toLowerCase() === 'approved') {
        leaveByStaff.set(lv.staffId, lv);
      }
    }

    const nowMs = Date.now();
    return staffList.map((staff) => {
      const attendance = attByStaff.get(staff.id) ?? null;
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
          {/* Ringkasan metrik harian */}
          <section className="grid grid-cols-2 md:grid-cols-5 tactile-card kpi-lift-strip rounded-[18px] divide-y md:divide-y-0 md:divide-x divide-border">
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3.5 rounded-tl-[17px] md:rounded-l-[17px]">
              <div className="text-[12px] text-ink-muted">Total Staf</div>
              <div className="font-display text-[20px] font-semibold text-ink tabular-nums mt-0.5">
                {summary.total}
              </div>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3.5 rounded-tr-[17px] md:rounded-tr-none">
              <div className="text-[12px] text-ink-muted">Online Sekarang</div>
              <div className="font-display text-[20px] font-semibold text-status-done tabular-nums mt-0.5">
                {summary.onlineCount}
              </div>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Sudah Absen Masuk</div>
              <div className="font-display text-[20px] font-semibold text-primary tabular-nums mt-0.5">
                {summary.presentCount}
              </div>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3.5">
              <div className="text-[12px] text-ink-muted">Belum Absen</div>
              <div className="font-display text-[20px] font-semibold text-status-pending tabular-nums mt-0.5">
                {summary.absentCount}
              </div>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3.5 col-span-2 md:col-span-1 rounded-b-[17px] md:rounded-bl-none md:rounded-r-[17px]">
              <div className="text-[12px] text-ink-muted">Cuti Disetujui</div>
              <div className="font-display text-[20px] font-semibold text-status-info tabular-nums mt-0.5">
                {summary.leaveCount}
              </div>
            </KpiLiftBox>
          </section>

          {/* Daftar Staff Online (Realtime Presence + heartbeat GPS 5 mnt) */}
          <section className="tactile-card rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[13px] font-semibold text-ink">
                  Staff Online Saat Ini
                </h2>
                <p className="text-[12px] text-ink-muted">
                  Realtime Presence {presenceReady ? 'terhubung' : 'menghubungkan...'} · heartbeat lokasi installer 5 menit terakhir
                </p>
              </div>
              <span className="text-[12px] text-ink-secondary tabular-nums">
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
              <div className="px-4 py-2.5 flex flex-wrap gap-x-6 gap-y-2 text-[12px]">
                {onlineStaffRows.map((row) => {
                  const signals: string[] = [];
                  if (row.presenceOnline) signals.push('Presence');
                  if (row.locationOnline) signals.push('GPS ≤5m');
                  return (
                    <div key={row.staff.id} className="inline-flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-ink">
                        {row.staff.fullName || row.staff.email || 'Staf'}
                      </span>
                      <span className="text-ink-muted" aria-hidden="true">·</span>
                      <span className="text-ink-secondary">{ROLE_LABELS[row.staff.role]}</span>
                      <span className="text-ink-muted" aria-hidden="true">·</span>
                      <span className="text-status-done">{signals.join(' + ')}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Filter & Tabel Monitoring Absensi */}
          <section className="neu-table-panel neu-mobile-seamless">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                aria-label="Tanggal absensi"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="tactile-control min-h-[44px] px-3 text-[12px] rounded-[10px] text-ink tabular-nums flex-1 sm:flex-none min-w-[140px]"
              />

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

              <div className="mj-search-morph mj-search-morph-wrap relative flex-1 min-w-[190px]">
                <Search
                  className="mj-search-morph-icon w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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

              <GlowButton
                type="button"
                isLightSurface
                outerGlowColor="#9D5CFF"
                onClick={() => void loadData()}
                disabled={loading}
                className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12px] font-semibold text-ink inline-flex items-center justify-center whitespace-nowrap cursor-pointer disabled:opacity-60 w-full sm:w-auto"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Segarkan</span>
              </GlowButton>
            </div>

            <div className={`${TABLE_MOBILE_BLOCK} py-2 px-1 neu-card-list`}>
              {loading && filteredRows.length === 0 ? (
                <div className="neu-card px-4 py-8 text-center text-[12px] text-ink-muted">
                  Memuat data absensi...
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="neu-card px-4 py-8 text-center text-[12px] text-ink-muted">
                  {isPreviewMode
                    ? 'Mode pratinjau: hubungkan Supabase untuk menampilkan data absensi.'
                    : 'Tidak ada data staf yang cocok dengan filter.'}
                </div>
              ) : (
                filteredRows.map((row) => {
                  const att = row.attendance;
                  const staffName = row.staff.fullName || row.staff.email || row.staff.id;
                  let statusText = 'Belum Absen';
                  let statusClass = 'text-status-pending bg-status-pending-bg';
                  if (att?.outAt) {
                    statusText = 'Selesai';
                    statusClass = 'text-ink-secondary bg-secondary';
                  } else if (att?.inAt) {
                    statusText = 'Hadir';
                    statusClass = 'text-status-done bg-status-done-bg';
                  } else if (row.activeLeave) {
                    statusText = `Cuti (${row.activeLeave.kind})`;
                    statusClass = 'text-ink-secondary bg-secondary';
                  }

                  const duration = att?.inAt
                    ? formatWorkDuration(
                        att.inAt,
                        att.outAt ? new Date(att.outAt).getTime() : Date.now(),
                      )
                    : '—';

                  return (
                    <article key={row.staff.id} className="neu-card space-y-3">
                      <div className="neu-card-header">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold text-ink truncate">{staffName}</div>
                          <div className="text-[11.5px] text-ink-secondary truncate">
                            {ROLE_LABELS[row.staff.role]} · {row.staff.contractorName || 'Internal'}
                          </div>
                        </div>
                        <span className={`neu-inset-badge text-[11px] font-semibold ${statusClass}`}>
                          {statusText}
                        </span>
                      </div>
                      <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Masuk</div>
                          <div className="mt-0.5 font-bold text-ink tabular-nums truncate">{att?.inAt ? formatDateTimeWIB(att.inAt) : '—'}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Pulang</div>
                          <div className="mt-0.5 font-bold text-ink tabular-nums truncate">{att?.outAt ? formatDateTimeWIB(att.outAt) : '—'}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Durasi</div>
                          <div className="mt-0.5 font-bold text-ink tabular-nums truncate">{duration}</div>
                        </div>
                      </div>
                      <MobileCardDetails>
                        {row.staff.email && <MobileDetailRow label="Email" value={row.staff.email} />}
                        <MobileDetailRow
                          label="Online"
                          value={
                            row.isOnline ? (
                              <span className="text-status-done font-medium">
                                Online
                                {[row.presenceOnline ? 'Presence' : null, row.locationOnline ? 'GPS ≤5m' : null]
                                  .filter(Boolean)
                                  .join(' · ')
                                  ? ` (${[row.presenceOnline ? 'Presence' : null, row.locationOnline ? 'GPS ≤5m' : null]
                                      .filter(Boolean)
                                      .join(' · ')})`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-ink-muted">
                                Offline{row.lastLocation ? ` · ${formatDateTimeWIB(row.lastLocation.recordedAt)}` : ''}
                              </span>
                            )
                          }
                        />
                      </MobileCardDetails>
                      {(att || row.lastLocation) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {att?.selfiePath && (
                            <button
                              type="button"
                              disabled={selfieLoadingId === `${row.staff.id}-in`}
                              onClick={() =>
                                void openSelfie(
                                  att.selfiePath,
                                  `${row.staff.id}-in`,
                                  `Selfie Masuk · ${staffName}`,
                                  `${formatDateWIB(att.workDate)} · ${att.inAt ? formatDateTimeWIB(att.inAt) : '—'}`,
                                )
                              }
                              className="tactile-control min-h-[38px] px-3 rounded-[8px] text-primary text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Masuk</span>
                            </button>
                          )}
                          {att?.outSelfiePath && (
                            <button
                              type="button"
                              disabled={selfieLoadingId === `${row.staff.id}-out`}
                              onClick={() =>
                                void openSelfie(
                                  att.outSelfiePath,
                                  `${row.staff.id}-out`,
                                  `Selfie Pulang · ${staffName}`,
                                  `${formatDateWIB(att.workDate)} · ${att.outAt ? formatDateTimeWIB(att.outAt) : '—'}`,
                                )
                              }
                              className="tactile-control min-h-[38px] px-3 rounded-[8px] text-primary text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Pulang</span>
                            </button>
                          )}
                          {att && att.lat !== null && att.lng !== null && (
                            <a
                              href={buildGoogleMapsUrl({ lat: att.lat, lng: att.lng })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tactile-control min-h-[38px] px-3 rounded-[8px] text-ink-secondary hover:text-primary text-[12px] inline-flex items-center gap-1"
                            >
                              <span>GPS</span>
                              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </a>
                          )}
                          {!att && row.lastLocation && (
                            <a
                              href={buildGoogleMapsUrl({
                                lat: row.lastLocation.lat,
                                lng: row.lastLocation.lng,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tactile-control min-h-[38px] px-3 rounded-[8px] text-ink-secondary hover:text-primary text-[12px] inline-flex items-center gap-1"
                            >
                              <span>Lokasi Terakhir</span>
                              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-secondary border-b border-border text-ink-muted">
                    <th className="px-4 py-2 font-medium">Staf</th>
                    <th className="px-3 py-2 font-medium">Peran / Kontraktor</th>
                    <th className="px-3 py-2 font-medium">Online</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Masuk (WIB)</th>
                    <th className="px-3 py-2 font-medium">Pulang (WIB)</th>
                    <th className="px-3 py-2 font-medium">Durasi</th>
                    <th className="px-3 py-2 font-medium">Bukti & Lokasi</th>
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
                      let statusText = 'Belum Absen';
                      let statusClass = 'text-status-pending';
                      if (att?.outAt) {
                        statusText = 'Selesai (Pulang)';
                        statusClass = 'text-ink-secondary';
                      } else if (att?.inAt) {
                        statusText = 'Hadir';
                        statusClass = 'text-status-done font-medium';
                      } else if (row.activeLeave) {
                        statusText = `Cuti (${row.activeLeave.kind})`;
                        statusClass = 'text-ink-secondary';
                      }

                      const duration = att?.inAt
                        ? formatWorkDuration(
                            att.inAt,
                            att.outAt ? new Date(att.outAt).getTime() : Date.now(),
                          )
                        : '—';

                      return (
                        <tr key={row.staff.id} className="table-row-hover">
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
                              <div className="text-status-done font-medium">
                                Online
                                <div className="text-[11px] font-normal text-ink-muted">
                                  {[
                                    row.presenceOnline ? 'Presence' : null,
                                    row.locationOnline ? 'GPS ≤5m' : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ) : (
                              <div className="text-ink-muted">
                                Offline
                                {row.lastLocation && (
                                  <div className="text-[11px] tabular-nums">
                                    {formatDateTimeWIB(row.lastLocation.recordedAt)}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className={`px-3 py-2.5 whitespace-nowrap ${statusClass}`}>
                            {statusText}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {att?.inAt ? formatDateTimeWIB(att.inAt) : '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {att?.outAt ? formatDateTimeWIB(att.outAt) : '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {duration}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {att ? (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                {att.selfiePath && (
                                  <GlowButton
                                    type="button"
                                    isLightSurface
                                    outerGlowColor="#9D5CFF"
                                    disabled={selfieLoadingId === `${row.staff.id}-in`}
                                    onClick={() =>
                                      void openSelfie(
                                        att.selfiePath,
                                        `${row.staff.id}-in`,
                                        `Selfie Masuk · ${staffName}`,
                                        `${formatDateWIB(att.workDate)} · ${att.inAt ? formatDateTimeWIB(att.inAt) : '—'}`,
                                      )
                                    }
                                    className="tactile-control min-h-[44px] px-2.5 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    <span>Masuk</span>
                                  </GlowButton>
                                )}
                                {att.outSelfiePath && (
                                  <GlowButton
                                    type="button"
                                    isLightSurface
                                    outerGlowColor="#9D5CFF"
                                    disabled={selfieLoadingId === `${row.staff.id}-out`}
                                    onClick={() =>
                                      void openSelfie(
                                        att.outSelfiePath,
                                        `${row.staff.id}-out`,
                                        `Selfie Pulang · ${staffName}`,
                                        `${formatDateWIB(att.workDate)} · ${att.outAt ? formatDateTimeWIB(att.outAt) : '—'}`,
                                      )
                                    }
                                    className="tactile-control min-h-[44px] px-2.5 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    <span>Pulang</span>
                                  </GlowButton>
                                )}
                                {att.lat !== null && att.lng !== null && (
                                  <a
                                    href={buildGoogleMapsUrl({ lat: att.lat, lng: att.lng })}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tactile-control min-h-[44px] px-2.5 rounded-[10px] text-ink-secondary hover:text-primary inline-flex items-center gap-1 tabular-nums"
                                  >
                                    <span>GPS</span>
                                    <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </a>
                                )}
                              </div>
                            ) : row.lastLocation ? (
                              <a
                                href={buildGoogleMapsUrl({
                                  lat: row.lastLocation.lat,
                                  lng: row.lastLocation.lng,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="tactile-control min-h-[44px] px-2.5 rounded-[10px] text-ink-secondary hover:text-primary inline-flex items-center gap-1 tabular-nums"
                              >
                                <span>Lokasi Terakhir</span>
                                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </a>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Riwayat Pribadi (14 hari terakhir) */}
      <section className="neu-table-panel neu-mobile-seamless">
        <div className="px-4 py-3 border-b border-[var(--neu-border)] flex items-center justify-between">
          <h2 className="font-display text-[13px] font-semibold text-ink">
            Riwayat Absensi Saya (14 Hari Terakhir)
          </h2>
          <span className="text-[12px] text-ink-muted tabular-nums">{myHistory.length} baris</span>
        </div>
        <div className={`${TABLE_MOBILE_BLOCK} py-2 px-1 neu-card-list`}>
          {myHistory.length === 0 ? (
            <div className="neu-card px-4 py-6 text-center text-[12px] text-ink-muted">
              Belum ada riwayat absensi tercatat.
            </div>
          ) : (
            myHistory.map((item) => (
              <article key={`${item.staffId}-${item.workDate}`} className="neu-card space-y-3">
                <div className="neu-card-header">
                  <div className="text-[13.5px] font-bold text-ink tabular-nums">
                    {formatDateWIB(item.workDate)}
                  </div>
                  <span className="neu-inset-badge text-[11px] font-semibold text-ink-secondary">
                    {item.outAt ? 'Selesai' : item.inAt ? 'Masuk' : '—'}
                  </span>
                </div>
                <div className="neu-summary-box neu-summary-box-grid-2 text-[12px]">
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Masuk</div>
                    <div className="mt-0.5 font-bold text-ink tabular-nums">{item.inAt ? formatDateTimeWIB(item.inAt) : '—'}</div>
                  </div>
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Pulang</div>
                    <div className="mt-0.5 font-bold text-ink tabular-nums">{item.outAt ? formatDateTimeWIB(item.outAt) : '—'}</div>
                  </div>
                </div>
                {item.lat !== null && item.lng !== null && (
                  <div className="text-[11px] text-ink-muted tabular-nums">
                    Koordinat: {formatCoords(item.lat, item.lng)}
                  </div>
                )}
                {(item.selfiePath || item.outSelfiePath) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {item.selfiePath && (
                      <button
                        type="button"
                        onClick={() =>
                          void openSelfie(
                            item.selfiePath,
                            `hist-in-${item.workDate}`,
                            'Selfie Absen Masuk',
                            formatDateWIB(item.workDate),
                          )
                        }
                        className="tactile-control min-h-[38px] px-3 rounded-[8px] text-primary text-[12px] font-medium inline-flex items-center cursor-pointer"
                      >
                        Selfie Masuk
                      </button>
                    )}
                    {item.outSelfiePath && (
                      <button
                        type="button"
                        onClick={() =>
                          void openSelfie(
                            item.outSelfiePath,
                            `hist-out-${item.workDate}`,
                            'Selfie Absen Pulang',
                            formatDateWIB(item.workDate),
                          )
                        }
                        className="tactile-control min-h-[38px] px-3 rounded-[8px] text-primary text-[12px] font-medium inline-flex items-center cursor-pointer"
                      >
                        Selfie Pulang
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-secondary border-b border-border text-ink-muted">
                <th className="px-4 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">Masuk (WIB)</th>
                <th className="px-3 py-2 font-medium">Pulang (WIB)</th>
                <th className="px-3 py-2 font-medium">Koordinat Masuk</th>
                <th className="px-3 py-2 font-medium text-right">Bukti</th>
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
                  <tr key={`${item.staffId}-${item.workDate}`} className="table-row-hover">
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
                      <div className="inline-flex items-center gap-3">
                        {item.selfiePath && (
                          <GlowButton
                            type="button"
                            isLightSurface
                            outerGlowColor="#9D5CFF"
                            onClick={() =>
                              void openSelfie(
                                item.selfiePath,
                                `hist-in-${item.workDate}`,
                                'Selfie Absen Masuk',
                                formatDateWIB(item.workDate),
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer"
                          >
                            Masuk
                          </GlowButton>
                        )}
                        {item.outSelfiePath && (
                          <GlowButton
                            type="button"
                            isLightSurface
                            outerGlowColor="#9D5CFF"
                            onClick={() =>
                              void openSelfie(
                                item.outSelfiePath,
                                `hist-out-${item.workDate}`,
                                'Selfie Absen Pulang',
                                formatDateWIB(item.workDate),
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer"
                          >
                            Pulang
                          </GlowButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selfieModal.title}
          className="fixed inset-0 z-lightbox bg-deep/75 flex items-center justify-center p-4"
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
                className="w-full max-h-[70dvh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
