import { addDaysIsoWIB, formatDateWIB, getTodayIsoWIB, isPureIsoDate } from './date';
import { SCHEMA_MAPPING } from './schema';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type { ReportResultType } from '../types/app';

/**
 * Nilai enum public.report_result sesuai skema aktual database.
 * Urutan kartu KPI: Done, Pending, Cancel, Reschedule.
 */
export const REPORT_RESULT_VALUES: readonly ReportResultType[] = [
  'done',
  'pending',
  'cancel',
  'reschedule',
] as const;

const REPORT_RESULT_SET: ReadonlySet<string> = new Set<string>(REPORT_RESULT_VALUES);

export const REPORT_RESULT_LABELS: Record<ReportResultType, string> = {
  done: 'Done',
  pending: 'Pending',
  cancel: 'Cancel',
  reschedule: 'Reschedule',
};

/**
 * Pemetaan varian token warna Badge (src/components/ui/Badge.tsx & src/index.css)
 * agar warna kartu KPI 100% memakai token CSS yang sama untuk mode terang & gelap.
 */
export type ReportResultNeonVariant =
  | 'neon-success'
  | 'neon-pending'
  | 'neon-danger'
  | 'neon-reschedule';

export const REPORT_RESULT_BADGE_VARIANT: Record<ReportResultType, ReportResultNeonVariant> = {
  done: 'neon-success',
  pending: 'neon-pending',
  cancel: 'neon-danger',
  reschedule: 'neon-reschedule',
};

export type ReportKpiPeriod = 'today' | '7d' | '30d';

export const REPORT_KPI_PERIOD_OPTIONS: ReadonlyArray<{
  id: ReportKpiPeriod;
  label: string;
}> = [
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari' },
  { id: '30d', label: '30 Hari' },
];

export interface ReportResultCounts {
  done: number;
  pending: number;
  cancel: number;
  reschedule: number;
}

export const EMPTY_REPORT_RESULT_COUNTS: ReportResultCounts = {
  done: 0,
  pending: 0,
  cancel: 0,
  reschedule: 0,
};

export interface ReportPeriodRange {
  from: string;
  to: string;
  label: string;
}

export interface ParsedReportResultFilter {
  result: ReportResultType;
  from: string;
  to: string;
}

function isValidCalendarIsoDate(value: string | null | undefined): value is string {
  if (!value || !isPureIsoDate(value)) return false;
  const trimmed = value.trim();
  const [y, m, d] = trimmed.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeReportResultParam(
  value: string | null | undefined,
): ReportResultType | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return REPORT_RESULT_SET.has(normalized) ? (normalized as ReportResultType) : null;
}

export function getReportPeriodRangeWIB(
  period: ReportKpiPeriod,
  todayIso?: string,
): ReportPeriodRange {
  const to = isValidCalendarIsoDate(todayIso) ? todayIso.trim() : getTodayIsoWIB();
  if (period === '7d') {
    return { from: addDaysIsoWIB(to, -6), to, label: '7 Hari' };
  }
  if (period === '30d') {
    return { from: addDaysIsoWIB(to, -29), to, label: '30 Hari' };
  }
  return { from: to, to, label: 'Hari Ini' };
}

export function resolveReportPeriodLabel(
  from: string,
  to: string,
  todayIso?: string,
): string {
  const refToday = isValidCalendarIsoDate(todayIso) ? todayIso.trim() : getTodayIsoWIB();
  if (from === refToday && to === refToday) {
    return 'Hari Ini';
  }
  if (from === addDaysIsoWIB(refToday, -6) && to === refToday) {
    return '7 Hari';
  }
  if (from === addDaysIsoWIB(refToday, -29) && to === refToday) {
    return '30 Hari';
  }
  if (from && to && from === to) {
    return formatDateWIB(from);
  }
  if (from && to) {
    return `${formatDateWIB(from)} s.d. ${formatDateWIB(to)}`;
  }
  if (from) return `Mulai ${formatDateWIB(from)}`;
  if (to) return `Sampai ${formatDateWIB(to)}`;
  return '';
}

