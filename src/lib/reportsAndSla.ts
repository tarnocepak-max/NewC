import * as XLSX from 'xlsx';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import {
  extractIsoDateWIB,
  formatDateTimeWIB,
  formatDateWIB,
  getFilenameStampWIB,
  getTodayIsoWIB,
} from './date';
import { mapWorkOrderRow } from './workOrders';
import {
  applyIdListFilter,
  fetchWorkOrderRawRowsByIdsChunked,
  findRelationIdsForSearch,
  hydrateWorkOrderRows,
  resolveContractorFilterIds,
} from './woRelations';
import { UNASSIGNED_EXCLUDED_STATUSES, normalizeWoStatusFilter } from './woStatus';
import {
  DEFAULT_QUOTA_FALLBACK,
  DEFAULT_SLA_HOURS_FALLBACK,
  getEffectiveQuota,
  isOrderWithinLeaderScope,
  isWoCancelled,
  isWoCompleted,
  isWoInProgress,
  isWoUnassigned,
  isWoWaitingVerification,
  normalizeContractorName,
} from './leaderOps';
import type {
  DispatchReportRow,
  InstallerDirectoryItem,
  QcChecklistState,
  UserProfile,
  VerificationDecision,
  WoEventRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../types/app';

const CHUNK_SIZE = 1000;
const THREE_HOURS_MS = 3 * 3_600_000;

function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function pickStr(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = raw[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickNullableStr(raw: Record<string, unknown>, keys: string[]): string | null {
  const val = pickStr(raw, keys);
  return val || null;
}

function normalizeDecision(val: string | null | undefined): VerificationDecision {
  const low = (val ?? '').trim().toLowerCase();
  if (low === 'approve' || low === 'approved' || low === 'accept' || low === 'accepted' || low === 'pass') {
    return 'approve';
  }
  return 'revision';
}

function mapChecklist(raw: unknown): Partial<QcChecklistState> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  return {
    housePhotoOk: Boolean(obj.housePhotoOk ?? obj.house_photo_ok ?? obj.foto_rumah),
    fatPhotoOk: Boolean(obj.fatPhotoOk ?? obj.fat_photo_ok ?? obj.foto_fat),
    attenuationPhotoOk: Boolean(obj.attenuationPhotoOk ?? obj.attenuation_photo_ok ?? obj.foto_redaman),
    locationMatchOk: Boolean(obj.locationMatchOk ?? obj.location_match_ok ?? obj.lokasi_peta),
    technicalDataOk: Boolean(obj.technicalDataOk ?? obj.technical_data_ok ?? obj.data_teknis),
  };
}

export function isRevisionStatus(status: string | null | undefined): boolean {
  const low = (status ?? '').trim().toLowerCase();
  return low === 'revision' || low === 'revisi' || low === 'need_revision';
}

export function isPendingStatus(status: string | null | undefined): boolean {
  const low = (status ?? '').trim().toLowerCase();
  return low === 'pending';
}

export function formatDurationId(ms: number): string {
  const abs = Math.max(0, Math.floor(Math.abs(ms)));
  const totalMinutes = Math.floor(abs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
  }
  return `${Math.max(1, minutes)} mnt`;
}

// ---------- Paginated WO Query (All pages or Single page) ----------

export async function fetchWorkOrdersPaginatedAll(params: {
  dateFrom?: string;
  dateTo?: string;
  contractor?: string;
  area?: string;
  user?: UserProfile | null;
}): Promise<{
  rows: WorkOrderRow[];
  totalCount: number;
  truncated: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { rows: [], totalCount: 0, truncated: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], totalCount: 0, truncated: false, error: 'Klien Supabase belum siap.' };
  }

  const ctFilter = await resolveContractorFilterIds(params.contractor);
  if (ctFilter.error) {
    return { rows: [], totalCount: 0, truncated: false, error: ctFilter.error };
  }
  if (ctFilter.unmatched) {
    return { rows: [], totalCount: 0, truncated: false, error: null };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  let plainDate = false;
  let offset = 0;
  let totalCount = 0;
  const collected: WorkOrderRow[] = [];

  while (true) {
    const runChunk = async (usePlain: boolean) => {
      let query = supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select('*', { count: offset === 0 ? 'exact' : undefined })
        .order(cols.scheduledAt, { ascending: true, nullsFirst: false })
        .order(cols.id, { ascending: true })
        .range(offset, offset + CHUNK_SIZE - 1);

      if (params.dateFrom) {
        query = query.gte(
          cols.scheduledAt,
          usePlain ? params.dateFrom : `${params.dateFrom}T00:00:00+07:00`,
        );
      }
      if (params.dateTo) {
        query = query.lte(
          cols.scheduledAt,
          usePlain ? params.dateTo : `${params.dateTo}T23:59:59+07:00`,
        );
      }
      if (ctFilter.ids.length > 0) {
        query = applyIdListFilter(query, cols.contractorId, ctFilter.ids);
      }
      if (params.area?.trim()) {
        query = query.eq(cols.area, params.area.trim());
      }
      return query;
    };

    let res = await runChunk(plainDate);
    if (
      res.error &&
      !plainDate &&
      /invalid input syntax for type date/i.test(res.error.message) &&
      (params.dateFrom || params.dateTo)
    ) {
      plainDate = true;
      res = await runChunk(true);
    }

    if (res.error) {
      return {
        rows: [],
        totalCount: 0,
        truncated: false,
        error: `Gagal memuat Work Order (baris ${offset + 1}+): ${res.error.message}`,
      };
    }

    if (offset === 0 && typeof res.count === 'number') {
      totalCount = res.count;
    }

    const batch = ((res.data ?? []) as Record<string, unknown>[]).map((raw) =>
      mapWorkOrderRow(raw),
    );
    collected.push(...batch);
    if (batch.length < CHUNK_SIZE) break;
    offset += CHUNK_SIZE;
  }

  const hydrated = await hydrateWorkOrderRows(collected);
  const scoped =
    params.user && params.user.role === 'leader'
      ? hydrated.rows.filter((wo) => isOrderWithinLeaderScope(wo, params.user ?? null))
      : hydrated.rows;

  return {
    rows: scoped,
    totalCount: params.user?.role === 'leader' ? scoped.length : Math.max(totalCount, collected.length),
    truncated: false,
    error: hydrated.error,
  };
}

export async function fetchWorkOrdersReportPage(params: {
  dateFrom?: string;
  dateTo?: string;
  contractor?: string;
  area?: string;
  status?: string;
  search?: string;
  page: number;
  pageSize: number;
}): Promise<{
  rows: WorkOrderRow[];
  total: number;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { rows: [], total: 0, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], total: 0, error: 'Klien Supabase belum siap.' };
  }

  const [ctFilter, searchRel] = await Promise.all([
    resolveContractorFilterIds(params.contractor),
    params.search?.trim()
      ? findRelationIdsForSearch(params.search)
      : Promise.resolve({ contractorIds: [], installerIds: [], error: null }),
  ]);
  const filterRelErr = ctFilter.error || searchRel.error || null;
  if (filterRelErr) {
    return { rows: [], total: 0, error: `Gagal memuat relasi filter laporan WO: ${filterRelErr}` };
  }
  if (ctFilter.unmatched) {
    return { rows: [], total: 0, error: null };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const from = Math.max(0, (params.page - 1) * params.pageSize);
  const to = from + params.pageSize - 1;

  const run = async (plainDate: boolean) => {
    let query = supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select('*', { count: 'exact' })
      .order(cols.scheduledAt, { ascending: false, nullsFirst: false })
      .order(cols.slotTime, { ascending: true, nullsFirst: false })
      .range(from, to);

    if (params.dateFrom) {
      query = query.gte(
        cols.scheduledAt,
        plainDate ? params.dateFrom : `${params.dateFrom}T00:00:00+07:00`,
      );
    }
    if (params.dateTo) {
      query = query.lte(
        cols.scheduledAt,
        plainDate ? params.dateTo : `${params.dateTo}T23:59:59+07:00`,
      );
    }
    if (ctFilter.ids.length > 0) {
      query = applyIdListFilter(query, cols.contractorId, ctFilter.ids);
    }
    if (params.area?.trim()) {
      query = query.eq(cols.area, params.area.trim());
    }
    if (params.status && params.status !== 'SEMUA') {
      if (params.status === '__UNASSIGNED__') {
        query = query.is(cols.installerId, null);
        for (const excluded of UNASSIGNED_EXCLUDED_STATUSES) {
          query = query.neq(cols.status, excluded);
        }
      } else {
        const validStatus = normalizeWoStatusFilter(params.status);
        if (validStatus) {
          query = query.eq(cols.status, validStatus);
        }
      }
    }
    if (params.search?.trim()) {
      const clean = params.search.trim().replace(/[,%()*\\]/g, '');
      if (clean) {
        const orClauses = [
          `${cols.ticketCode}.ilike.%${clean}%`,
          `${cols.customerName}.ilike.%${clean}%`,
          `${cols.area}.ilike.%${clean}%`,
          `${cols.fatCode}.ilike.%${clean}%`,
          `${cols.fdtCode}.ilike.%${clean}%`,
        ];
        if (searchRel.contractorIds.length > 0) {
          orClauses.push(`${cols.contractorId}.in.(${searchRel.contractorIds.join(',')})`);
        }
        if (searchRel.installerIds.length > 0) {
          orClauses.push(`${cols.installerId}.in.(${searchRel.installerIds.join(',')})`);
        }
        query = query.or(orClauses.join(','));
      }
    }
    return query;
  };

  if (
    params.status &&
    params.status !== 'SEMUA' &&
    params.status !== '__UNASSIGNED__' &&
    !normalizeWoStatusFilter(params.status)
  ) {
    return { rows: [], total: 0, error: null };
  }

  let res = await run(false);
  if (
    res.error &&
    /invalid input syntax for type date/i.test(res.error.message) &&
    (params.dateFrom || params.dateTo)
  ) {
    res = await run(true);
  }

  if (res.error) {
    return { rows: [], total: 0, error: `Gagal memuat laporan WO: ${res.error.message}` };
  }

  const hydrated = await hydrateWorkOrderRows(
    ((res.data ?? []) as Record<string, unknown>[]).map((raw) => mapWorkOrderRow(raw)),
  );

  return {
    rows: hydrated.rows,
    total: res.count ?? 0,
    error: hydrated.error,
  };
}

