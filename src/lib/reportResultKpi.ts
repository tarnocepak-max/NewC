import { addDaysIsoWIB, formatDateWIB, getTodayIsoWIB, isPureIsoDate } from './date';
import { SCHEMA_MAPPING } from './schema';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import type { ReportResultType } from '../types/app';
import {
  DISPATCH_OUTCOME_LABELS,
  DISPATCH_OUTCOME_VALUES,
  normalizeDispatchOutcome,
  type DispatchOutcome,
} from './woStatus';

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

// ============================================================================
// KPI Hasil Approval Dispatch (sumber otoritatif: public.wo_dispatch_outcomes)
// ============================================================================

export { DISPATCH_OUTCOME_LABELS, DISPATCH_OUTCOME_VALUES, normalizeDispatchOutcome };
export type { DispatchOutcome };

export const DISPATCH_OUTCOME_BADGE_VARIANT: Record<DispatchOutcome, ReportResultNeonVariant> = {
  done: 'neon-success',
  pending: 'neon-pending',
  cancelled: 'neon-danger',
  reschedule: 'neon-reschedule',
};

export interface DispatchOutcomeCounts {
  done: number;
  pending: number;
  cancelled: number;
  reschedule: number;
}

export const EMPTY_DISPATCH_OUTCOME_COUNTS: DispatchOutcomeCounts = {
  done: 0,
  pending: 0,
  cancelled: 0,
  reschedule: 0,
};

export interface ParsedDispatchOutcomeFilter {
  outcome: DispatchOutcome;
  from: string;
  to: string;
}

export function formatDispatchOutcomeChipValue(
  outcome: DispatchOutcome,
  from: string,
  to: string,
  todayIso?: string,
): string {
  const outcomeLabel = DISPATCH_OUTCOME_LABELS[outcome];
  const periodLabel = resolveReportPeriodLabel(from, to, todayIso);
  return periodLabel ? `${outcomeLabel} · ${periodLabel}` : outcomeLabel;
}

export function parseDispatchOutcomeFilterParams(
  input: string | URLSearchParams,
): ParsedDispatchOutcomeFilter | null {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const outcome = normalizeDispatchOutcome(params.get('dispatch_outcome'));
  const from = (params.get('decision_from') || '').trim();
  const to = (params.get('decision_to') || '').trim();
  if (!outcome || !isValidCalendarIsoDate(from) || !isValidCalendarIsoDate(to)) {
    return null;
  }
  if (from > to) return null;
  return { outcome, from, to };
}

export function buildTiketWoDispatchOutcomePath(
  outcome: DispatchOutcome,
  from: string,
  to: string,
): string {
  const params = new URLSearchParams({
    dispatch_outcome: outcome,
    decision_from: from,
    decision_to: to,
  });
  return `/tiket-wo?${params.toString()}`;
}

export function hasActiveDispatchOutcomeFilter(filter: {
  dispatchOutcome?: string | null;
  decisionDateFrom?: string | null;
  decisionDateTo?: string | null;
}): boolean {
  const outcome = normalizeDispatchOutcome(filter.dispatchOutcome);
  const from = (filter.decisionDateFrom || '').trim();
  const to = (filter.decisionDateTo || '').trim();
  return Boolean(outcome && isValidCalendarIsoDate(from) && isValidCalendarIsoDate(to) && from <= to);
}

// ---------- Reference parity helpers (mirrors get_dispatch_outcome_kpi_counts) ----------

export interface MinimalDispatchOutcomeRow {
  id: string;
  wo_id: string;
  outcome: DispatchOutcome;
  decided_at: string;
}

export interface LatestDispatchOutcomeEntry {
  wo_id: string;
  outcome_id: string;
  outcome: DispatchOutcome;
  decided_at: string;
  decided_ms: number;
}

/**
 * Memilih keputusan Dispatch terbaru per WO aktif (tidak soft-deleted)
 * STRICTLY dalam rentang waktu WIB [from 00:00:00 WIB, (to + 1) 00:00:00 WIB).
 * Satu WO dihitung tepat satu kali; tidak memakai reports.result atau work_orders.updated_at.
 */