export function formatReportResultChipValue(
  result: ReportResultType,
  from: string,
  to: string,
  todayIso?: string,
): string {
  const resultLabel = REPORT_RESULT_LABELS[result];
  const periodLabel = resolveReportPeriodLabel(from, to, todayIso);
  return periodLabel ? `${resultLabel} · ${periodLabel}` : resultLabel;
}

export function parseReportFilterParams(
  input: string | URLSearchParams,
): ParsedReportResultFilter | null {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const result = normalizeReportResultParam(params.get('hasil'));
  const from = (params.get('dari') || '').trim();
  const to = (params.get('sampai') || '').trim();
  if (!result || !isValidCalendarIsoDate(from) || !isValidCalendarIsoDate(to)) {
    return null;
  }
  if (from > to) return null;
  return { result, from, to };
}

export function buildTiketWoReportPath(
  result: ReportResultType,
  from: string,
  to: string,
): string {
  const params = new URLSearchParams({
    hasil: result,
    dari: from,
    sampai: to,
  });
  return `/tiket-wo?${params.toString()}`;
}

export function hasActiveReportResultFilter(filter: {
  reportResult?: string | null;
  reportDateFrom?: string | null;
  reportDateTo?: string | null;
}): boolean {
  const result = normalizeReportResultParam(filter.reportResult);
  const from = (filter.reportDateFrom || '').trim();
  const to = (filter.reportDateTo || '').trim();
  return Boolean(result && isValidCalendarIsoDate(from) && isValidCalendarIsoDate(to) && from <= to);
}

/**
 * Mengonversi rentang tanggal WIB (inklusi hari `from` s.d. `to`) menjadi
 * interval timestamp UTC setengah terbuka [startMs, endExclusiveMs) sesuai SQL:
 *   created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Jakarta')
 *   AND created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
 */
export function getWibRangeEpochBounds(
  from: string,
  to: string,
): { startMs: number; endExclusiveMs: number } | null {
  if (!isValidCalendarIsoDate(from) || !isValidCalendarIsoDate(to) || from > to) {
    return null;
  }
  const nextDay = addDaysIsoWIB(to, 1);
  const startMs = Date.parse(`${from}T00:00:00+07:00`);
  const endExclusiveMs = Date.parse(`${nextDay}T00:00:00+07:00`);
  if (Number.isNaN(startMs) || Number.isNaN(endExclusiveMs) || startMs >= endExclusiveMs) {
    return null;
  }
  return { startMs, endExclusiveMs };
}

// ---------- Reference parity helpers (mirrors v_wo_latest_report + RPCs) ----------

export interface MinimalReportRow {
  id: string;
  wo_id: string;
  result: ReportResultType;
  created_at: string;
}

export interface MinimalWoRow {
  id: string;
  deleted_at?: string | null;
}

export interface LatestReportEntry {
  wo_id: string;
  report_id: string;
  report_result: ReportResultType;
  report_created_at: string;
  report_created_ms: number;
}

export function selectLatestReportsPerActiveWo(
  reports: readonly MinimalReportRow[],
  workOrders: readonly MinimalWoRow[],
): LatestReportEntry[] {
  const activeWoIds = new Set<string>();
  for (const wo of workOrders) {
    if (!wo.id) continue;
    const isDeleted =
      wo.deleted_at !== null &&
      wo.deleted_at !== undefined &&
      String(wo.deleted_at).trim() !== '';
    if (!isDeleted) {
      activeWoIds.add(wo.id);
    }
  }

  const latestByWo = new Map<string, LatestReportEntry>();
  for (const r of reports) {
    if (!r.wo_id || !activeWoIds.has(r.wo_id)) continue;
    const ms = Date.parse(r.created_at);
    if (Number.isNaN(ms)) continue;

    const current = latestByWo.get(r.wo_id);
    if (
      !current ||
      ms > current.report_created_ms ||
      (ms === current.report_created_ms && r.id > current.report_id)
    ) {
      latestByWo.set(r.wo_id, {
        wo_id: r.wo_id,
        report_id: r.id,
        report_result: r.result,
        report_created_at: r.created_at,
        report_created_ms: ms,
      });
    }
  }

  return Array.from(latestByWo.values());
}