// ---------- Profile Name Lookup ----------

async function fetchProfileNameMap(userIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isSupabaseConfigured || userIds.length === 0) return map;
  const supabase = getSupabaseClient();
  if (!supabase) return map;

  const unique = Array.from(new Set(userIds.filter(Boolean)));
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select('id, full_name, email')
      .in('id', chunk);
    if (error || !data) continue;
    for (const row of data as Array<Record<string, unknown>>) {
      const id = pickStr(row, ['id']);
      if (!id) continue;
      const display = pickStr(row, ['full_name', 'email']);
      if (display) map.set(id, display);
    }
  }
  return map;
}

// ---------- Reports lookup (for SLA done timestamp & Dispatch report) ----------

export async function fetchDoneReportsTimestampMap(
  woIds: string[],
): Promise<{ map: Map<string, string>; error: string | null }> {
  const result = new Map<string, string>();
  if (!isSupabaseConfigured || woIds.length === 0) {
    return { map: result, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { map: result, error: 'Klien Supabase belum siap.' };
  }

  const uniqueIds = Array.from(new Set(woIds.filter(Boolean)));
  const tablesToTry = [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports];
  let tableFound = false;

  for (const table of tablesToTry) {
    let anyError: string | null = null;
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const chunk = uniqueIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from(table)
        .select('id, wo_id, result, status, created_at')
        .in('wo_id', chunk)
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingRelationError(error)) {
          anyError = 'MISSING_TABLE';
          break;
        }
        // Fallback minimal columns if status column doesn't exist
        if (/column .* does not exist/i.test(error.message)) {
          const retry = await supabase
            .from(table)
            .select('id, wo_id, result, created_at')
            .in('wo_id', chunk)
            .order('created_at', { ascending: false });
          if (retry.error) {
            anyError = retry.error.message;
            break;
          }
          tableFound = true;
          for (const raw of (retry.data ?? []) as Record<string, unknown>[]) {
            const woId = pickStr(raw, ['wo_id']);
            const resText = pickStr(raw, ['result']).toLowerCase();
            const createdAt = pickNullableStr(raw, ['created_at']);
            if (!woId || !createdAt) continue;
            if (resText === 'done' && !result.has(woId)) {
              result.set(woId, createdAt);
            }
          }
          continue;
        }
        anyError = error.message;
        break;
      }

      tableFound = true;
      for (const raw of (data ?? []) as Record<string, unknown>[]) {
        const woId = pickStr(raw, ['wo_id']);
        const resText = pickStr(raw, ['result', 'status']).toLowerCase();
        const createdAt = pickNullableStr(raw, ['created_at']);
        if (!woId || !createdAt) continue;
        if (resText === 'done' && !result.has(woId)) {
          result.set(woId, createdAt);
        }
      }
    }

    if (anyError === 'MISSING_TABLE') continue;
    if (tableFound) {
      return { map: result, error: anyError };
    }
    if (anyError) {
      return { map: result, error: anyError };
    }
  }

  return { map: result, error: null };
}

