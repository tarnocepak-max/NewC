import * as XLSX from 'xlsx';
import { extractIsoDateWIB, formatDateTimeWIB, formatDateWIB, getFilenameStampWIB, getTodayIsoWIB } from './date';
import { formatWorkDuration } from './geo';
import { isRevisionWorkOrder, mapAttendanceRow } from './installerOps';
import {
  findApprovedLeaveForDate,
  getEffectiveQuota,
  isOrderMatchingInstaller,
  isWoCancelled,
  isWoCompleted,
  isWoInProgress,
  isWoWaitingVerification,
} from './leaderOps';
import { isLocationFresh } from './opsPrompt6';
import { SCHEMA_MAPPING } from './schema';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type {
  AttendanceRecord,
  InstallerDirectoryItem,
  InstallerLastLocation,
  InstallerProgressRow,
  LeaveRecord,
  WorkOrderRow,
} from '../types/app';

export type MonitoringTabId = 'progress' | 'recap';

export type MonitoringStatusFilter =
  | 'all'
  | 'online'
  | 'present'
  | 'out'
  | 'absent'
  | 'leave'
  | 'revision'
  | 'overdue'
  | 'quota_full'
  | 'inactive';

export type MonitoringSortField =
  | 'total'
  | 'load'
  | 'selesai'
  | 'completion'
  | 'overdue'
  | 'revisi'
  | 'present_days'
  | 'work_minutes'
  | 'name';

export interface MonitoringFilterState {
  search: string;
  contractor: string;
  area: string;
  status: MonitoringStatusFilter;
  sortBy: MonitoringSortField;
  sortDir: 'asc' | 'desc';
}

export interface InstallerMonitoringRow extends InstallerProgressRow {
  revisi: number;
  completionPct: number;
  lastLocation: InstallerLastLocation | null;
  presenceOnline: boolean;
  locationOnline: boolean;
  isOnline: boolean;
  presentDays: number;
  completedDays: number;
  leaveDays: number;
  totalWorkMinutes: number;
  avgClockInMinutes: number | null;
  attendanceInRange: AttendanceRecord[];
}

export interface MonitoringSummary {
  totalInstallers: number;
  activeInstallers: number;
  onlineCount: number;
  presentCount: number;
  clockedOutCount: number;
  leaveCount: number;
  absentCount: number;
  totalWo: number;
  menunggu: number;
  proses: number;
  revisi: number;
  waitingVerification: number;
  selesai: number;
  overdue: number;
  batal: number;
  avgCompletionPct: number;
}

const ATTENDANCE_PAGE_SIZE = 1000;
const ATTENDANCE_MAX_PAGES = 20;

const wibHourMinFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function getMinutesOfDayWIB(isoTimestamp: string | null | undefined): number | null {
  if (!isoTimestamp) return null;
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = wibHourMinFormatter.format(date);
  const match = formatted.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]) % 24;
  const minute = Number(match[2]);
  return hour * 60 + minute;
}

export function formatMinutesAsClockWIB(minutes: number | null | undefined): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return '—';
  const rounded = Math.round(minutes) % (24 * 60);
  const hh = String(Math.floor(rounded / 60)).padStart(2, '0');
  const mm = String(rounded % 60).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