export function countLatestReportsInRangeWIB(
  reports: readonly MinimalReportRow[],
  workOrders: readonly MinimalWoRow[],
  from: string,
  to: string,
): ReportResultCounts {
  const bounds = getWibRangeEpochBounds(from, to);
  if (!bounds) return { ...EMPTY_REPORT_RESULT_COUNTS };

  const counts: ReportResultCounts = { ...EMPTY_REPORT_RESULT_COUNTS };
  const latest = selectLatestReportsPerActiveWo(reports, workOrders);
  for (const entry of latest) {
    if (
      entry.report_created_ms >= bounds.startMs &&
      entry.report_created_ms < bounds.endExclusiveMs
    ) {
      counts[entry.report_result] += 1;
    }
  }
  return counts;
}

export function filterLatestReportEntriesInRangeWIB(
  reports: readonly MinimalReportRow[],
  workOrders: readonly MinimalWoRow[],
  result: ReportResultType,
  from: string,
  to: string,
): LatestReportEntry[] {
  const bounds = getWibRangeEpochBounds(from, to);
  if (!bounds) return [];

  return selectLatestReportsPerActiveWo(reports, workOrders).filter(
    (entry) =>
      entry.report_result === result &&
      entry.report_created_ms >= bounds.startMs &&
      entry.report_created_ms < bounds.endExclusiveMs,
  );
}

// ---------- Supabase RPC Error Formatting & Client ----------

function toSafeCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.max(0, Math.floor(parsed));
  }
  return 0;
}

export function formatMissingReportRpcError(
  rpcName: string,
  error: { code?: string; message?: string },
): string {
  const code = (error.code ?? '').toUpperCase();
  const msg = error.message ?? '';
  if (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function/i.test(msg) ||
    /function .* does not exist/i.test(msg) ||
    /relation .*v_wo_latest_report.* does not exist/i.test(msg)
  ) {
    return `Fungsi SQL "${rpcName}" belum tersedia di Supabase. Jalankan skrip migrasi SQL 20261225_latest_report_kpi_rpcs.sql terlebih dahulu.`;
  }
  return msg || `Gagal memanggil fungsi SQL "${rpcName}".`;
}

export async function fetchLatestReportKpiCounts(
  from: string,
  to: string,
): Promise<{ counts: ReportResultCounts; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { counts: { ...EMPTY_REPORT_RESULT_COUNTS }, error: 'Supabase belum dikonfigurasi.' };
  }
  if (!isValidCalendarIsoDate(from) || !isValidCalendarIsoDate(to) || from > to) {
    return { counts: { ...EMPTY_REPORT_RESULT_COUNTS }, error: 'Rentang tanggal tidak valid.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { counts: { ...EMPTY_REPORT_RESULT_COUNTS }, error: 'Klien Supabase belum siap.' };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.latestReportKpiCounts;
  const { data, error } = await supabase.rpc(rpcName, {
    p_from: from,
    p_to: to,
  });

  if (error) {
    return {
      counts: { ...EMPTY_REPORT_RESULT_COUNTS },
      error: formatMissingReportRpcError(rpcName, error),
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  return {
    counts: {
      done: toSafeCount(row?.done),
      pending: toSafeCount(row?.pending),
      cancel: toSafeCount(row?.cancel),
      reschedule: toSafeCount(row?.reschedule),
    },
    error: null,
  };
}