export async function fetchLatestReportsByWoIds(
  woIds: string[],
): Promise<Map<string, WoReportRecord[]>> {
  const map = new Map<string, WoReportRecord[]>();
  if (!isSupabaseConfigured || woIds.length === 0) return map;
  const supabase = getSupabaseClient();
  if (!supabase) return map;

  const uniqueIds = Array.from(new Set(woIds.filter(Boolean)));
  const tablesToTry = [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports];

  for (const table of tablesToTry) {
    let missing = false;
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const chunk = uniqueIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .in('wo_id', chunk)
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingRelationError(error)) {
          missing = true;
          break;
        }
        return map;
      }

      ((data ?? []) as Record<string, unknown>[]).forEach((raw, idx) => {
        const woId = pickStr(raw, ['wo_id']);
        if (!woId) return;
        const resultText = pickStr(raw, ['result', 'status', 'outcome', 'report_result']);
        const noteText = pickStr(raw, ['note', 'notes', 'summary', 'findings', 'body', 'description']);
        const rec: WoReportRecord = {
          id: pickStr(raw, ['id']) || `rep-${idx}`,
          title: pickStr(raw, ['title', 'report_type']) || (resultText ? `Laporan ${resultText}` : 'Laporan'),
          summary: noteText,
          status: resultText,
          author: pickStr(raw, ['author_name', 'submitted_by_name', 'installer_name', 'created_by_name', 'submitted_by', 'created_by']),
          createdAt: pickNullableStr(raw, ['created_at', 'submitted_at', 'updated_at']),
          raw,
        };
        const list = map.get(woId) ?? [];
        list.push(rec);
        map.set(woId, list);
      });
    }
    if (!missing) return map;
  }

  return map;
}