export function selectLatestDispatchOutcomesInRangeWIB(
  outcomes: readonly MinimalDispatchOutcomeRow[],
  workOrders: readonly MinimalWoRow[],
  from: string,
  to: string,
): LatestDispatchOutcomeEntry[] {
  const bounds = getWibRangeEpochBounds(from, to);
  if (!bounds) return [];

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

  const latestByWo = new Map<string, LatestDispatchOutcomeEntry>();
  for (const row of outcomes) {
    if (!row.wo_id || !activeWoIds.has(row.wo_id)) continue;
    const ms = Date.parse(row.decided_at);
    if (Number.isNaN(ms) || ms < bounds.startMs || ms >= bounds.endExclusiveMs) continue;

    const current = latestByWo.get(row.wo_id);
    if (
      !current ||
      ms > current.decided_ms ||
      (ms === current.decided_ms && row.id > current.outcome_id)
    ) {
      latestByWo.set(row.wo_id, {
        wo_id: row.wo_id,
        outcome_id: row.id,
        outcome: row.outcome,
        decided_at: row.decided_at,
        decided_ms: ms,
      });
    }
  }

  return Array.from(latestByWo.values());
}

export function countDispatchOutcomesInRangeWIB(
  outcomes: readonly MinimalDispatchOutcomeRow[],
  workOrders: readonly MinimalWoRow[],
  from: string,
  to: string,
): DispatchOutcomeCounts {
  const counts: DispatchOutcomeCounts = { ...EMPTY_DISPATCH_OUTCOME_COUNTS };
  const latest = selectLatestDispatchOutcomesInRangeWIB(outcomes, workOrders, from, to);
  for (const entry of latest) {
    counts[entry.outcome] += 1;
  }
  return counts;
}

export function filterDispatchOutcomesInRangeWIB(
  outcomes: readonly MinimalDispatchOutcomeRow[],
  workOrders: readonly MinimalWoRow[],
  outcome: DispatchOutcome,
  from: string,
  to: string,
): LatestDispatchOutcomeEntry[] {
  return selectLatestDispatchOutcomesInRangeWIB(outcomes, workOrders, from, to).filter(
    (entry) => entry.outcome === outcome,
  );
}

export function formatMissingDispatchOutcomeRpcError(
  rpcName: string,
  error: { code?: string; message?: string },
): string {
  const code = (error.code ?? '').toUpperCase();
  const msg = error.message ?? '';
  if (
    code === 'PGRST202' ||
    code === '42883' ||
    code === '42P01' ||
    /could not find the function/i.test(msg) ||
    /function .* does not exist/i.test(msg) ||
    /relation .*wo_dispatch_outcomes.* does not exist/i.test(msg)
  ) {
    return `Fungsi SQL "${rpcName}" / tabel "wo_dispatch_outcomes" belum tersedia di Supabase. Jalankan migrasi SQL 20261229_01_wo_status_enum_add_values.sql dan 20261229_02_dispatch_outcomes_and_kpi_rpcs.sql terlebih dahulu.`;
  }
  return msg || `Gagal memanggil fungsi SQL "${rpcName}".`;
}

export async function fetchDispatchOutcomeKpiCounts(
  from: string,
  to: string,
): Promise<{ counts: DispatchOutcomeCounts; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { counts: { ...EMPTY_DISPATCH_OUTCOME_COUNTS }, error: 'Supabase belum dikonfigurasi.' };
  }
  if (!isValidCalendarIsoDate(from) || !isValidCalendarIsoDate(to) || from > to) {
    return { counts: { ...EMPTY_DISPATCH_OUTCOME_COUNTS }, error: 'Rentang tanggal tidak valid.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { counts: { ...EMPTY_DISPATCH_OUTCOME_COUNTS }, error: 'Klien Supabase belum siap.' };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.dispatchOutcomeKpiCounts;
  const { data, error } = await supabase.rpc(rpcName, {
    p_from: from,
    p_to: to,
  });

  if (error) {
    return {
      counts: { ...EMPTY_DISPATCH_OUTCOME_COUNTS },
      error: formatMissingDispatchOutcomeRpcError(rpcName, error),
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  return {
    counts: {
      done: toSafeCount(row?.done),
      pending: toSafeCount(row?.pending),
      cancelled: toSafeCount(row?.cancelled),
      reschedule: toSafeCount(row?.reschedule),
    },
    error: null,
  };
}
