import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { StatusText } from '../components/StatusText';
import { Calendar, Check, ChevronLeft, ChevronRight, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import { AttendanceCard } from '../components/installer/AttendanceCard';
import { MyAttendanceHistorySection } from '../components/attendance/MyAttendanceHistorySection';
import {
  LiquidSubmitButton,
  MobileCardDetails,
  OverflowTableContainer,
  type LiquidSubmitButtonHandle,
} from '../components/ui';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import {
  cancelOwnLeaveRequest,
  computeShiftForDate,
  createDefaultRosterSettings,
  createLeaveRequest,
  decideLeaveRequest,
  fetchAllStaffDirectory,
  fetchLeavesInRange,
  fetchRosterSettings,
  formatMonthLabelID,
  generateStaggeredOffsets,
  getMonthDatesIso,
  saveRosterSettings,
} from '../lib/opsPrompt6';
import {
  buildRosterDateTooltip,
  getLeadingWeekdayOffsetMonFirst,
  getRosterColumnThemeClass,
  getRosterHeaderThemeClass,
  getRosterStatusBadgeClass,
  hasRosterHolidayData,
  resolveRosterDateMeta,
  type RosterDisplayCode,
  type RosterHolidayMap,
} from '../lib/rosterDisplay';
import type {
  AppRole,
  ContractorRecord,
  LeaveRecord,
  RosterSettings,
  RosterShiftCode,
  StaffDirectoryRecord,
} from '../types/app';

type ScheduleTab = 'roster' | 'leaves' | 'auto';

const LEAVE_KINDS = ['Cuti Tahunan', 'Izin', 'Sakit', 'Keperluan Mendesak'];

function getInitialYearMonth(): { year: number; month: number } {
  const iso = getTodayIsoWIB();
  const [y, m] = iso.split('-').map(Number);
  return { year: y || 2026, month: m || 1 };
}

export function SchedulePage() {
  const { user, accessToken, isPreviewMode } = useAuth();
  const canManageRoster = user?.role === 'superadmin' || user?.role === 'leader';
  const canViewAllStaff =
    user?.role === 'superadmin' || user?.role === 'leader' || user?.role === 'dispatch';

  const [tab, setTab] = useState<ScheduleTab>('roster');
  const [ym, setYm] = useState(getInitialYearMonth);
  const [contractorFilter, setContractorFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [search, setSearch] = useState('');

  const [staffList, setStaffList] = useState<StaffDirectoryRecord[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [savedRoster, setSavedRoster] = useState<RosterSettings>(() =>
    createDefaultRosterSettings(),
  );
  const [draftRoster, setDraftRoster] = useState<RosterSettings>(() =>
    createDefaultRosterSettings(),
  );

  const [loading, setLoading] = useState(false);
  const [savingRoster, setSavingRoster] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState(0);

  // Leave form state
  const [leaveFrom, setLeaveFrom] = useState(() => getTodayIsoWIB());
  const [leaveTo, setLeaveTo] = useState(() => getTodayIsoWIB());
  const [leaveKind, setLeaveKind] = useState(LEAVE_KINDS[0]);
  const [leaveNote, setLeaveNote] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const leaveFormRef = useRef<HTMLFormElement | null>(null);
  const leaveSubmitRef = useRef<LiquidSubmitButtonHandle | null>(null);
  const [leaveFilterStatus, setLeaveFilterStatus] = useState<'all' | 'requested' | 'approved' | 'rejected'>(
    canManageRoster ? 'requested' : 'all',
  );
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const monthDates = useMemo(() => getMonthDatesIso(ym.year, ym.month), [ym.month, ym.year]);
  const monthStart = monthDates[0];
  const monthEnd = monthDates[monthDates.length - 1];
  const todayIso = getTodayIsoWIB();

  const loadData = useCallback(async () => {
    if (!user || isPreviewMode) return;
    setLoading(true);
    setError(null);

    try {
      const [staffRes, rosterRes, leavesRes] = await Promise.all([
        fetchAllStaffDirectory(user, accessToken),
        fetchRosterSettings(),
        fetchLeavesInRange(monthStart, monthEnd),
      ]);

      setStaffList(staffRes.staff);
      setContractors(staffRes.contractors);
      setSavedRoster(rosterRes.roster);
      setDraftRoster(rosterRes.roster);
      setLeaves(leavesRes.leaves);

      const firstErr = staffRes.error || rosterRes.error || leavesRes.error;
      if (firstErr) setError(firstErr);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isPreviewMode, monthEnd, monthStart, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const shiftMonth = (delta: number) => {
    setYm((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      while (m < 1) {
        m += 12;
        y -= 1;
      }
      while (m > 12) {
        m -= 12;
        y += 1;
      }
      return { year: y, month: m };
    });
  };

  const visibleStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((s) => {
      if (!canViewAllStaff && s.id !== user?.id) return false;
      if (contractorFilter && s.contractorId !== contractorFilter) return false;
      if (roleFilter !== 'all' && s.role !== roleFilter) return false;
      if (q) {
        const hay = `${s.fullName ?? ''} ${s.email} ${s.contractorName ?? ''} ${ROLE_LABELS[s.role]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [canViewAllStaff, contractorFilter, roleFilter, search, staffList, user?.id]);

  const staffById = useMemo(() => {
    const map = new Map<string, StaffDirectoryRecord>();
    for (const s of staffList) map.set(s.id, s);
    return map;
  }, [staffList]);

  const getLeaveForStaffDate = useCallback(
    (staffId: string, dateIso: string): LeaveRecord | null => {
      let pending: LeaveRecord | null = null;
      for (const lv of leaves) {
        if (lv.staffId !== staffId) continue;
        if (lv.dateFrom <= dateIso && dateIso <= lv.dateTo) {
          const st = lv.status.toLowerCase();
          if (st === 'approved') return lv;
          if (st === 'requested') pending = lv;
        }
      }
      return pending;
    },
    [leaves],
  );

  const cycleLen = Math.max(1, draftRoster.cycleWorkDays + draftRoster.cycleOffDays);

  const toggleManualOverride = (staffId: string, dateIso: string, roster: RosterSettings) => {
    if (!canManageRoster) return;
    const current = computeShiftForDate(staffId, dateIso, roster);
    const next: RosterShiftCode = current === 'K' ? 'L' : 'K';
    setDraftRoster((prev) => ({
      ...prev,
      manualOverrides: {
        ...prev.manualOverrides,
        [staffId]: {
          ...(prev.manualOverrides[staffId] ?? {}),
          [dateIso]: next,
        },
      },
    }));
    setFeedback(null);
  };

  const applyStaggerAuto = () => {
    const targetIds = visibleStaff.map((s) => s.id);
    if (targetIds.length === 0) return;
    const nextOffsets = generateStaggeredOffsets(
      targetIds,
      draftRoster.cycleWorkDays,
      draftRoster.cycleOffDays,
    );
    setDraftRoster((prev) => ({
      ...prev,
      staffOffsets: {
        ...prev.staffOffsets,
        ...nextOffsets,
      },
    }));
    setFeedback(
      `Pratinjau rotasi otomatis ${draftRoster.cycleWorkDays} kerja / ${draftRoster.cycleOffDays} libur diterapkan secara merata ke ${targetIds.length} staf. Klik Simpan Roster untuk menyimpan.`,
    );
  };

  const clearMonthOverrides = () => {
    setDraftRoster((prev) => {
      const nextOverrides: RosterSettings['manualOverrides'] = { ...prev.manualOverrides };
      for (const s of visibleStaff) {
        if (!nextOverrides[s.id]) continue;
        const copy = { ...nextOverrides[s.id] };
        for (const d of monthDates) delete copy[d];
        if (Object.keys(copy).length === 0) delete nextOverrides[s.id];
        else nextOverrides[s.id] = copy;
      }
      return { ...prev, manualOverrides: nextOverrides };
    });
    setFeedback('Koreksi manual pada bulan ini dibersihkan pada pratinjau.');
  };

  const handleSaveRoster = async () => {
    if (!user || !canManageRoster) return;
    setSavingRoster(true);
    setError(null);
    setFeedback(null);

    const res = await saveRosterSettings(draftRoster, user.fullName || user.email || user.id);
    setSavingRoster(false);
    if (!res.ok || !res.saved) {
      setError(res.error || 'Gagal menyimpan roster ke settings.roster.');
      return;
    }
    setSavedRoster(res.saved);
    setDraftRoster(res.saved);
    setFeedback('Roster berhasil disimpan ke settings.roster.');
  };

  const validateBeforeLeaveSubmit = (): boolean => {
    if (!user || isPreviewMode || leaveBusy) return false;
    if (leaveFormRef.current && !leaveFormRef.current.reportValidity()) {
      return false;
    }
    return true;
  };

  const handleSubmitLeave = async (): Promise<boolean> => {
    if (!user || isPreviewMode) return false;
    setLeaveBusy(true);
    setError(null);
    setFeedback(null);

    const res = await createLeaveRequest({
      staffId: user.id,
      dateFrom: leaveFrom,
      dateTo: leaveTo,
      kind: leaveKind,
      note: leaveNote,
    });
    setLeaveBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal mengajukan cuti.');
      return false;
    }
    return true;
  };

  const handleSubmitLeaveDone = (ok: boolean) => {
    if (!ok) return;
    setLeaveNote('');
    setFeedback('Pengajuan cuti berhasil dikirim dan menunggu persetujuan leader/superadmin.');
    void loadData();
  };

  const handleDecideLeave = async (leaveId: string, decision: 'approved' | 'rejected') => {
    if (!user || !canManageRoster) return;
    setDecidingId(leaveId);
    setError(null);
    setFeedback(null);

    const res = await decideLeaveRequest({
      leaveId,
      decision,
      decidedBy: user.id,
    });
    setDecidingId(null);
    if (!res.ok) {
      setError(res.error || 'Gagal memperbarui status cuti.');
      return;
    }
    setFeedback(decision === 'approved' ? 'Pengajuan cuti disetujui.' : 'Pengajuan cuti ditolak.');
    void loadData();
  };

  const handleCancelLeave = async (leaveId: string) => {
    if (!user) return;
    setDecidingId(leaveId);
    setError(null);
    const res = await cancelOwnLeaveRequest(leaveId, user.id);
    setDecidingId(null);
    if (!res.ok) {
      setError(res.error || 'Gagal membatalkan pengajuan cuti.');
      return;
    }
    setFeedback('Pengajuan cuti dibatalkan.');
    void loadData();
  };

  const isDirty = JSON.stringify(draftRoster) !== JSON.stringify(savedRoster);

  const visibleLeaves = useMemo(() => {
    return leaves.filter((lv) => {
      if (!canManageRoster && user?.role !== 'dispatch' && lv.staffId !== user?.id) return false;
      if (canManageRoster && user?.role === 'leader') {
        if (lv.staffId !== user.id && !staffById.has(lv.staffId)) return false;
      }
      if (leaveFilterStatus !== 'all' && lv.status.toLowerCase() !== leaveFilterStatus) {
        return false;
      }
      return true;
    });
  }, [canManageRoster, leaveFilterStatus, leaves, staffById, user?.id, user?.role]);

  const pendingLeaveCount = useMemo(
    () => leaves.filter((l) => l.status.toLowerCase() === 'requested').length,
    [leaves],
  );

  const monthDateMetas = useMemo(
    () => monthDates.map((d) => resolveRosterDateMeta(d, todayIso)),
    [monthDates, todayIso],
  );
  const mobileLeadingBlankDays = useMemo(
    () => (monthDates.length > 0 ? getLeadingWeekdayOffsetMonFirst(monthDates[0]) : 0),
    [monthDates],
  );

  const renderRosterMatrix = (
    editable: boolean,
    activeRoster: RosterSettings,
    holidayMap?: RosterHolidayMap,
  ) => {
    const hasHolidayMeta = hasRosterHolidayData(holidayMap);
    const activeDateMetas = hasHolidayMeta
      ? monthDates.map((d) => resolveRosterDateMeta(d, todayIso, holidayMap))
      : monthDateMetas;

    return (
      <div className="roster-surface-card neu-table-panel neu-mobile-seamless overflow-hidden">
        {/* Mobile Cards (<768px): ringkasan staf + grid tanggal 7 kolom dengan sistem warna identik */}
        <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
          {loading && visibleStaff.length === 0 ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              Memuat kalender roster...
            </div>
          ) : visibleStaff.length === 0 ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              {isPreviewMode
                ? 'Mode pratinjau: hubungkan Supabase untuk menampilkan jadwal roster.'
                : 'Tidak ada data staf yang cocok.'}
            </div>
          ) : (
            visibleStaff.map((staff) => {
              let countK = 0;
              let countL = 0;
              let countC = 0;
              const name = staff.fullName || staff.email || staff.id;
              const dayCells = activeDateMetas.map((meta) => {
                const lv = getLeaveForStaffDate(staff.id, meta.dateIso);
                const isApprovedLeave = lv?.status.toLowerCase() === 'approved';
                const isPendingLeave = lv?.status.toLowerCase() === 'requested';
                const shift = computeShiftForDate(staff.id, meta.dateIso, activeRoster);
                const isOverride = Boolean(activeRoster.manualOverrides[staff.id]?.[meta.dateIso]);

                let code: RosterDisplayCode = shift;
                let statusTitle = 'Kerja';
                if (isApprovedLeave) {
                  code = 'C';
                  statusTitle = `Cuti Disetujui (${lv?.kind ?? 'Cuti'})`;
                  countC += 1;
                } else if (isPendingLeave) {
                  code = 'P';
                  statusTitle = `Menunggu Approval (${lv?.kind ?? 'Cuti'})`;
                  countK += 1;
                } else if (shift === 'L') {
                  code = 'L';
                  statusTitle = isOverride ? 'Libur (Jadwal manual)' : 'Libur (Siklus)';
                  countL += 1;
                } else {
                  code = 'K';
                  statusTitle = isOverride ? 'Kerja (Jadwal manual)' : 'Kerja (Siklus)';
                  countK += 1;
                }

                const showManualMarker = isOverride && !isApprovedLeave && !isPendingLeave;
                const canClick = editable && !isApprovedLeave;
                const tooltip = buildRosterDateTooltip(meta, statusTitle, canClick);
                return { meta, code, showManualMarker, canClick, tooltip };
              });

              return (
                <article
                  key={staff.id}
                  className="neu-card space-y-3 text-[12px]"
                >
                  <div className="neu-card-header">
                    <div className="min-w-0">
                      <p className="font-bold text-[13.5px] text-ink truncate">{name}</p>
                      <p className="text-[11.5px] text-ink-muted truncate">
                        {ROLE_LABELS[staff.role]}
                        {staff.contractorName ? ` · ${staff.contractorName}` : ''}
                      </p>
                    </div>
                    <span
                      title="Ringkasan K / L / C"
                      className="neu-inset-badge font-code text-[11px] font-bold tabular-nums text-ink-secondary shrink-0"
                    >
                      {countK}/{countL}/{countC}
                    </span>
                  </div>
                  <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Kerja</div>
                      <div className="mt-0.5 font-bold text-ink tabular-nums">{countK}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Libur</div>
                      <div className="mt-0.5 font-bold text-ink-secondary tabular-nums">{countL}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Cuti</div>
                      <div className="mt-0.5 font-bold text-status-pending tabular-nums">{countC}</div>
                    </div>
                  </div>
                  <MobileCardDetails label="Lihat jadwal tanggal">
                    <div className="space-y-1 pt-1">
                      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold">
                        {(['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const).map((label, idx) => (
                          <div
                            key={label}
                            className={`rounded-[4px] py-0.5 leading-tight ${
                              idx >= 5
                                ? 'roster-head-weekend roster-day-label'
                                : 'roster-head-weekday roster-day-label'
                            }`}
                          >
                            {label}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {Array.from({ length: mobileLeadingBlankDays }, (_, idx) => (
                          <div key={`blank-${idx}`} aria-hidden="true" className="min-h-[42px]" />
                        ))}
                        {dayCells.map(({ meta, code, showManualMarker, canClick, tooltip }) => {
                          const headCls = getRosterHeaderThemeClass(meta.category);
                          const colCls = getRosterColumnThemeClass(meta.category);
                          const chipCls = getRosterStatusBadgeClass(code, showManualMarker);
                          const cardCls = `roster-mobile-day ${
                            meta.isToday
                              ? 'roster-mobile-day-today'
                              : meta.holiday
                                ? 'roster-mobile-day-holiday'
                                : ''
                          }`;

                          const inner = (
                            <>
                              <span
                                className={`w-full px-1 py-0.5 flex items-center justify-center gap-0.5 leading-none ${headCls}`}
                              >
                                <span className="roster-date-num text-[9.5px] font-semibold tabular-nums">
                                  {meta.dayNum}
                                </span>
                                {meta.holiday && (
                                  <span
                                    aria-hidden="true"
                                    className="w-1 h-1 rounded-full bg-[#A45B16] shrink-0"
                                  />
                                )}
                                {meta.isToday && !meta.holiday && (
                                  <span
                                    aria-hidden="true"
                                    className="w-1 h-1 rounded-full bg-white shrink-0"
                                  />
                                )}
                              </span>
                              <span className={`w-full flex-1 py-1 flex items-center justify-center ${colCls}`}>
                                <span className={`roster-status-chip w-[22px] h-[20px] text-[10.5px] ${chipCls}`}>
                                  {code}
                                </span>
                              </span>
                            </>
                          );

                          return canClick ? (
                            <button
                              key={meta.dateIso}
                              type="button"
                              title={tooltip}
                              aria-label={`${meta.weekdayShort} ${meta.dayNum}: ${tooltip}`}
                              onClick={() => toggleManualOverride(staff.id, meta.dateIso, activeRoster)}
                              className={`${cardCls} min-h-[42px] p-0 cursor-pointer roster-cell-btn`}
                            >
                              {inner}
                            </button>
                          ) : (
                            <div
                              key={meta.dateIso}
                              title={tooltip}
                              aria-label={`${meta.weekdayShort} ${meta.dayNum}: ${tooltip}`}
                              className={`${cardCls} min-h-[42px]`}
                            >
                              {inner}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </MobileCardDetails>
                </article>
              );
            })
          )}
        </div>

        <OverflowTableContainer
          depsKey={`${monthDates.length}-${visibleStaff.length}`}
          className={`${TABLE_DESKTOP_BLOCK} roster-matrix-scroll`}
        >
          <table className="roster-table text-left text-[12px]">
            <thead>
              <tr>
                <th className="roster-sticky-left-head px-3 py-2 font-semibold text-ink min-w-[180px] text-[12px]">
                  Staf
                </th>
                {activeDateMetas.map((meta) => {
                  const headCls = getRosterHeaderThemeClass(meta.category);
                  const headerTitle = meta.holiday
                    ? `${meta.weekdayShort} ${meta.dayNum} · Libur Nasional: ${meta.holiday.name}${meta.isToday ? ' · Hari ini (WIB)' : ''}`
                    : meta.isToday
                      ? `${meta.weekdayShort} ${meta.dayNum} · Hari ini (WIB)`
                      : meta.isWeekend
                        ? `${meta.weekdayShort} ${meta.dayNum} · Akhir pekan`
                        : `${meta.weekdayShort} ${meta.dayNum}`;

                  return (
                    <th
                      key={meta.dateIso}
                      title={headerTitle}
                      aria-current={meta.isToday ? 'date' : undefined}
                      className={`px-1 py-1.5 text-center font-medium min-w-[34px] tabular-nums select-none ${headCls}`}
                    >
                      <div className="flex flex-col items-center justify-center gap-0.5 leading-none">
                        <span className="roster-day-label text-[10px] font-semibold">
                          {meta.weekdayShort}
                        </span>
                        <span className="roster-date-num text-[11px] font-bold">
                          {meta.dayNum}
                        </span>
                        <span className="h-[4px] flex items-center justify-center gap-0.5">
                          {meta.isToday && (
                            <span
                              aria-hidden="true"
                              className="w-2.5 h-[2.5px] rounded-full bg-white/95"
                            />
                          )}
                          {meta.holiday && (
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#A45B16]"
                            />
                          )}
                        </span>
                      </div>
                    </th>
                  );
                })}
                <th className="roster-sticky-right-head px-2.5 py-2 text-center font-semibold text-ink min-w-[74px] whitespace-nowrap text-[11.5px]">
                  K / L / C
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && visibleStaff.length === 0 ? (
                <tr>
                  <td colSpan={monthDates.length + 2} className="px-4 py-8 text-center text-ink-muted">
                    Memuat kalender roster...
                  </td>
                </tr>
              ) : visibleStaff.length === 0 ? (
                <tr>
                  <td colSpan={monthDates.length + 2} className="px-4 py-8 text-center text-ink-muted">
                    {isPreviewMode
                      ? 'Mode pratinjau: hubungkan Supabase untuk menampilkan jadwal roster.'
                      : 'Tidak ada data staf yang cocok.'}
                  </td>
                </tr>
              ) : (
                visibleStaff.map((staff) => {
                  let countK = 0;
                  let countL = 0;
                  let countC = 0;
                  const name = staff.fullName || staff.email || staff.id;
                  return (
                    <tr key={staff.id}>
                      <td className="roster-sticky-left-cell px-3 py-2">
                        <div className="font-semibold text-ink truncate max-w-[164px] leading-snug">
                          {name}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate max-w-[164px] leading-snug">
                          {ROLE_LABELS[staff.role]}
                          {staff.contractorName ? ` · ${staff.contractorName}` : ''}
                        </div>
                      </td>
                      {activeDateMetas.map((meta) => {
                        const lv = getLeaveForStaffDate(staff.id, meta.dateIso);
                        const isApprovedLeave = lv?.status.toLowerCase() === 'approved';
                        const isPendingLeave = lv?.status.toLowerCase() === 'requested';
                        const shift = computeShiftForDate(staff.id, meta.dateIso, activeRoster);
                        const isOverride = Boolean(activeRoster.manualOverrides[staff.id]?.[meta.dateIso]);

                        let code: RosterDisplayCode = shift;
                        let statusTitle = 'Kerja';
                        if (isApprovedLeave) {
                          code = 'C';
                          statusTitle = `Cuti Disetujui (${lv?.kind ?? 'Cuti'})`;
                          countC += 1;
                        } else if (isPendingLeave) {
                          code = 'P';
                          statusTitle = `Menunggu Approval (${lv?.kind ?? 'Cuti'})`;
                          countK += 1;
                        } else if (shift === 'L') {
                          code = 'L';
                          statusTitle = isOverride ? 'Libur (Jadwal manual)' : 'Libur (Siklus)';
                          countL += 1;
                        } else {
                          code = 'K';
                          statusTitle = isOverride ? 'Kerja (Jadwal manual)' : 'Kerja (Siklus)';
                          countK += 1;
                        }

                        const showManualMarker = isOverride && !isApprovedLeave && !isPendingLeave;
                        const canClick = editable && !isApprovedLeave;
                        const tooltip = buildRosterDateTooltip(meta, statusTitle, canClick);
                        const colCls = getRosterColumnThemeClass(meta.category);
                        const chipCls = getRosterStatusBadgeClass(code, showManualMarker);

                        return (
                          <td
                            key={meta.dateIso}
                            className={`p-0 text-center align-middle ${colCls}`}
                          >
                            {canClick ? (
                              <button
                                type="button"
                                title={tooltip}
                                aria-label={`${name}, ${meta.weekdayShort} ${meta.dayNum}: ${tooltip}`}
                                onClick={() => toggleManualOverride(staff.id, meta.dateIso, activeRoster)}
                                className="roster-cell-btn w-full h-10 flex items-center justify-center cursor-pointer"
                              >
                                <span className={`roster-status-chip w-[24px] h-[24px] text-[11px] ${chipCls}`}>
                                  {code}
                                </span>
                              </button>
                            ) : (
                              <div
                                title={tooltip}
                                aria-label={`${name}, ${meta.weekdayShort} ${meta.dayNum}: ${tooltip}`}
                                className="h-10 flex items-center justify-center"
                              >
                                <span className={`roster-status-chip w-[24px] h-[24px] text-[11px] ${chipCls}`}>
                                  {code}
                                </span>
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="roster-sticky-right-cell px-2.5 py-2 text-center whitespace-nowrap tabular-nums text-[11px] font-semibold text-ink-secondary">
                        {countK}/{countL}/{countC}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </OverflowTableContainer>

        <div className="px-4 py-2.5 border-t border-border bg-[#f8f5fc] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="roster-status-chip roster-status-k w-[18px] h-[18px] text-[10px]">K</span>
            <span>Kerja</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="roster-status-chip roster-status-l w-[18px] h-[18px] text-[10px]">L</span>
            <span>Libur</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="roster-status-chip roster-status-c w-[18px] h-[18px] text-[10px]">C</span>
            <span>Cuti Disetujui</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="roster-status-chip roster-status-p w-[18px] h-[18px] text-[10px]">P</span>
            <span>Pengajuan Cuti</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="roster-status-chip roster-status-k roster-status-manual w-[18px] h-[18px] text-[10px]">K</span>
            <span>Jadwal manual</span>
          </span>
          <span className="text-border hidden sm:inline" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] border border-[#d8ccf0] bg-[#F0E9FC]" aria-hidden="true" />
            <span>Hari Kerja</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] border border-[#cfd4e0] bg-[#E8EAF1]" aria-hidden="true" />
            <span>Akhir Pekan</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-[#7135B5]" aria-hidden="true" />
            <span>Hari Ini (WIB)</span>
          </span>
          {hasHolidayMeta && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[3px] border border-[#eccca3] bg-[#FFF0DD]" aria-hidden="true" />
              <span>Libur Nasional</span>
            </span>
          )}
          {editable && <span className="text-ink-muted">Klik sel K/L untuk mengubah jadwal manual</span>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <AttendanceCard onChanged={() => setHistoryRefreshSignal((prev) => prev + 1)} />
      <MyAttendanceHistorySection refreshSignal={historyRefreshSignal} />

      {/* Header Controls & Tabs */}
      <section className="bg-white border border-border rounded-[6px] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-hover rounded-[6px]">
            <button
              type="button"
              onClick={() => setTab('roster')}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                tab === 'roster'
                  ? 'bg-white text-ink border border-border'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Kalender Roster
            </button>
            <button
              type="button"
              onClick={() => setTab('leaves')}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                tab === 'leaves'
                  ? 'bg-white text-ink border border-border'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Cuti & Approval{canManageRoster && pendingLeaveCount > 0 ? ` (${pendingLeaveCount})` : ''}
            </button>
            {canManageRoster && (
              <button
                type="button"
                onClick={() => setTab('auto')}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                  tab === 'auto'
                    ? 'bg-white text-ink border border-border'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Pratinjau Jadwal Otomatis
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => shiftMonth(-1)}
              className="w-8 h-8 border border-border bg-white hover:bg-hover rounded-[6px] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <span className="min-w-[130px] text-center text-[13px] font-semibold text-ink tabular-nums inline-flex items-center justify-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.75} />
              {formatMonthLabelID(ym.year, ym.month)}
            </span>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => shiftMonth(1)}
              className="w-8 h-8 border border-border bg-white hover:bg-hover rounded-[6px] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {(tab === 'roster' || tab === 'auto') && canViewAllStaff && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <select
              aria-label="Filter kontraktor"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              className="h-8 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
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
              className="h-8 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
            >
              <option value="all">Semua Peran</option>
              <option value="installer">Installer</option>
              <option value="leader">Leader</option>
              <option value="dispatch">Dispatch</option>
              <option value="superadmin">Superadmin</option>
            </select>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau email staf..."
              className="mj-search-morph h-8 px-3 text-[12px] border border-border rounded-[6px] bg-white flex-1 min-w-[180px]"
            />

            {canManageRoster && isDirty && (
              <button
                type="button"
                onClick={() => void handleSaveRoster()}
                disabled={savingRoster}
                className="h-8 px-3 rounded-[6px] bg-primary hover:bg-primary-hover text-white text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{savingRoster ? 'Menyimpan...' : 'Simpan Roster'}</span>
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-4 py-2.5 text-[12px] text-status-cancel">
          {error}
        </div>
      )}
      {feedback && (
        <div className="bg-status-done-bg border border-status-done-border rounded-[6px] px-4 py-2.5 text-[12px] text-status-done">
          {feedback}
        </div>
      )}

      {/* TAB 1: Kalender Roster */}
      {tab === 'roster' && (
        <div className="space-y-2">
          <div className="text-[12px] text-ink-secondary flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Pola aktif: <strong className="text-ink">{savedRoster.cycleWorkDays} kerja / {savedRoster.cycleOffDays} libur</strong>
            </span>
            <span className="tabular-nums">Mulai siklus: {formatDateWIB(savedRoster.baseDate)}</span>
            {savedRoster.updatedAt && (
              <span className="tabular-nums">
                Terakhir disimpan: {formatDateTimeWIB(savedRoster.updatedAt)}
                {savedRoster.updatedBy ? ` oleh ${savedRoster.updatedBy}` : ''}
              </span>
            )}
          </div>
          {renderRosterMatrix(canManageRoster, draftRoster)}
        </div>
      )}

      {/* TAB 2: Pengajuan & Approval Cuti */}
      {tab === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <form
            ref={leaveFormRef}
            onSubmit={(e) => {
              e.preventDefault();
              void leaveSubmitRef.current?.trigger();
            }}
            className="bg-white border border-border rounded-[6px] p-4 space-y-3"
          >
            <h2 className="text-[13px] font-semibold text-ink">Ajukan Cuti / Izin</h2>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Dari Tanggal</span>
                <input
                  type="date"
                  required
                  value={leaveFrom}
                  onChange={(e) => setLeaveFrom(e.target.value)}
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Sampai Tanggal</span>
                <input
                  type="date"
                  required
                  value={leaveTo}
                  onChange={(e) => setLeaveTo(e.target.value)}
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-[12px] text-ink-secondary">Jenis Pengajuan</span>
              <select
                value={leaveKind}
                onChange={(e) => setLeaveKind(e.target.value)}
                className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
              >
                {LEAVE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-[12px] text-ink-secondary">Catatan / Alasan</span>
              <textarea
                rows={3}
                value={leaveNote}
                onChange={(e) => setLeaveNote(e.target.value)}
                placeholder="Jelaskan alasan singkat..."
                className="w-full px-2.5 py-2 text-[12px] border border-border rounded-[6px] bg-white resize-none"
              />
            </label>

            <LiquidSubmitButton
              ref={leaveSubmitRef}
              type="submit"
              submitViaForm
              variant="primary"
              disabled={leaveBusy || isPreviewMode}
              beforeSubmit={validateBeforeLeaveSubmit}
              onSubmit={handleSubmitLeave}
              onDone={handleSubmitLeaveDone}
              wrapperClassName="w-full"
            >
              Kirim Pengajuan Cuti
            </LiquidSubmitButton>
          </form>

          <section className="lg:col-span-2 neu-table-panel neu-mobile-seamless overflow-hidden">
            <div className="px-4 py-2.5 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-ink">
                {canManageRoster ? 'Antrean Approval & Riwayat Cuti' : 'Riwayat Pengajuan Cuti Saya'}
              </h2>
              <div className="flex items-center gap-1 p-0.5 bg-hover rounded-[6px]">
                {(
                  [
                    ['requested', 'Menunggu'],
                    ['approved', 'Disetujui'],
                    ['rejected', 'Ditolak'],
                    ['all', 'Semua'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setLeaveFilterStatus(val)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                      leaveFilterStatus === val
                        ? 'bg-white text-ink border border-border'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Cards (<768px) */}
            <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
              {visibleLeaves.length === 0 ? (
                <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
                  Tidak ada pengajuan cuti pada bulan dan filter ini.
                </div>
              ) : (
                visibleLeaves.map((lv) => {
                  const st = lv.status.toLowerCase();
                  const staffInfo = staffById.get(lv.staffId);
                  const staffName =
                    staffInfo?.fullName || staffInfo?.email || (lv.staffId === user?.id ? user.fullName || user.email : lv.staffId);
                  const isOwn = lv.staffId === user?.id;
                  const statusLabel =
                    st === 'approved' ? 'Disetujui' : st === 'rejected' ? 'Ditolak' : 'Menunggu';
                  return (
                    <article key={lv.id} className="neu-card space-y-3 text-[12px]">
                      <div className="neu-card-header">
                        <div className="min-w-0">
                          <p className="font-bold text-[13.5px] text-ink truncate">{staffName}</p>
                          {staffInfo && (
                            <p className="text-[11.5px] text-ink-muted truncate">
                              {ROLE_LABELS[staffInfo.role]}
                              {staffInfo.contractorName ? ` · ${staffInfo.contractorName}` : ''}
                            </p>
                          )}
                        </div>
                        <span className="neu-inset-badge shrink-0">
                          <StatusText
                            status={st === 'approved' ? 'approved' : st === 'rejected' ? 'rejected' : 'pending'}
                            labelOverride={statusLabel}
                          />
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums text-ink-secondary">
                        <span>{formatDateWIB(lv.dateFrom)} – {formatDateWIB(lv.dateTo)}</span>
                        <span className="text-border" aria-hidden="true">·</span>
                        <span className="font-medium text-ink">{lv.kind}</span>
                      </div>
                      {lv.note && <p className="text-[11.5px] text-ink-muted break-words">{lv.note}</p>}
                      {canManageRoster && st === 'requested' && (
                        <div className="pt-1 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={decidingId === lv.id}
                            onClick={() => void handleDecideLeave(lv.id, 'approved')}
                            className="flex-1 min-w-[110px] min-h-[38px] px-3 rounded-[6px] bg-status-done text-white text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>Setujui</span>
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === lv.id}
                            onClick={() => void handleDecideLeave(lv.id, 'rejected')}
                            className="flex-1 min-w-[110px] min-h-[38px] px-3 rounded-[6px] border border-border bg-white text-status-cancel text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>Tolak</span>
                          </button>
                        </div>
                      )}
                      {isOwn && st === 'requested' && !canManageRoster && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            disabled={decidingId === lv.id}
                            onClick={() => void handleCancelLeave(lv.id)}
                            className="min-h-[38px] px-3 rounded-[6px] border border-border bg-white text-status-cancel text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Batalkan</span>
                          </button>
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
                    <th className="px-3 py-2 font-medium">Rentang Tanggal</th>
                    <th className="px-3 py-2 font-medium">Jenis / Catatan</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleLeaves.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                        Tidak ada pengajuan cuti pada bulan dan filter ini.
                      </td>
                    </tr>
                  ) : (
                    visibleLeaves.map((lv) => {
                      const st = lv.status.toLowerCase();
                      const staffInfo = staffById.get(lv.staffId);
                      const staffName =
                        staffInfo?.fullName || staffInfo?.email || (lv.staffId === user?.id ? user.fullName || user.email : lv.staffId);
                      const isOwn = lv.staffId === user?.id;
                      const statusLabel =
                        st === 'approved' ? 'Disetujui' : st === 'rejected' ? 'Ditolak' : 'Menunggu';

                      return (
                        <tr key={lv.id} className="table-row-hover">
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-ink">{staffName}</div>
                            {staffInfo && (
                              <div className="text-[11px] text-ink-muted">
                                {ROLE_LABELS[staffInfo.role]}
                                {staffInfo.contractorName ? ` · ${staffInfo.contractorName}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                            {formatDateWIB(lv.dateFrom)} – {formatDateWIB(lv.dateTo)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="text-ink font-medium">{lv.kind}</div>
                            {lv.note && <div className="text-[11px] text-ink-muted">{lv.note}</div>}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <StatusText
                              status={
                                st === 'approved'
                                  ? 'approved'
                                  : st === 'rejected'
                                    ? 'rejected'
                                    : 'pending'
                              }
                              labelOverride={statusLabel}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            {canManageRoster && st === 'requested' && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={decidingId === lv.id}
                                  onClick={() => void handleDecideLeave(lv.id, 'approved')}
                                  className="h-7 px-2.5 rounded-[4px] bg-status-done hover:bg-status-done text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" strokeWidth={2} />
                                  <span>Setujui</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={decidingId === lv.id}
                                  onClick={() => void handleDecideLeave(lv.id, 'rejected')}
                                  className="h-7 px-2.5 rounded-[4px] border border-border bg-white hover:bg-status-cancel-bg text-status-cancel text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" strokeWidth={2} />
                                  <span>Tolak</span>
                                </button>
                              </div>
                            )}
                            {isOwn && st === 'requested' && !canManageRoster && (
                              <button
                                type="button"
                                disabled={decidingId === lv.id}
                                onClick={() => void handleCancelLeave(lv.id)}
                                className="h-7 px-2.5 rounded-[4px] border border-border bg-white hover:bg-status-cancel-bg text-status-cancel text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                                <span>Batalkan</span>
                              </button>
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
        </div>
      )}

      {/* TAB 3: Pratinjau Jadwal Otomatis (settings.roster) */}
      {tab === 'auto' && canManageRoster && (
        <div className="space-y-4">
          <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[13px] font-semibold text-ink">
                  Generator & Pratinjau Jadwal Otomatis (settings.roster)
                </h2>
                <p className="text-[12px] text-ink-muted">
                  Default rotasi 6 hari kerja / 1 hari libur. Sesuaikan offset per staf dan periksa pratinjau sebelum menyimpan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={applyStaggerAuto}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink whitespace-nowrap cursor-pointer"
                >
                  Rotasi Merata (Stagger)
                </button>
                <button
                  type="button"
                  onClick={clearMonthOverrides}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary whitespace-nowrap cursor-pointer"
                >
                  Reset Koreksi Manual
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveRoster()}
                  disabled={savingRoster || isPreviewMode}
                  className="h-8 px-3.5 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted dark:disabled:text-[#111A33] text-white text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{savingRoster ? 'Menyimpan...' : 'Simpan ke settings.roster'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Hari Kerja per Siklus</span>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={draftRoster.cycleWorkDays}
                  onChange={(e) =>
                    setDraftRoster((prev) => ({
                      ...prev,
                      cycleWorkDays: Math.max(1, Math.min(28, Number(e.target.value) || 6)),
                    }))
                  }
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Hari Libur per Siklus</span>
                <input
                  type="number"
                  min={0}
                  max={14}
                  value={draftRoster.cycleOffDays}
                  onChange={(e) =>
                    setDraftRoster((prev) => ({
                      ...prev,
                      cycleOffDays: Math.max(0, Math.min(14, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Tanggal Acuan Mulai Siklus</span>
                <input
                  type="date"
                  value={draftRoster.baseDate}
                  onChange={(e) =>
                    setDraftRoster((prev) => ({
                      ...prev,
                      baseDate: e.target.value || getTodayIsoWIB(),
                    }))
                  }
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                />
              </label>
            </div>

            {visibleStaff.length > 0 && (
              <div className="border-t border-border pt-3 space-y-2">
                <div className="text-[12px] font-medium text-ink-secondary">
                  Geser Siklus Awal per Staf (0 s/d {cycleLen - 1} hari)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {visibleStaff.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-border rounded-[6px] bg-secondary"
                    >
                      <span className="text-[12px] text-ink truncate">
                        {s.fullName || s.email || s.id}
                      </span>
                      <select
                        aria-label={`Offset rotasi ${s.fullName || s.email}`}
                        value={draftRoster.staffOffsets[s.id] ?? 0}
                        onChange={(e) =>
                          setDraftRoster((prev) => ({
                            ...prev,
                            staffOffsets: {
                              ...prev.staffOffsets,
                              [s.id]: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="h-7 px-1.5 text-[11px] border border-border rounded-[4px] bg-white tabular-nums shrink-0"
                      >
                        {Array.from({ length: cycleLen }, (_, idx) => (
                          <option key={idx} value={idx}>
                            Offset +{idx}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {renderRosterMatrix(true, draftRoster)}
        </div>
      )}
    </div>
  );
}