// ---------- Paginated Dispatch Report ----------

export async function fetchDispatchReportPage(params: {
  dateFrom?: string;
  dateTo?: string;
  decision?: 'all' | VerificationDecision;
  page: number;
  pageSize: number;
}): Promise<{
  rows: DispatchReportRow[];
  total: number;
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error';
  message: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { rows: [], total: 0, state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], total: 0, state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const from = Math.max(0, (params.page - 1) * params.pageSize);
  const to = from + params.pageSize - 1;

  let query = supabase
    .from(SCHEMA_MAPPING.verificationsTable)
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (params.dateFrom) query = query.gte('created_at', `${params.dateFrom}T00:00:00+07:00`);
  if (params.dateTo) query = query.lte('created_at', `${params.dateTo}T23:59:59.999+07:00`);
  if (params.decision && params.decision !== 'all') {
    query = query.ilike('decision', params.decision);
  }

  const { data, count, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) {
      return {
        rows: [],
        total: 0,
        state: 'table_missing',
        message: `Tabel "${SCHEMA_MAPPING.verificationsTable}" belum tersedia di Supabase.`,
      };
    }
    return {
      rows: [],
      total: 0,
      state: 'error',
      message: `Gagal memuat laporan dispatch: ${error.message}`,
    };
  }

  const rawRows = (data ?? []) as Record<string, unknown>[];
  if (rawRows.length === 0) {
    return { rows: [], total: count ?? 0, state: 'ready', message: null };
  }

  const woIds = Array.from(new Set(rawRows.map((r) => pickStr(r, ['wo_id'])).filter(Boolean)));
  const dispatchIds = Array.from(
    new Set(
      rawRows
        .map((r) => pickStr(r, ['verified_by', 'dispatch_id', 'actor_id', 'created_by']))
        .filter(Boolean),
    ),
  );

  const [woRes, reportsMap, dispatchNameMap] = await Promise.all([
    fetchWorkOrderRawRowsByIdsChunked(woIds, '*'),
    fetchLatestReportsByWoIds(woIds),
    fetchProfileNameMap(dispatchIds),
  ]);

  if (woRes.error) {
    return { rows: [], total: 0, state: 'error', message: woRes.error };
  }

  const woMap = new Map<string, WorkOrderRow>();
  let relationError: string | null = null;
  if (woRes.rows.length > 0) {
    const hydratedWos = await hydrateWorkOrderRows(
      woRes.rows.map((rawWo) => mapWorkOrderRow(rawWo)),
    );
    relationError = hydratedWos.error;
    for (const mapped of hydratedWos.rows) {
      if (mapped.id) woMap.set(mapped.id, mapped);
    }
  }

  const reportById = new Map<string, WoReportRecord>();
  for (const list of reportsMap.values()) {
    for (const rep of list) reportById.set(rep.id, rep);
  }

  const rows: DispatchReportRow[] = rawRows.map((raw, idx) => {
    const woId = pickStr(raw, ['wo_id']);
    const reportId = pickNullableStr(raw, ['report_id']);
    const wo = woId ? (woMap.get(woId) ?? null) : null;
    const reportsForWo = woId ? (reportsMap.get(woId) ?? []) : [];
    const matchedReport = (reportId ? reportById.get(reportId) : null) ?? reportsForWo[0] ?? null;

    const dispatchId = pickNullableStr(raw, ['verified_by', 'dispatch_id', 'actor_id', 'created_by']);
    const dispatchName =
      pickStr(raw, ['verified_by_name', 'dispatch_name', 'actor_name']) ||
      (dispatchId ? dispatchNameMap.get(dispatchId) || dispatchId.slice(0, 8) : 'Dispatch');

    return {
      verificationId: pickStr(raw, ['id']) || `ver-row-${idx}`,
      verifiedAt: pickNullableStr(raw, ['created_at', 'verified_at']),
      woId,
      woNumber: wo?.ticketCode || pickStr(raw, ['wo_number']) || woId || '—',
      customerName: wo?.customerName || pickStr(raw, ['customer_name']) || '—',
      contractor: wo?.contractor || pickStr(raw, ['contractor']) || '—',
      area: wo?.area || pickStr(raw, ['area']) || '—',
      installer:
        wo?.installer ||
        matchedReport?.author ||
        pickStr(raw, ['installer_name', 'installer']) ||
        '—',
      reportId,
      reportResult:
        matchedReport?.status ||
        pickStr(raw, ['report_result', 'result_status', 'final_status', 'result']) ||
        '—',
      reportNote: matchedReport?.summary || '',
      decision: normalizeDecision(pickStr(raw, ['decision', 'action', 'status', 'verdict'])),
      note: pickStr(raw, ['note', 'notes', 'comment', 'reason']),
      dispatchId,
      dispatchName,
      checklist: mapChecklist(raw.checklist ?? raw.qc_checklist),
      workOrder: wo,
      report: matchedReport,
    };
  });

  return { rows, total: count ?? rows.length, state: 'ready', message: relationError };
}