export function formatMinutesAsDuration(minutes: number | null | undefined): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return '—';
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}j ${m}m`;
  if (h > 0) return `${h}j`;
  return `${m}m`;
}

export function computeAvgClockInMinutesWIB(records: AttendanceRecord[]): number | null {
  let sum = 0;
  let count = 0;
  for (const rec of records) {
    const mins = getMinutesOfDayWIB(rec.inAt);
    if (mins !== null) {
      sum += mins;
      count += 1;
    }
  }
  if (count === 0) return null;
  return Math.round(sum / count);
}

/**
 * Hitung total menit kerja dalam rentang tanggal.
 * Untuk absensi yang belum absen pulang (outAt null), hanya hitung berjalan
 * jika workDate === todayIso agar hari-hari lama yang lupa clock-out tidak menggelembungkan durasi.
 */
export function computeTotalWorkMinutes(
  records: AttendanceRecord[],
  todayIso: string,
  nowMs: number = Date.now(),
): number {
  let totalMinutes = 0;
  for (const rec of records) {
    if (!rec.inAt) continue;
    const startMs = new Date(rec.inAt).getTime();
    if (!Number.isFinite(startMs)) continue;

    let endMs: number | null = null;
    if (rec.outAt) {
      const parsedOut = new Date(rec.outAt).getTime();
      if (Number.isFinite(parsedOut) && parsedOut >= startMs) {
        endMs = parsedOut;
      }
    } else if (rec.workDate === todayIso && nowMs >= startMs) {
      endMs = nowMs;
    }

    if (endMs !== null && endMs >= startMs) {
      totalMinutes += Math.floor((endMs - startMs) / 60_000);
    }
  }
  return totalMinutes;
}

export function countLeaveDaysInRange(
  staffId: string,
  leaves: LeaveRecord[],
  rangeFrom: string,
  rangeTo: string,
): number {
  if (!staffId || !rangeFrom || !rangeTo || rangeFrom > rangeTo) return 0;
  const covered = new Set<string>();
  for (const leave of leaves) {
    if (leave.staffId !== staffId) continue;
    if (leave.status.trim().toLowerCase() !== 'approved') continue;
    const start = leave.dateFrom > rangeFrom ? leave.dateFrom : rangeFrom;
    const end = leave.dateTo < rangeTo ? leave.dateTo : rangeTo;
    if (start > end) continue;
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);
    const maxDays = 366;
    let steps = 0;
    for (let ts = startUtc; ts <= endUtc && steps < maxDays; ts += 86_400_000) {
      covered.add(new Date(ts).toISOString().slice(0, 10));
      steps += 1;
    }
  }
  return covered.size;
}

/**
 * Ambil seluruh catatan absensi pada rentang work_date dengan paginasi bertahap.
 * Memakai select('*') agar tetap kompatibel dengan skema aktual public.attendance
 * (kolom: staff_id, work_date, in_at, out_at, lat, lng, selfie_path).
 */
export async function fetchAttendanceInRange(
  dateFrom: string,
  dateTo: string,
): Promise<{ records: AttendanceRecord[]; truncated: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { records: [], truncated: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { records: [], truncated: false, error: 'Klien Supabase belum siap.' };
  }

  const all: AttendanceRecord[] = [];
  let truncated = false;

  for (let page = 0; page < ATTENDANCE_MAX_PAGES; page += 1) {
    const from = page * ATTENDANCE_PAGE_SIZE;
    const to = from + ATTENDANCE_PAGE_SIZE - 1;

    let query = supabase
      .from(SCHEMA_MAPPING.attendanceTable)
      .select('*')
      .order('work_date', { ascending: false })
      .range(from, to);

    if (dateFrom) query = query.gte('work_date', dateFrom);
    if (dateTo) query = query.lte('work_date', dateTo);

    const { data, error } = await query;
    if (error) {
      return { records: all, truncated: false, error: error.message };
    }

    const batch = (data ?? []) as Record<string, unknown>[];
    for (const raw of batch) {
      all.push(mapAttendanceRow(raw));
    }
    if (batch.length < ATTENDANCE_PAGE_SIZE) break;
    if (page === ATTENDANCE_MAX_PAGES - 1) truncated = true;
  }

  return { records: all, truncated, error: null };
}

export function buildInstallerMonitoringRows(params: {
  installers: InstallerDirectoryItem[];
  workOrders: WorkOrderRow[];
  attendanceRecords: AttendanceRecord[];
  leaves: LeaveRecord[];
  locationsByStaffId: Map<string, InstallerLastLocation>;
  onlineUserIds: Set<string>;
  defaultQuota: number;
  dateFrom: string;
  dateTo: string;
  todayIso?: string;
  nowMs?: number;
}): InstallerMonitoringRow[] {
  const todayIso = params.todayIso ?? getTodayIsoWIB();
  const nowMs = params.nowMs ?? Date.now();
  const targetDate = params.dateTo || todayIso;

  const attendanceByStaff = new Map<string, AttendanceRecord[]>();
  const targetAttendanceMap = new Map<string, AttendanceRecord>();

  for (const att of params.attendanceRecords) {
    const list = attendanceByStaff.get(att.staffId);
    if (list) list.push(att);
    else attendanceByStaff.set(att.staffId, [att]);

    if (att.workDate === targetDate) {
      targetAttendanceMap.set(att.staffId, att);
    }
  }

  return params.installers.map((installer) => {
    const matched = params.workOrders.filter((wo) => isOrderMatchingInstaller(wo, installer));
    let menunggu = 0;
    let proses = 0;
    let revisi = 0;
    let waitingVerification = 0;
    let selesai = 0;
    let overdue = 0;
    let batal = 0;
    let loadToday = 0;

    for (const wo of matched) {
      const woDate = extractIsoDateWIB(wo.scheduledAt);
      const cancelled = isWoCancelled(wo.status);
      const completed = isWoCompleted(wo.status);
      const waiting = isWoWaitingVerification(wo.status);
      const revision = !cancelled && !completed && isRevisionWorkOrder(wo);

      if (!cancelled && woDate === targetDate) {
        loadToday += 1;
      }

      if (revision) {
        revisi += 1;
      }

      if (cancelled) {
        batal += 1;
      } else if (completed) {
        selesai += 1;
      } else if (waiting) {
        waitingVerification += 1;
      } else if (isWoInProgress(wo.status)) {
        proses += 1;
      } else {
        menunggu += 1;
      }

      if (!cancelled && !completed && woDate && woDate < todayIso) {
        overdue += 1;
      }
    }

    const effectiveQuota = getEffectiveQuota(installer, params.defaultQuota);
    const remainingQuota = effectiveQuota - loadToday;
    const denom = Math.max(0, matched.length - batal);
    const completionPct = denom > 0 ? Math.round((selesai / denom) * 100) : 0;

    const instAttendance = (attendanceByStaff.get(installer.id) ?? []).sort((a, b) =>
      b.workDate.localeCompare(a.workDate),
    );
    const presentDays = new Set(
      instAttendance.filter((a) => Boolean(a.inAt)).map((a) => a.workDate),
    ).size;
    const completedDays = new Set(
      instAttendance.filter((a) => Boolean(a.inAt && a.outAt)).map((a) => a.workDate),
    ).size;

    const lastLocation = params.locationsByStaffId.get(installer.id) ?? null;
    const presenceOnline = params.onlineUserIds.has(installer.id);
    const locationOnline = isLocationFresh(lastLocation, nowMs);

    return {
      installer,
      effectiveQuota,
      loadToday,
      remainingQuota,
      totalWo: matched.length,
      menunggu,
      proses,
      revisi,
      waitingVerification,
      selesai,
      overdue,
      batal,
      completionPct,
      attendance: targetAttendanceMap.get(installer.id) ?? null,
      activeLeave: findApprovedLeaveForDate(installer.id, targetDate, params.leaves),
      workOrders: [...matched].sort((a, b) => {
        const dateCmp = (a.scheduledAt || '').localeCompare(b.scheduledAt || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.slotTime || '').localeCompare(b.slotTime || '');
      }),
      lastLocation,
      presenceOnline,
      locationOnline,
      isOnline: presenceOnline || locationOnline,
      presentDays,
      completedDays,
      leaveDays: countLeaveDaysInRange(
        installer.id,
        params.leaves,
        params.dateFrom || targetDate,
        params.dateTo || targetDate,
      ),
      totalWorkMinutes: computeTotalWorkMinutes(instAttendance, todayIso, nowMs),
      avgClockInMinutes: computeAvgClockInMinutesWIB(instAttendance),
      attendanceInRange: instAttendance,
    };
  });
}

export function buildInstallerMonitoringSummary(
  rows: InstallerMonitoringRow[],
): MonitoringSummary {
  let activeInstallers = 0;
  let onlineCount = 0;
  let presentCount = 0;
  let clockedOutCount = 0;
  let leaveCount = 0;
  let absentCount = 0;
  let totalWo = 0;
  let menunggu = 0;
  let proses = 0;
  let revisi = 0;
  let waitingVerification = 0;
  let selesai = 0;
  let overdue = 0;
  let batal = 0;

  for (const row of rows) {
    if (row.installer.active) activeInstallers += 1;
    if (row.isOnline) onlineCount += 1;

    if (row.attendance?.outAt) {
      presentCount += 1;
      clockedOutCount += 1;
    } else if (row.attendance?.inAt) {
      presentCount += 1;
    } else if (row.activeLeave) {
      leaveCount += 1;
    } else if (row.installer.active) {
      absentCount += 1;
    }

    totalWo += row.totalWo;
    menunggu += row.menunggu;
    proses += row.proses;
    revisi += row.revisi;
    waitingVerification += row.waitingVerification;
    selesai += row.selesai;
    overdue += row.overdue;
    batal += row.batal;
  }

  const denom = Math.max(0, totalWo - batal);
  const avgCompletionPct = denom > 0 ? Math.round((selesai / denom) * 100) : 0;

  return {
    totalInstallers: rows.length,
    activeInstallers,
    onlineCount,
    presentCount,
    clockedOutCount,
    leaveCount,
    absentCount,
    totalWo,
    menunggu,
    proses,
    revisi,
    waitingVerification,
    selesai,
    overdue,
    batal,
    avgCompletionPct,
  };
}

export function filterAndSortMonitoringRows(
  rows: InstallerMonitoringRow[],
  filter: MonitoringFilterState,
): InstallerMonitoringRow[] {
  const q = filter.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (filter.contractor && row.installer.contractorName !== filter.contractor) return false;
    if (filter.area) {
      const hasAreaMatch =
        row.installer.area === filter.area ||
        row.workOrders.some((wo) => wo.area === filter.area);
      if (!hasAreaMatch) return false;
    }

    if (filter.status === 'online' && !row.isOnline) return false;
    if (filter.status === 'present' && !row.attendance?.inAt) return false;
    if (filter.status === 'out' && !row.attendance?.outAt) return false;
    if (filter.status === 'leave' && !row.activeLeave) return false;
    if (
      filter.status === 'absent' &&
      (row.attendance?.inAt || row.activeLeave || !row.installer.active)
    ) {
      return false;
    }
    if (filter.status === 'revision' && row.revisi === 0) return false;
    if (filter.status === 'overdue' && row.overdue === 0) return false;
    if (filter.status === 'quota_full' && row.remainingQuota > 0) return false;
    if (filter.status === 'inactive' && row.installer.active) return false;

    if (q) {
      const hay = [
        row.installer.fullName ?? '',
        row.installer.email ?? '',
        row.installer.username ?? '',
        row.installer.phone ?? '',
        row.installer.contractorName ?? '',
        row.installer.area ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const dir = filter.sortDir === 'asc' ? 1 : -1;

  return filtered.sort((a, b) => {
    let cmp = 0;
    switch (filter.sortBy) {
      case 'name': {
        const na = (a.installer.fullName || a.installer.email || a.installer.id).toLowerCase();
        const nb = (b.installer.fullName || b.installer.email || b.installer.id).toLowerCase();
        cmp = na.localeCompare(nb, 'id');
        break;
      }
      case 'load':
        cmp = a.loadToday - b.loadToday;
        break;
      case 'selesai':
        cmp = a.selesai - b.selesai;
        break;
      case 'completion':
        cmp = a.completionPct - b.completionPct;
        break;
      case 'overdue':
        cmp = a.overdue - b.overdue;
        break;
      case 'revisi':
        cmp = a.revisi - b.revisi;
        break;
      case 'present_days':
        cmp = a.presentDays - b.presentDays;
        break;
      case 'work_minutes':
        cmp = a.totalWorkMinutes - b.totalWorkMinutes;
        break;
      case 'total':
      default:
        cmp = a.totalWo - b.totalWo;
        break;
    }
    if (cmp !== 0) return cmp * dir;
    const na = (a.installer.fullName || a.installer.email || a.installer.id).toLowerCase();
    const nb = (b.installer.fullName || b.installer.email || b.installer.id).toLowerCase();
    return na.localeCompare(nb, 'id');
  });
}

export function getAttendanceStatusLabel(row: Pick<InstallerMonitoringRow, 'attendance' | 'activeLeave'>): string {
  if (row.attendance?.outAt) return 'Selesai (Pulang)';
  if (row.attendance?.inAt) return 'Hadir';
  if (row.activeLeave) return `Cuti (${row.activeLeave.kind})`;
  return 'Belum Absen';
}

export interface MonitoringExcelPayload {
  summarySheet: Array<Record<string, string | number>>;
  attendanceSheet: Array<Record<string, string | number>>;
  workOrdersSheet: Array<Record<string, string | number>>;
}

export function buildMonitoringExcelPayload(
  rows: InstallerMonitoringRow[],
  todayIso: string = getTodayIsoWIB(),
): MonitoringExcelPayload {
  const nowMs = Date.now();
  const summarySheet = rows.map((r) => ({
    Installer: r.installer.fullName || r.installer.email || r.installer.id,
    Email: r.installer.email || '-',
    Telepon: r.installer.phone || '-',
    Kontraktor: r.installer.contractorName || '-',
    Area: r.installer.area || '-',
    'Status Akun': r.installer.active ? 'Aktif' : 'Nonaktif',
    Online: r.isOnline ? 'Online' : 'Offline',
    'Status Absensi': getAttendanceStatusLabel(r),
    'Masuk (WIB)': r.attendance?.inAt ? formatDateTimeWIB(r.attendance.inAt) : '-',
    'Pulang (WIB)': r.attendance?.outAt ? formatDateTimeWIB(r.attendance.outAt) : '-',
    'Hari Hadir': r.presentDays,
    'Hari Cuti': r.leaveDays,
    'Rata-rata Masuk (WIB)': formatMinutesAsClockWIB(r.avgClockInMinutes),
    'Total Jam Kerja': formatMinutesAsDuration(r.totalWorkMinutes),
    'Kuota Harian': r.effectiveQuota,
    'Beban Tanggal Akhir': r.loadToday,
    'Sisa Kuota': Math.max(0, r.remainingQuota),
    'Total WO': r.totalWo,
    Menunggu: r.menunggu,
    Proses: r.proses,
    Revisi: r.revisi,
    Verifikasi: r.waitingVerification,
    'Selesai / Approved': r.selesai,
    Overdue: r.overdue,
    Batal: r.batal,
    'Rasio Selesai (%)': r.completionPct,
  }));

  const attendanceSheet = rows.flatMap((r) =>
    r.attendanceInRange.map((att) => {
      const endMs = att.outAt
        ? new Date(att.outAt).getTime()
        : att.workDate === todayIso
          ? nowMs
          : null;
      const dur = att.inAt && endMs !== null ? formatWorkDuration(att.inAt, endMs) : '—';
      return {
        Tanggal: formatDateWIB(att.workDate),
        Installer: r.installer.fullName || r.installer.email || r.installer.id,
        Kontraktor: r.installer.contractorName || '-',
        'Masuk (WIB)': att.inAt ? formatDateTimeWIB(att.inAt) : '-',
        'Pulang (WIB)': att.outAt ? formatDateTimeWIB(att.outAt) : '-',
        Durasi: dur,
        'Koordinat Masuk':
          att.lat !== null && att.lng !== null
            ? `${att.lat.toFixed(6)}, ${att.lng.toFixed(6)}`
            : '-',
      };
    }),
  );

  const workOrdersSheet = rows.flatMap((r) =>
    r.workOrders.map((wo) => ({
      Installer: r.installer.fullName || r.installer.email || r.installer.id,
      Kontraktor: wo.contractor || r.installer.contractorName || '-',
      'Nomor WO': wo.ticketCode,
      'Customer ID': wo.customerId || '-',
      Pelanggan: wo.customerName || '-',
      Area: wo.area || '-',
      Jadwal: formatDateWIB(wo.scheduledAt),
      Slot: wo.slotTime || '-',
      Status: wo.status,
      Revisi: isRevisionWorkOrder(wo) ? 'Ya' : 'Tidak',
      Kategori: wo.serviceType || '-',
    })),
  );

  return { summarySheet, attendanceSheet, workOrdersSheet };
}

export function exportMonitoringInstallerExcel(rows: InstallerMonitoringRow[]): void {
  const payload = buildMonitoringExcelPayload(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.json_to_sheet(payload.summarySheet),
    'Ringkasan Installer',
  );
  if (payload.attendanceSheet.length > 0) {
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.json_to_sheet(payload.attendanceSheet),
      'Rekap Absensi',
    );
  }
  if (payload.workOrdersSheet.length > 0) {
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.json_to_sheet(payload.workOrdersSheet),
      'Detail WO',
    );
  }
  XLSX.writeFile(book, `MoraJaws_Monitoring_Installer_${getFilenameStampWIB()}.xlsx`);
}

export function exportAttendanceSnapshotExcel(
  records: Array<{
    staffName: string;
    email: string;
    role: string;
    contractorName: string;
    isOnline: boolean;
    statusText: string;
    attendance: AttendanceRecord | null;
  }>,
  workDate: string,
): void {
  const nowMs = Date.now();
  const todayIso = getTodayIsoWIB();
  const rows = records.map((item) => {
    const att = item.attendance;
    const endMs = att?.outAt
      ? new Date(att.outAt).getTime()
      : att?.workDate === todayIso
        ? nowMs
        : null;
    return {
      Tanggal: formatDateWIB(workDate),
      Staf: item.staffName,
      Email: item.email || '-',
      Peran: item.role,
      Kontraktor: item.contractorName || 'Internal',
      Online: item.isOnline ? 'Online' : 'Offline',
      Status: item.statusText,
      'Masuk (WIB)': att?.inAt ? formatDateTimeWIB(att.inAt) : '-',
      'Pulang (WIB)': att?.outAt ? formatDateTimeWIB(att.outAt) : '-',
      Durasi: att?.inAt && endMs !== null ? formatWorkDuration(att.inAt, endMs) : '-',
      'Koordinat Masuk':
        att && att.lat !== null && att.lng !== null
          ? `${att.lat.toFixed(6)}, ${att.lng.toFixed(6)}`
          : '-',
    };
  });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Absensi');
  XLSX.writeFile(book, `MoraJaws_Absensi_${workDate}_${getFilenameStampWIB()}.xlsx`);
}