// ---------- Rekap per Kontraktor & Area ----------

export interface FlatRecapRow {
  key: string;
  contractor: string;
  area: string;
  activeInstallers: number;
  totalDailyQuota: number;
  total: number;
  belumAssign: number;
  menunggu: number;
  proses: number;
  verifikasi: number;
  approved: number;
  overdue: number;
  cancelled: number;
  completionPct: number;
}

export function buildFlatRecapRows(
  workOrders: WorkOrderRow[],
  options?: {
    installers?: InstallerDirectoryItem[];
    defaultQuota?: number;
  },
): FlatRecapRow[] {
  const todayIso = getTodayIsoWIB();
  const defaultQuota = options?.defaultQuota ?? DEFAULT_QUOTA_FALLBACK;
  const capacityByContractor = new Map<
    string,
    { label: string; activeInstallers: number; totalDailyQuota: number }
  >();

  for (const inst of options?.installers ?? []) {
    if (!inst.active) continue;
    const label = (inst.contractorName || inst.contractorId || 'Tanpa Kontraktor').trim();
    const norm = normalizeContractorName(label);
    const existing = capacityByContractor.get(norm) ?? {
      label,
      activeInstallers: 0,
      totalDailyQuota: 0,
    };
    existing.activeInstallers += 1;
    existing.totalDailyQuota += getEffectiveQuota(inst, defaultQuota);
    capacityByContractor.set(norm, existing);
  }

  const map = new Map<string, FlatRecapRow>();
  const contractorsSeen = new Set<string>();

  for (const wo of workOrders) {
    const contractor = wo.contractor.trim() || 'Tanpa Kontraktor';
    const normContractor = normalizeContractorName(contractor);
    contractorsSeen.add(normContractor);
    const area = wo.area.trim() || 'Tanpa Area';
    const key = `${contractor}::${area}`;
    let row = map.get(key);
    if (!row) {
      const cap = capacityByContractor.get(normContractor);
      row = {
        key,
        contractor,
        area,
        activeInstallers: cap?.activeInstallers ?? 0,
        totalDailyQuota: cap?.totalDailyQuota ?? 0,
        total: 0,
        belumAssign: 0,
        menunggu: 0,
        proses: 0,
        verifikasi: 0,
        approved: 0,
        overdue: 0,
        cancelled: 0,
        completionPct: 0,
      };
      map.set(key, row);
    }

    const cancelled = isWoCancelled(wo.status);
    const completed = isWoCompleted(wo.status);
    const waiting = isWoWaitingVerification(wo.status);
    const inProg = isWoInProgress(wo.status);
    const woDate = extractIsoDateWIB(wo.scheduledAt);
    const isOverdue = Boolean(!cancelled && !completed && woDate && woDate < todayIso);

    row.total += 1;
    if (cancelled) {
      row.cancelled += 1;
      continue;
    }
    if (isWoUnassigned(wo)) {
      row.belumAssign += 1;
    }
    if (completed) {
      row.approved += 1;
    } else if (waiting) {
      row.verifikasi += 1;
    } else if (inProg) {
      row.proses += 1;
    } else {
      row.menunggu += 1;
    }
    if (isOverdue) {
      row.overdue += 1;
    }
  }

  // Sertakan kontraktor dengan installer aktif meski belum ada WO pada rentang tanggal ini
  for (const [norm, cap] of capacityByContractor.entries()) {
    if (contractorsSeen.has(norm)) continue;
    const key = `${cap.label}::—`;
    map.set(key, {
      key,
      contractor: cap.label,
      area: '—',
      activeInstallers: cap.activeInstallers,
      totalDailyQuota: cap.totalDailyQuota,
      total: 0,
      belumAssign: 0,
      menunggu: 0,
      proses: 0,
      verifikasi: 0,
      approved: 0,
      overdue: 0,
      cancelled: 0,
      completionPct: 0,
    });
  }

  return Array.from(map.values())
    .map((r) => {
      const denom = Math.max(0, r.total - r.cancelled);
      return {
        ...r,
        completionPct: denom > 0 ? Math.round((r.approved / denom) * 100) : 0,
      };
    })
    .sort(
      (a, b) =>
        a.contractor.localeCompare(b.contractor, 'id') ||
        a.area.localeCompare(b.area, 'id'),
    );
}

// ---------- Riwayat Progress per WO ----------

export async function searchWorkOrdersForHistory(params: {
  query: string;
  page: number;
  pageSize: number;
}): Promise<{ rows: WorkOrderRow[]; total: number; error: string | null }> {
  return fetchWorkOrdersReportPage({
    search: params.query,
    page: params.page,
    pageSize: params.pageSize,
  });
}

// ---------- SLA Engine ----------

export type SlaStatus = 'tepat_waktu' | 'mendekati_batas' | 'terlambat' | 'dalam_batas' | 'no_report';

export interface SlaWoRow {
  order: WorkOrderRow;
  appointmentIso: string;
  startAtIso: string;
  deadlineAtIso: string;
  deadlineMs: number;
  doneReportAtIso: string | null;
  doneReportAtMs: number | null;
  isApproved: boolean;
  slaStatus: SlaStatus;
  slaLabel: string;
  diffMs: number;
  durationText: string;
  ageMs: number;
  ageText: string;
}

export interface SlaContractorRecap {
  contractor: string;
  total: number;
  tepatWaktu: number;
  mendekatiBatas: number;
  terlambat: number;
  dalamBatas: number;
  noReport: number;
  compliancePct: number;
}

export function evaluateWoSla(params: {
  order: WorkOrderRow;
  slaHours: number;
  doneReportCreatedAt: string | null;
  nowMs?: number;
}): SlaWoRow | null {
  const { order, doneReportCreatedAt } = params;
  if (isWoCancelled(order.status)) return null;

  const appointmentIso = extractIsoDateWIB(order.scheduledAt);
  if (!appointmentIso) return null;

  const slaHours =
    Number.isFinite(params.slaHours) && params.slaHours > 0
      ? params.slaHours
      : DEFAULT_SLA_HOURS_FALLBACK;

  const startAtIso = `${appointmentIso}T00:00:00+07:00`;
  const startMs = Date.parse(startAtIso);
  if (Number.isNaN(startMs)) return null;

  const deadlineMs = startMs + slaHours * 3_600_000;
  const deadlineAtIso = new Date(deadlineMs).toISOString();
  const nowMs = params.nowMs ?? Date.now();
  const isApproved = isWoCompleted(order.status);

  if (isApproved) {
    const doneMs = doneReportCreatedAt ? Date.parse(doneReportCreatedAt) : NaN;
    if (!doneReportCreatedAt || Number.isNaN(doneMs)) {
      const ageMs = Math.max(0, nowMs - startMs);
      return {
        order,
        appointmentIso,
        startAtIso,
        deadlineAtIso,
        deadlineMs,
        doneReportAtIso: null,
        doneReportAtMs: null,
        isApproved: true,
        slaStatus: 'no_report',
        slaLabel: 'Data laporan tidak ada',
        diffMs: 0,
        durationText: '—',
        ageMs,
        ageText: '—',
      };
    }

    const ageMs = Math.max(0, doneMs - startMs);
    if (doneMs <= deadlineMs) {
      const diffMs = deadlineMs - doneMs;
      return {
        order,
        appointmentIso,
        startAtIso,
        deadlineAtIso,
        deadlineMs,
        doneReportAtIso: doneReportCreatedAt,
        doneReportAtMs: doneMs,
        isApproved: true,
        slaStatus: 'tepat_waktu',
        slaLabel: 'Tepat waktu',
        diffMs,
        durationText: `Lebih cepat ${formatDurationId(diffMs)}`,
        ageMs,
        ageText: formatDurationId(ageMs),
      };
    }

    const lateMs = doneMs - deadlineMs;
    return {
      order,
      appointmentIso,
      startAtIso,
      deadlineAtIso,
      deadlineMs,
      doneReportAtIso: doneReportCreatedAt,
      doneReportAtMs: doneMs,
      isApproved: true,
      slaStatus: 'terlambat',
      slaLabel: 'Terlambat',
      diffMs: lateMs,
      durationText: `Lewat ${formatDurationId(lateMs)}`,
      ageMs,
      ageText: formatDurationId(ageMs),
    };
  }

  // Belum selesai (aktif)
  const ageMs = Math.max(0, nowMs - startMs);
  if (nowMs > deadlineMs) {
    const lateMs = nowMs - deadlineMs;
    return {
      order,
      appointmentIso,
      startAtIso,
      deadlineAtIso,
      deadlineMs,
      doneReportAtIso: null,
      doneReportAtMs: null,
      isApproved: false,
      slaStatus: 'terlambat',
      slaLabel: 'Terlambat',
      diffMs: lateMs,
      durationText: `Lewat ${formatDurationId(lateMs)}`,
      ageMs,
      ageText: formatDurationId(ageMs),
    };
  }

  const remainingMs = deadlineMs - nowMs;
  if (remainingMs < THREE_HOURS_MS) {
    return {
      order,
      appointmentIso,
      startAtIso,
      deadlineAtIso,
      deadlineMs,
      doneReportAtIso: null,
      doneReportAtMs: null,
      isApproved: false,
      slaStatus: 'mendekati_batas',
      slaLabel: 'Mendekati batas',
      diffMs: remainingMs,
      durationText: `Sisa ${formatDurationId(remainingMs)}`,
      ageMs,
      ageText: formatDurationId(ageMs),
    };
  }

  return {
    order,
    appointmentIso,
    startAtIso,
    deadlineAtIso,
    deadlineMs,
    doneReportAtIso: null,
    doneReportAtMs: null,
    isApproved: false,
    slaStatus: 'dalam_batas',
    slaLabel: 'Dalam batas',
    diffMs: remainingMs,
    durationText: `Sisa ${formatDurationId(remainingMs)}`,
    ageMs,
    ageText: formatDurationId(ageMs),
  };
}

export function buildSlaContractorRecaps(rows: SlaWoRow[]): SlaContractorRecap[] {
  const map = new Map<string, SlaContractorRecap>();

  for (const row of rows) {
    const contractor = row.order.contractor.trim() || 'Tanpa Kontraktor';
    let recap = map.get(contractor);
    if (!recap) {
      recap = {
        contractor,
        total: 0,
        tepatWaktu: 0,
        mendekatiBatas: 0,
        terlambat: 0,
        dalamBatas: 0,
        noReport: 0,
        compliancePct: 0,
      };
      map.set(contractor, recap);
    }

    recap.total += 1;
    if (row.slaStatus === 'tepat_waktu') recap.tepatWaktu += 1;
    else if (row.slaStatus === 'mendekati_batas') recap.mendekatiBatas += 1;
    else if (row.slaStatus === 'terlambat') recap.terlambat += 1;
    else if (row.slaStatus === 'dalam_batas') recap.dalamBatas += 1;
    else recap.noReport += 1;
  }

  return Array.from(map.values())
    .map((r) => {
      const evaluated = r.total - r.noReport;
      const compliant = r.tepatWaktu + r.dalamBatas + r.mendekatiBatas;
      return {
        ...r,
        compliancePct: evaluated > 0 ? Math.round((compliant / evaluated) * 100) : 0,
      };
    })
    .sort((a, b) => b.terlambat - a.terlambat || a.contractor.localeCompare(b.contractor, 'id'));
}

// ---------- Excel Exporters ----------

export function exportWoReportExcel(rows: WorkOrderRow[]): void {
  const headers = [
    'WO Number',
    'Pelanggan',
    'Customer ID',
    'Kontraktor',
    'Area',
    'Jadwal (WIB)',
    'Slot',
    'Installer',
    'Status',
    'Kategori',
    'FDT',
    'FAT',
    'Telepon',
    'Alamat',
  ];
  const data = rows.map((r) => ({
    'WO Number': r.ticketCode,
    Pelanggan: r.customerName,
    'Customer ID': r.customerId || '',
    Kontraktor: r.contractor,
    Area: r.area,
    'Jadwal (WIB)': formatDateWIB(r.scheduledAt),
    Slot: r.slotTime,
    Installer: r.installer,
    Status: r.status,
    Kategori: r.serviceType,
    FDT: r.fdtCode,
    FAT: r.fatCode,
    Telepon: r.phone1,
    Alamat: r.address,
  }));
  const ws = data.length > 0 ? XLSX.utils.json_to_sheet(data, { header: headers }) : XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan WO');
  XLSX.writeFile(wb, `MoraJaws_Laporan_WO_${getFilenameStampWIB()}.xlsx`);
}

export function exportDispatchReportExcel(rows: DispatchReportRow[]): void {
  const headers = [
    'Waktu Verifikasi',
    'Nomor WO',
    'Installer',
    'Hasil Laporan',
    'Keputusan',
    'Catatan',
    'Dispatcher',
    'Pelanggan',
    'Kontraktor',
    'Area',
  ];
  const data = rows.map((r) => ({
    'Waktu Verifikasi': formatDateTimeWIB(r.verifiedAt),
    'Nomor WO': r.woNumber,
    Installer: r.installer,
    'Hasil Laporan': r.reportResult,
    Keputusan: r.decision === 'approve' ? 'Approve' : 'Revisi',
    Catatan: r.note || '',
    Dispatcher: r.dispatchName,
    Pelanggan: r.customerName,
    Kontraktor: r.contractor,
    Area: r.area,
  }));
  const ws = data.length > 0 ? XLSX.utils.json_to_sheet(data, { header: headers }) : XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan Dispatch');
  XLSX.writeFile(wb, `MoraJaws_Laporan_Dispatch_${getFilenameStampWIB()}.xlsx`);
}

export function exportFlatRecapExcel(rows: FlatRecapRow[]): void {
  const headers = [
    'Kontraktor',
    'Area',
    'Installer Aktif (Kontraktor)',
    'Kapasitas/Hari (Kontraktor)',
    'Total',
    'Belum Assign',
    'Menunggu',
    'Proses',
    'Verifikasi',
    'Approved',
    'Overdue',
    'Batal',
    '% Selesai',
  ];
  const data = rows.map((r) => ({
    Kontraktor: r.contractor,
    Area: r.area,
    'Installer Aktif (Kontraktor)': r.activeInstallers,
    'Kapasitas/Hari (Kontraktor)': r.totalDailyQuota,
    Total: r.total,
    'Belum Assign': r.belumAssign,
    Menunggu: r.menunggu,
    Proses: r.proses,
    Verifikasi: r.verifikasi,
    Approved: r.approved,
    Overdue: r.overdue,
    Batal: r.cancelled,
    '% Selesai': r.completionPct,
  }));
  const ws = data.length > 0 ? XLSX.utils.json_to_sheet(data, { header: headers }) : XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Kontraktor Area');
  XLSX.writeFile(wb, `MoraJaws_Rekap_Kontraktor_Area_${getFilenameStampWIB()}.xlsx`);
}

export function exportWoEventsExcel(wo: WorkOrderRow, events: WoEventRecord[]): void {
  const headers = ['Waktu (WIB)', 'Event', 'Aktor', 'Peran', 'Deskripsi'];
  const data = events.map((ev) => ({
    'Waktu (WIB)': formatDateTimeWIB(ev.createdAt),
    Event: ev.eventType,
    Aktor: ev.actorName || '—',
    Peran: ev.actorRole || '—',
    Deskripsi: ev.description || '—',
  }));
  const ws = data.length > 0 ? XLSX.utils.json_to_sheet(data, { header: headers }) : XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Riwayat WO');
  const safeWo = (wo.ticketCode || wo.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `MoraJaws_Riwayat_${safeWo}_${getFilenameStampWIB()}.xlsx`);
}

export function exportSlaExcel(
  recaps: SlaContractorRecap[],
  details: SlaWoRow[],
  slaHours: number,
): void {
  const recapHeaders = [
    'Kontraktor',
    'Total WO Dinilai',
    'Tepat Waktu',
    'Mendekati Batas',
    'Dalam Batas',
    'Terlambat',
    'Tanpa Laporan Done',
    '% Sesuai SLA',
  ];
  const recapData = recaps.map((r) => ({
    Kontraktor: r.contractor,
    'Total WO Dinilai': r.total,
    'Tepat Waktu': r.tepatWaktu,
    'Mendekati Batas': r.mendekatiBatas,
    'Dalam Batas': r.dalamBatas,
    Terlambat: r.terlambat,
    'Tanpa Laporan Done': r.noReport,
    '% Sesuai SLA': r.compliancePct,
  }));

  const detailHeaders = [
    'WO Number',
    'Pelanggan',
    'Customer ID',
    'Kontraktor',
    'Area',
    'Status WO',
    'Appointment Date',
    `Batas SLA (+${slaHours} jam)`,
    'Laporan Done (reports.created_at)',
    'Umur WO',
    'Status SLA',
    'Selisih',
  ];
  const detailData = details.map((d) => ({
    'WO Number': d.order.ticketCode,
    Pelanggan: d.order.customerName,
    'Customer ID': d.order.customerId || '',
    Kontraktor: d.order.contractor,
    Area: d.order.area,
    'Status WO': d.order.status,
    'Appointment Date': formatDateWIB(d.appointmentIso),
    [`Batas SLA (+${slaHours} jam)`]: formatDateTimeWIB(d.deadlineAtIso),
    'Laporan Done (reports.created_at)': d.doneReportAtIso
      ? formatDateTimeWIB(d.doneReportAtIso)
      : '—',
    'Umur WO': d.ageText,
    'Status SLA': d.slaLabel,
    Selisih: d.durationText,
  }));

  const wb = XLSX.utils.book_new();
  const wsRecap =
    recapData.length > 0
      ? XLSX.utils.json_to_sheet(recapData, { header: recapHeaders })
      : XLSX.utils.aoa_to_sheet([recapHeaders]);
  const wsDetail =
    detailData.length > 0
      ? XLSX.utils.json_to_sheet(detailData, { header: detailHeaders })
      : XLSX.utils.aoa_to_sheet([detailHeaders]);

  XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap Kontraktor');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail SLA WO');
  XLSX.writeFile(wb, `MoraJaws_SLA_${getTodayIsoWIB()}_${getFilenameStampWIB()}.xlsx`);
}
