import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING, isWorkOrderSchemaReady } from './schema';
import {
  extractIsoDateWIB,
  formatDateTimeWIB,
  formatDateWIB,
  formatOverdueDuration,
  getOverdueDaysWIB,
  getTodayIsoWIB,
  isDateBeforeTodayWIB,
} from './date';
import { cleanTextId, normalizePhone62 } from './importWo';
import {
  METRIC_COMPLETED_STATUSES,
  METRIC_IN_PROGRESS_STATUSES,
  METRIC_WAITING_STATUSES,
  NON_OVERDUE_STATUSES,
  UNASSIGNED_EXCLUDED_STATUSES,
  normalizeWoStatusFilter,
} from './woStatus';
import {
  applyIdListFilter,
  fetchAllContractorsDirectory,
  fetchAllInstallerProfilesDirectory,
  findRelationIdsForSearch,
  hydrateWorkOrderRows,
  resolveContractorFilterIds,
  resolveInstallerFilterIds,
  type WoRelationLookupMaps,
} from './woRelations';
import {
  formatMissingDispatchOutcomeRpcError,
  formatMissingReportRpcError,
  hasActiveDispatchOutcomeFilter,
  hasActiveReportResultFilter,
  normalizeDispatchOutcome,
  normalizeReportResultParam,
} from './reportResultKpi';
import type {
  ContractorRecord,
  DashboardMetrics,
  SamedayWoInput,
  WorkOrderFilter,
  WorkOrderFilterOptions,
  WorkOrderQueryResult,
  WorkOrderRow,
} from '../types/app';

const EMPTY_METRICS: DashboardMetrics = {
  total: null,
  proses: null,
  overdue: null,
  selesai: null,
  menunggu: null,
};

const EMPTY_FILTER_OPTIONS: WorkOrderFilterOptions = {
  contractors: [],
  areas: [],
  slots: [],
  installers: [],
  statuses: [],
};

function pickEmbeddedRelationName(
  raw: Record<string, unknown>,
  relationKey: string,
  nameKeys: string[],
): string {
  const rel = raw[relationKey];
  if (!rel || typeof rel !== 'object' || Array.isArray(rel)) return '';
  const obj = rel as Record<string, unknown>;
  for (const key of nameKeys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

export function mapWorkOrderRow(
  raw: Record<string, unknown>,
  lookups?: WoRelationLookupMaps,
): WorkOrderRow {
  const cols = SCHEMA_MAPPING.woColumns;
  const str = (key: string) => {
    const val = raw[key];
    return val === null || val === undefined ? '' : String(val);
  };
  const nullableStr = (key: string) => {
    const val = raw[key];
    return val === null || val === undefined || val === '' ? null : String(val);
  };

  const contractorId = nullableStr(cols.contractorId);
  const installerId = nullableStr(cols.installerId);

  const contractorName =
    (contractorId ? lookups?.contractorNames.get(contractorId) : undefined) ||
    pickEmbeddedRelationName(raw, 'contractors', ['name']) ||
    pickEmbeddedRelationName(raw, 'contractor_rel', ['name']) ||
    '';

  const installerName =
    (installerId ? lookups?.profileNames.get(installerId) : undefined) ||
    pickEmbeddedRelationName(raw, 'profiles', ['full_name', 'email']) ||
    pickEmbeddedRelationName(raw, 'installer_profile', ['full_name', 'email']) ||
    '';

  return {
    id: str(cols.id),
    ticketCode: str(cols.ticketCode) || str(cols.id),
    customerId: str(cols.customerId),
    customerName: str(cols.customerName),
    phone1: str(cols.phone1),
    phone2: str(cols.phone2),
    phone3: str(cols.phone3),
    address: str(cols.address),
    streetAlt: str(cols.streetAlt),
    clusterName: str(cols.clusterName),
    area: str(cols.area),
    fdtCode: str(cols.fdtCode),
    fatCode: str(cols.fatCode),
    slotTime: str(cols.slotTime),
    source: str(cols.source),
    serviceType: str(cols.serviceType),
    contractorId,
    contractor: contractorName,
    installer: installerName,
    installerId,
    status: str(cols.status) || 'Menunggu',
    scheduledAt: nullableStr(cols.scheduledAt),
    updatedAt: nullableStr(cols.updatedAt),
    raw,
  };
}

export function resolveServerWorkOrderFilter(
  filter: WorkOrderFilter,
  todayActiveMode: boolean,
): WorkOrderFilter {
  if (hasActiveDispatchOutcomeFilter(filter) || hasActiveReportResultFilter(filter)) {
    // Filter hasil keputusan Dispatch / report menggantikan default "aktif hari ini" agar WO done/cancelled/reschedule tetap tampil
    return {
      ...filter,
      activeOnly: false,
      overdueOnly: false,
    };
  }

  if (!todayActiveMode) {
    return filter;
  }

  if (filter.search.trim()) {
    // Pencarian nomor WO / kata kunci mencari lintas semua tanggal dan status
    return {
      ...filter,
      dateFrom: '',
      dateTo: '',
      activeOnly: false,
    };
  }

  const hasExplicitStatus = Boolean(filter.status && filter.status !== 'SEMUA');
  return {
    ...filter,
    activeOnly: !hasExplicitStatus && !filter.dashboardScope,
  };
}

interface ResolvedWoQueryFilters {
  contractorIds: string[];
  installerIds: string[];
  searchContractorIds: string[];
  searchInstallerIds: string[];
}

function buildFilteredQuery(
  filter: WorkOrderFilter,
  usePlainDateBounds: boolean,
  resolved: ResolvedWoQueryFilters,
  rangeOverride?: { from: number; to: number },
) {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const cols = SCHEMA_MAPPING.woColumns;
  const sortColumnMap: Record<WorkOrderFilter['sortBy'], string> = {
    scheduledAt: cols.scheduledAt,
    updatedAt: cols.updatedAt,
    ticketCode: cols.ticketCode,
    status: cols.status,
  };

  const from = rangeOverride
    ? Math.max(0, rangeOverride.from)
    : Math.max(0, (filter.page - 1) * filter.pageSize);
  const to = rangeOverride ? Math.max(from, rangeOverride.to) : from + filter.pageSize - 1;

  let query = supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*', { count: 'exact' })
    .order(sortColumnMap[filter.sortBy], {
      ascending: filter.sortDir === 'asc',
      nullsFirst: false,
    })
    .order(cols.id, { ascending: true })
    .range(from, to);

  if (filter.overdueOnly) {
    const todayIso = getTodayIsoWIB();
    const upperBound = usePlainDateBounds ? todayIso : `${todayIso}T00:00:00+07:00`;
    query = query.lt(cols.scheduledAt, upperBound);
    for (const excluded of NON_OVERDUE_STATUSES) {
      query = query.neq(cols.status, excluded);
    }
  } else if (filter.activeOnly) {
    for (const excluded of NON_OVERDUE_STATUSES) {
      query = query.neq(cols.status, excluded);
    }
  }

  // Cakupan dashboard hanya berlaku selama user tidak memilih status sendiri dan tidak mencari
  if ((!filter.status || filter.status === 'SEMUA') && !filter.search.trim()) {
    if (filter.dashboardScope === 'all') {
      query = query.neq(cols.status, 'cancelled');
    } else if (filter.dashboardScope === 'proses') {
      query = query.in(cols.status, ['assigned', 'on_progress']);
    }
  }

  if (filter.status && filter.status !== 'SEMUA') {
    if (filter.status === '__UNASSIGNED__') {
      query = query.is(cols.installerId, null);
      for (const excluded of UNASSIGNED_EXCLUDED_STATUSES) {
        query = query.neq(cols.status, excluded);
      }
    } else {
      const validStatus = normalizeWoStatusFilter(filter.status);
      if (validStatus) {
        query = query.eq(cols.status, validStatus);
      }
    }
  }

  if (resolved.contractorIds.length > 0) {
    query = applyIdListFilter(query, cols.contractorId, resolved.contractorIds);
  }

  if (filter.area.trim()) {
    query = query.eq(cols.area, filter.area.trim());
  }

  if (filter.slot.trim()) {
    query = query.eq(cols.slotTime, filter.slot.trim());
  }

  if (filter.installer.trim()) {
    if (filter.installer === '__EMPTY__') {
      query = query.is(cols.installerId, null);
    } else if (resolved.installerIds.length > 0) {
      query = applyIdListFilter(query, cols.installerId, resolved.installerIds);
    }
  }

  if (filter.dateFrom) {
    query = query.gte(
      cols.scheduledAt,
      usePlainDateBounds ? filter.dateFrom : `${filter.dateFrom}T00:00:00+07:00`,
    );
  }

  if (filter.dateTo) {
    query = query.lte(
      cols.scheduledAt,
      usePlainDateBounds ? filter.dateTo : `${filter.dateTo}T23:59:59+07:00`,
    );
  }

  if (filter.search.trim()) {
    const clean = filter.search.trim().replace(/[,%()*\\]/g, '');
    if (clean) {
      const orClauses = [
        `${cols.ticketCode}.ilike.%${clean}%`,
        `${cols.customerName}.ilike.%${clean}%`,
        `${cols.address}.ilike.%${clean}%`,
        `${cols.phone1}.ilike.%${clean}%`,
        `${cols.customerId}.ilike.%${clean}%`,
      ];
      if (resolved.searchContractorIds.length > 0) {
        orClauses.push(`${cols.contractorId}.in.(${resolved.searchContractorIds.join(',')})`);
      }
      if (resolved.searchInstallerIds.length > 0) {
        orClauses.push(`${cols.installerId}.in.(${resolved.searchInstallerIds.join(',')})`);
      }
      query = query.or(orClauses.join(','));
    }
  }

  return query;
}

async function resolveWorkOrderQueryFilters(filter: WorkOrderFilter): Promise<{
  resolved: ResolvedWoQueryFilters;
  unmatched: boolean;
  error: string | null;
}> {
  const [ctFilterRes, instFilterRes, searchRelRes] = await Promise.all([
    resolveContractorFilterIds(filter.contractor),
    resolveInstallerFilterIds(filter.installer),
    filter.search.trim()
      ? findRelationIdsForSearch(filter.search)
      : Promise.resolve({ contractorIds: [], installerIds: [], error: null }),
  ]);

  const error = ctFilterRes.error || instFilterRes.error || searchRelRes.error || null;
  if (error) {
    return {
      resolved: {
        contractorIds: [],
        installerIds: [],
        searchContractorIds: [],
        searchInstallerIds: [],
      },
      unmatched: false,
      error,
    };
  }

  return {
    resolved: {
      contractorIds: ctFilterRes.ids,
      installerIds: instFilterRes.ids,
      searchContractorIds: searchRelRes.contractorIds,
      searchInstallerIds: searchRelRes.installerIds,
    },
    unmatched: ctFilterRes.unmatched || instFilterRes.unmatched,
    error: null,
  };
}

function buildLatestReportRpcArgs(
  filter: WorkOrderFilter,
  resolved: ResolvedWoQueryFilters,
  rangeOverride?: { from: number; to: number },
): Record<string, unknown> | null {
  const result = normalizeReportResultParam(filter.reportResult);
  const fromDate = (filter.reportDateFrom || '').trim();
  const toDate = (filter.reportDateTo || '').trim();
  if (!result || !fromDate || !toDate) return null;

  const offset = rangeOverride
    ? Math.max(0, rangeOverride.from)
    : Math.max(0, (filter.page - 1) * filter.pageSize);
  const limit = rangeOverride
    ? Math.max(1, rangeOverride.to - offset + 1)
    : Math.max(1, filter.pageSize);

  return {
    p_result: result,
    p_from: fromDate,
    p_to: toDate,
    p_search: filter.search.trim() || null,
    p_status: filter.status && filter.status !== 'SEMUA' ? filter.status : null,
    p_contractor_ids: resolved.contractorIds.length > 0 ? resolved.contractorIds : null,
    p_area: filter.area.trim() || null,
    p_slot: filter.slot.trim() || null,
    p_installer_ids:
      filter.installer.trim() && filter.installer !== '__EMPTY__' && resolved.installerIds.length > 0
        ? resolved.installerIds
        : null,
    p_installer_empty: filter.installer === '__EMPTY__',
    p_search_contractor_ids:
      resolved.searchContractorIds.length > 0 ? resolved.searchContractorIds : null,
    p_search_installer_ids:
      resolved.searchInstallerIds.length > 0 ? resolved.searchInstallerIds : null,
    p_sort_by: filter.sortBy,
    p_sort_dir: filter.sortDir,
    p_offset: offset,
    p_limit: limit,
  };
}

async function fetchWorkOrdersByLatestReportBatch(
  filter: WorkOrderFilter,
  resolved: ResolvedWoQueryFilters,
  rangeOverride?: { from: number; to: number },
): Promise<{ rows: WorkOrderRow[]; total: number; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], total: 0, error: 'Klien Supabase belum siap.' };
  }
  const rpcArgs = buildLatestReportRpcArgs(filter, resolved, rangeOverride);
  if (!rpcArgs) {
    return { rows: [], total: 0, error: 'Parameter filter hasil report tidak valid.' };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.wosByLatestReport;
  const { data, error } = await supabase.rpc(rpcName, rpcArgs);
  if (error) {
    return {
      rows: [],
      total: 0,
      error: formatMissingReportRpcError(rpcName, error),
    };
  }

  const rpcRows = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
  if (rpcRows.length === 0) {
    return { rows: [], total: 0, error: null };
  }

  const rawTotal = rpcRows[0]?.total_count;
  const total =
    typeof rawTotal === 'number' && Number.isFinite(rawTotal)
      ? Math.max(0, Math.floor(rawTotal))
      : typeof rawTotal === 'string' && rawTotal.trim() !== ''
        ? Math.max(0, Math.floor(Number(rawTotal) || 0))
        : rpcRows.length;

  const mapped: WorkOrderRow[] = [];
  for (const item of rpcRows) {
    const woRaw = item.wo;
    if (!woRaw || typeof woRaw !== 'object' || Array.isArray(woRaw)) continue;
    mapped.push(mapWorkOrderRow(woRaw as Record<string, unknown>));
  }

  const hydrated = await hydrateWorkOrderRows(mapped);
  return {
    rows: hydrated.rows,
    total,
    error: hydrated.error,
  };
}

function buildDispatchOutcomeRpcArgs(
  filter: WorkOrderFilter,
  resolved: ResolvedWoQueryFilters,
  rangeOverride?: { from: number; to: number },
): Record<string, unknown> | null {
  const outcome = normalizeDispatchOutcome(filter.dispatchOutcome);
  const fromDate = (filter.decisionDateFrom || '').trim();
  const toDate = (filter.decisionDateTo || '').trim();
  if (!outcome || !fromDate || !toDate) return null;

  const offset = rangeOverride
    ? Math.max(0, rangeOverride.from)
    : Math.max(0, (filter.page - 1) * filter.pageSize);
  const limit = rangeOverride
    ? Math.max(1, rangeOverride.to - offset + 1)
    : Math.max(1, filter.pageSize);

  return {
    p_outcome: outcome,
    p_from: fromDate,
    p_to: toDate,
    p_search: filter.search.trim() || null,
    p_status: filter.status && filter.status !== 'SEMUA' ? filter.status : null,
    p_contractor_ids: resolved.contractorIds.length > 0 ? resolved.contractorIds : null,
    p_area: filter.area.trim() || null,
    p_slot: filter.slot.trim() || null,
    p_installer_ids:
      filter.installer.trim() && filter.installer !== '__EMPTY__' && resolved.installerIds.length > 0
        ? resolved.installerIds
        : null,
    p_installer_empty: filter.installer === '__EMPTY__',
    p_search_contractor_ids:
      resolved.searchContractorIds.length > 0 ? resolved.searchContractorIds : null,
    p_search_installer_ids:
      resolved.searchInstallerIds.length > 0 ? resolved.searchInstallerIds : null,
    p_sort_by: filter.sortBy,
    p_sort_dir: filter.sortDir,
    p_offset: offset,
    p_limit: limit,
  };
}

async function fetchWorkOrdersByDispatchOutcomeBatch(
  filter: WorkOrderFilter,
  resolved: ResolvedWoQueryFilters,
  rangeOverride?: { from: number; to: number },
): Promise<{ rows: WorkOrderRow[]; total: number; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], total: 0, error: 'Klien Supabase belum siap.' };
  }
  const rpcArgs = buildDispatchOutcomeRpcArgs(filter, resolved, rangeOverride);
  if (!rpcArgs) {
    return { rows: [], total: 0, error: 'Parameter filter keputusan Dispatch tidak valid.' };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.wosByDispatchOutcome;
  const { data, error } = await supabase.rpc(rpcName, rpcArgs);
  if (error) {
    return {
      rows: [],
      total: 0,
      error: formatMissingDispatchOutcomeRpcError(rpcName, error),
    };
  }

  const rpcRows = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
  if (rpcRows.length === 0) {
    return { rows: [], total: 0, error: null };
  }

  const rawTotal = rpcRows[0]?.total_count;
  const total =
    typeof rawTotal === 'number' && Number.isFinite(rawTotal)
      ? Math.max(0, Math.floor(rawTotal))
      : typeof rawTotal === 'string' && rawTotal.trim() !== ''
        ? Math.max(0, Math.floor(Number(rawTotal) || 0))
        : rpcRows.length;

  const mapped: WorkOrderRow[] = [];
  for (const item of rpcRows) {
    const woRaw = item.wo;
    if (!woRaw || typeof woRaw !== 'object' || Array.isArray(woRaw)) continue;
    mapped.push(mapWorkOrderRow(woRaw as Record<string, unknown>));
  }

  const hydrated = await hydrateWorkOrderRows(mapped);
  return {
    rows: hydrated.rows,
    total,
    error: hydrated.error,
  };
}

export async function fetchWorkOrders(
  filter: WorkOrderFilter,
): Promise<WorkOrderQueryResult> {
  if (!isSupabaseConfigured) {
    return {
      rows: [],
      total: 0,
      state: 'unconfigured',
      message:
        'Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY pada environment.',
    };
  }

  if (!isWorkOrderSchemaReady || !SCHEMA_MAPPING.workOrdersTable) {
    return {
      rows: [],
      total: 0,
      state: 'schema_pending',
      message:
        'Skema SQL belum dihubungkan. Periksa pemetaan tabel dan kolom di konfigurasi skema.',
    };
  }

  if (
    filter.status &&
    filter.status !== 'SEMUA' &&
    filter.status !== '__UNASSIGNED__' &&
    !normalizeWoStatusFilter(filter.status)
  ) {
    return {
      rows: [],
      total: 0,
      state: 'ready',
      message: null,
    };
  }

  const filterResolution = await resolveWorkOrderQueryFilters(filter);
  if (filterResolution.error) {
    return {
      rows: [],
      total: 0,
      state: 'error',
      message: `Gagal memuat relasi filter Work Order: ${filterResolution.error}`,
    };
  }
  if (filterResolution.unmatched) {
    return {
      rows: [],
      total: 0,
      state: 'ready',
      message: null,
    };
  }

  if (hasActiveDispatchOutcomeFilter(filter)) {
    const rpcRes = await fetchWorkOrdersByDispatchOutcomeBatch(filter, filterResolution.resolved);
    if (rpcRes.error && rpcRes.rows.length === 0) {
      return {
        rows: [],
        total: 0,
        state: 'error',
        message: rpcRes.error,
      };
    }
    return {
      rows: rpcRes.rows,
      total: rpcRes.total,
      state: 'ready',
      message: rpcRes.error,
    };
  }

  if (hasActiveReportResultFilter(filter)) {
    const rpcRes = await fetchWorkOrdersByLatestReportBatch(filter, filterResolution.resolved);
    if (rpcRes.error && rpcRes.rows.length === 0) {
      return {
        rows: [],
        total: 0,
        state: 'error',
        message: rpcRes.error,
      };
    }
    return {
      rows: rpcRes.rows,
      total: rpcRes.total,
      state: 'ready',
      message: rpcRes.error,
    };
  }

  let query = buildFilteredQuery(filter, false, filterResolution.resolved);
  if (!query) {
    return {
      rows: [],
      total: 0,
      state: 'unconfigured',
      message: 'Klien Supabase belum siap.',
    };
  }

  let { data, count, error } = await query;

  // Jika kolom appointment_date bertipe DATE dan menolak offset waktu, ulangi dengan YYYY-MM-DD
  if (
    error &&
    /invalid input syntax for type date/i.test(error.message) &&
    (filter.dateFrom || filter.dateTo || filter.overdueOnly)
  ) {
    const retryQuery = buildFilteredQuery(filter, true, filterResolution.resolved);
    if (retryQuery) {
      const retryRes = await retryQuery;
      data = retryRes.data;
      count = retryRes.count;
      error = retryRes.error;
    }
  }

  if (error) {
    return {
      rows: [],
      total: 0,
      state: 'error',
      message: `Gagal memuat data Work Order: ${error.message}`,
    };
  }

  const mapped = ((data ?? []) as Record<string, unknown>[]).map((raw) => mapWorkOrderRow(raw));
  const hydrated = await hydrateWorkOrderRows(mapped);

  return {
    rows: hydrated.rows,
    total: count ?? 0,
    state: 'ready',
    message: hydrated.error,
  };
}

export interface ExportBatchResult<T> {
  rows: T[];
  total: number | null;
  error: string | null;
}

function defaultBatchRowId(row: unknown): string | null {
  if (!row || typeof row !== 'object') return null;
  const rawId = (row as Record<string, unknown>).id;
  if (typeof rawId === 'string' && rawId.trim()) return rawId.trim();
  if (typeof rawId === 'number' && Number.isFinite(rawId)) return String(rawId);
  return null;
}

export async function fetchBatchedWorkOrders<T>(params: {
  batchSize?: number;
  fetchBatch: (from: number, to: number, batchIndex: number) => Promise<ExportBatchResult<T>>;
  getRowId?: (row: T) => string | null | undefined;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<{ ok: boolean; rows: T[]; error: string | null }> {
  const batchSize = Math.max(1, params.batchSize ?? 500);
  const getRowId = params.getRowId ?? defaultBatchRowId;
  const collected: T[] = [];
  const seenIds = new Set<string>();
  let offset = 0;
  let knownTotal: number | null = null;
  let batchIndex = 1;

  while (true) {
    const to = offset + batchSize - 1;
    const res = await params.fetchBatch(offset, to, batchIndex);

    if (res.error) {
      return {
        ok: false,
        rows: [],
        error: `Export dibatalkan pada tahap ${batchIndex}: ${res.error}`,
      };
    }

    if (typeof res.total === 'number' && Number.isFinite(res.total) && res.total >= 0) {
      knownTotal = res.total;
    }

    for (const row of res.rows) {
      const id = getRowId(row);
      if (id) {
        if (seenIds.has(id)) continue;
        seenIds.add(id);
      }
      collected.push(row);
    }

    const totalForProgress = knownTotal ?? collected.length;
    params.onProgress?.(collected.length, totalForProgress);

    if (res.rows.length === 0) break;
    if (knownTotal !== null && offset + res.rows.length >= knownTotal) break;
    if (res.rows.length < batchSize) break;

    offset += batchSize;
    batchIndex += 1;
  }

  return {
    ok: true,
    rows: collected,
    error: null,
  };
}

export async function fetchAllWorkOrdersForExport(
  filter: WorkOrderFilter,
  options?: {
    batchSize?: number;
    onProgress?: (loaded: number, total: number) => void;
  },
): Promise<{ ok: boolean; rows: WorkOrderRow[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      rows: [],
      error: 'Supabase belum dikonfigurasi. Export dibatalkan.',
    };
  }

  if (!isWorkOrderSchemaReady || !SCHEMA_MAPPING.workOrdersTable) {
    return {
      ok: false,
      rows: [],
      error: 'Skema SQL belum dihubungkan. Export dibatalkan.',
    };
  }

  if (
    filter.status &&
    filter.status !== 'SEMUA' &&
    filter.status !== '__UNASSIGNED__' &&
    !normalizeWoStatusFilter(filter.status)
  ) {
    return {
      ok: true,
      rows: [],
      error: null,
    };
  }

  const filterResolution = await resolveWorkOrderQueryFilters(filter);
  if (filterResolution.error) {
    return {
      ok: false,
      rows: [],
      error: `Gagal memuat relasi filter untuk export: ${filterResolution.error}`,
    };
  }
  if (filterResolution.unmatched) {
    return {
      ok: true,
      rows: [],
      error: null,
    };
  }

  const useDispatchOutcomeRpc = hasActiveDispatchOutcomeFilter(filter);
  const useLatestReportRpc = !useDispatchOutcomeRpc && hasActiveReportResultFilter(filter);
  let usePlainDateBounds = false;

  return fetchBatchedWorkOrders<WorkOrderRow>({
    batchSize: options?.batchSize ?? 500,
    onProgress: options?.onProgress,
    fetchBatch: async (from, to) => {
      if (useDispatchOutcomeRpc) {
        const rpcRes = await fetchWorkOrdersByDispatchOutcomeBatch(
          filter,
          filterResolution.resolved,
          { from, to },
        );
        if (rpcRes.error) {
          return { rows: [], total: null, error: rpcRes.error };
        }
        return {
          rows: rpcRes.rows,
          total: rpcRes.total,
          error: null,
        };
      }

      if (useLatestReportRpc) {
        const rpcRes = await fetchWorkOrdersByLatestReportBatch(
          filter,
          filterResolution.resolved,
          { from, to },
        );
        if (rpcRes.error) {
          return { rows: [], total: null, error: rpcRes.error };
        }
        return {
          rows: rpcRes.rows,
          total: rpcRes.total,
          error: null,
        };
      }

      let query = buildFilteredQuery(filter, usePlainDateBounds, filterResolution.resolved, {
        from,
        to,
      });
      if (!query) {
        return { rows: [], total: null, error: 'Klien Supabase belum siap.' };
      }

      let { data, count, error } = await query;

      if (
        error &&
        !usePlainDateBounds &&
        /invalid input syntax for type date/i.test(error.message) &&
        (filter.dateFrom || filter.dateTo || filter.overdueOnly)
      ) {
        usePlainDateBounds = true;
        const retryQuery = buildFilteredQuery(filter, true, filterResolution.resolved, { from, to });
        if (!retryQuery) {
          return { rows: [], total: null, error: 'Klien Supabase belum siap.' };
        }
        const retryRes = await retryQuery;
        data = retryRes.data;
        count = retryRes.count;
        error = retryRes.error;
      }

      if (error) {
        return { rows: [], total: null, error: error.message };
      }

      const mapped = ((data ?? []) as Record<string, unknown>[]).map((raw) => mapWorkOrderRow(raw));
      const hydrated = await hydrateWorkOrderRows(mapped);
      if (hydrated.error) {
        return { rows: [], total: null, error: hydrated.error };
      }

      return {
        rows: hydrated.rows,
        total: count ?? null,
        error: null,
      };
    },
  });
}

function uniqueSorted(values: Array<unknown>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    if (typeof val !== 'string' && typeof val !== 'number') continue;
    const trimmed = String(val).trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.sort((a, b) => a.localeCompare(b, 'id'));
}

export async function fetchWorkOrderFilterOptions(): Promise<WorkOrderFilterOptions> {
  if (!isSupabaseConfigured || !isWorkOrderSchemaReady) {
    return EMPTY_FILTER_OPTIONS;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return EMPTY_FILTER_OPTIONS;

  const cols = SCHEMA_MAPPING.woColumns;
  const selectCols = [cols.area, cols.slotTime, cols.status].join(', ');

  const areasRaw: Array<unknown> = [];
  const slotsRaw: Array<unknown> = [];
  const statusesRaw: Array<unknown> = [];

  const fetchWorkOrderOptionsAll = async () => {
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select(selectCols)
        .order(cols.id, { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) break;
      const batch = ((data ?? []) as unknown) as Array<Record<string, unknown>>;
      for (const r of batch) {
        areasRaw.push(r[cols.area]);
        slotsRaw.push(r[cols.slotTime]);
        statusesRaw.push(r[cols.status]);
      }
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
  };

  const [ctRes, instRes] = await Promise.all([
    fetchAllContractorsDirectory(),
    fetchAllInstallerProfilesDirectory(),
    fetchWorkOrderOptionsAll(),
  ]);

  return {
    contractors: uniqueSorted(ctRes.items.map((c) => c.name)),
    areas: uniqueSorted(areasRaw),
    slots: uniqueSorted(slotsRaw),
    installers: uniqueSorted(instRes.items.map((p) => p.fullName || p.email)),
    statuses: uniqueSorted(statusesRaw),
  };
}

export async function fetchContractorsDirectory(): Promise<{
  items: ContractorRecord[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], error: 'Supabase belum dikonfigurasi.' };
  }
  return fetchAllContractorsDirectory();
}

export async function fetchContractorsList(): Promise<string[]> {
  if (!isSupabaseConfigured) return [];
  const res = await fetchAllContractorsDirectory();
  return uniqueSorted(res.items.map((r) => r.name));
}

export async function fetchDashboardMetrics(): Promise<{
  metrics: DashboardMetrics;
  state: 'ready' | 'unconfigured' | 'schema_pending' | 'error';
  message: string | null;
}> {
  if (!isSupabaseConfigured) {
    return {
      metrics: EMPTY_METRICS,
      state: 'unconfigured',
      message:
        'Supabase belum dikonfigurasi. Tidak ada data dummy yang ditampilkan.',
    };
  }

  if (!isWorkOrderSchemaReady || !SCHEMA_MAPPING.workOrdersTable) {
    return {
      metrics: EMPTY_METRICS,
      state: 'schema_pending',
      message:
        'Menunggu pemetaan skema SQL (tabel, kolom, RPC, dan RLS) dari Anda.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      metrics: EMPTY_METRICS,
      state: 'unconfigured',
      message: 'Klien Supabase belum siap.',
    };
  }

  if (SCHEMA_MAPPING.rpcs.dashboardMetrics) {
    const { data, error } = await supabase.rpc(SCHEMA_MAPPING.rpcs.dashboardMetrics);
    if (error) {
      return {
        metrics: EMPTY_METRICS,
        state: 'error',
        message: `Gagal memuat ringkasan metrik: ${error.message}`,
      };
    }
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    return {
      metrics: {
        total: typeof row?.total === 'number' ? row.total : 0,
        proses: typeof row?.proses === 'number' ? row.proses : 0,
        overdue: typeof row?.overdue === 'number' ? row.overdue : 0,
        selesai: typeof row?.selesai === 'number' ? row.selesai : 0,
        menunggu: typeof row?.menunggu === 'number' ? row.menunggu : 0,
      },
      state: 'ready',
      message: null,
    };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const table = SCHEMA_MAPPING.workOrdersTable;
  const todayIso = getTodayIsoWIB();

  const runOverdueCount = (usePlainDate: boolean) => {
    let overdueQuery = supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .lt(cols.scheduledAt, usePlainDate ? todayIso : `${todayIso}T00:00:00+07:00`);
    for (const excluded of NON_OVERDUE_STATUSES) {
      overdueQuery = overdueQuery.neq(cols.status, excluded);
    }
    return overdueQuery;
  };

  const [totalRes, menungguRes, prosesRes, initialOverdueRes, selesaiRes] = await Promise.all([
    supabase.from(table).select('*', { count: 'exact', head: true }),
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_WAITING_STATUSES),
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_IN_PROGRESS_STATUSES),
    runOverdueCount(false),
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_COMPLETED_STATUSES),
  ]);

  let overdueRes = initialOverdueRes;
  if (
    overdueRes.error &&
    /invalid input syntax for type date/i.test(overdueRes.error.message)
  ) {
    overdueRes = await runOverdueCount(true);
  }

  const firstError =
    totalRes.error || menungguRes.error || prosesRes.error || overdueRes.error || selesaiRes.error;
  if (firstError) {
    return {
      metrics: EMPTY_METRICS,
      state: 'error',
      message: `Gagal menghitung metrik: ${firstError.message}`,
    };
  }

  return {
    metrics: {
      total: totalRes.count ?? 0,
      menunggu: menungguRes.count ?? 0,
      proses: prosesRes.count ?? 0,
      overdue: overdueRes.count ?? 0,
      selesai: selesaiRes.count ?? 0,
    },
    state: 'ready',
    message: null,
  };
}

export async function createSamedayWorkOrder(
  input: SamedayWoInput,
): Promise<{ ok: boolean; row: WorkOrderRow | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      row: null,
      error: 'Supabase belum dikonfigurasi. Tidak dapat menyimpan tiket Sameday.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, row: null, error: 'Klien Supabase belum siap.' };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  let contractorId: string | null = input.contractor_id?.trim() || null;
  if (!contractorId && input.contractor.trim()) {
    const resolvedCt = await resolveContractorFilterIds(input.contractor.trim());
    if (resolvedCt.error) {
      return { ok: false, row: null, error: resolvedCt.error };
    }
    if (resolvedCt.ids.length === 0) {
      return {
        ok: false,
        row: null,
        error: `Kontraktor "${input.contractor.trim()}" tidak ditemukan di tabel contractors.`,
      };
    }
    contractorId = resolvedCt.ids[0];
  }

  const payload: Record<string, unknown> = {
    [cols.ticketCode]: cleanTextId(input.wo_number),
    [cols.scheduledAt]: input.appointment_date.trim(),
    [cols.slotTime]: input.slot_time.trim() || null,
    [cols.customerId]: cleanTextId(input.customer_id) || null,
    [cols.customerName]: input.customer_name.trim(),
    [cols.phone1]: normalizePhone62(input.phone1) || null,
    [cols.phone2]: normalizePhone62(input.phone2) || null,
    [cols.phone3]: normalizePhone62(input.phone3) || null,
    [cols.contractorId]: contractorId,
    [cols.area]: input.area.trim() || null,
    [cols.address]: input.street.trim() || null,
    [cols.streetAlt]: normalizeStreetAlt(input.street_alt),
    [cols.clusterName]: input.cluster_name.trim() || null,
    [cols.fdtCode]: cleanTextId(input.fdt_code) || null,
    [cols.fatCode]: cleanTextId(input.fat_code) || null,
    [cols.serviceType]: input.category.trim() || null,
    [cols.source]: 'sameday',
  };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return {
        ok: false,
        row: null,
        error: `WO Number "${input.wo_number.trim()}" sudah terdaftar di database.`,
      };
    }
    return {
      ok: false,
      row: null,
      error: `Gagal menyimpan WO Sameday: ${error.message}`,
    };
  }

  let mappedRow: WorkOrderRow | null = null;
  if (data) {
    const hydrated = await hydrateWorkOrderRows([mapWorkOrderRow(data as Record<string, unknown>)]);
    mappedRow = hydrated.rows[0] ?? null;
  }

  return {
    ok: true,
    row: mappedRow,
    error: null,
  };
}

export async function fetchWorkOrdersByNumbers(
  woNumbers: string[],
): Promise<{ rowsByNumber: Map<string, WorkOrderRow>; error: string | null }> {
  const result = new Map<string, WorkOrderRow>();
  if (!isSupabaseConfigured || woNumbers.length === 0) {
    return { rowsByNumber: result, error: isSupabaseConfigured ? null : 'Supabase belum dikonfigurasi.' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rowsByNumber: result, error: 'Klien Supabase belum siap.' };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const unique = Array.from(new Set(woNumbers.map((n) => n.trim()).filter(Boolean)));
  const chunkSize = 100;
  const collected: WorkOrderRow[] = [];

  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select('*')
      .in(cols.ticketCode, chunk);

    if (error) {
      return {
        rowsByNumber: result,
        error: `Gagal mencocokkan WO Number: ${error.message}`,
      };
    }

    for (const raw of (data ?? []) as Record<string, unknown>[]) {
      collected.push(mapWorkOrderRow(raw));
    }
  }

  const hydrated = await hydrateWorkOrderRows(collected);
  for (const mapped of hydrated.rows) {
    if (mapped.ticketCode) {
      result.set(mapped.ticketCode.trim().toLowerCase(), mapped);
    }
  }

  return { rowsByNumber: result, error: hydrated.error };
}

export async function rescheduleWorkOrder(params: {
  woId: string;
  newDate: string;
}): Promise<{ ok: boolean; error: string | null }> {
  const cleanDate = extractIsoDateWIB(params.newDate) || params.newDate.trim();
  if (!cleanDate) {
    return { ok: false, error: 'Tanggal baru wajib diisi.' };
  }
  const todayIso = getTodayIsoWIB();
  if (isDateBeforeTodayWIB(cleanDate, todayIso)) {
    return {
      ok: false,
      error: `Tanggal baru (${formatDateWIB(cleanDate)}) tidak boleh sebelum hari ini (${formatDateWIB(todayIso)} WIB).`,
    };
  }

  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Klien Supabase belum siap.' };
  }

  const { error } = await supabase.rpc(SCHEMA_MAPPING.rpcs.rescheduleWo, {
    p_wo: params.woId,
    p_date: cleanDate,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export const STREET_ALT_LABEL = 'Alternatif Address / Patokan';
export const STREET_ALT_PLACEHOLDER = 'Belum ada patokan lokasi';
export const STREET_ALT_MAX_LENGTH = 1000;

export function normalizeStreetAlt(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function formatStreetAltDisplay(value: string | null | undefined): string {
  return normalizeStreetAlt(value) ?? STREET_ALT_PLACEHOLDER;
}

export async function updateWorkOrderStreetAlt(
  woId: string,
  value: string,
): Promise<{ ok: boolean; row: WorkOrderRow | null; streetAlt: string; error: string | null }> {
  const cleanId = woId.trim();
  if (!cleanId) {
    return { ok: false, row: null, streetAlt: '', error: 'ID Work Order tidak valid.' };
  }

  const trimmed = value.trim();
  if (trimmed.length > STREET_ALT_MAX_LENGTH) {
    return {
      ok: false,
      row: null,
      streetAlt: '',
      error: `${STREET_ALT_LABEL} maksimal ${STREET_ALT_MAX_LENGTH} karakter.`,
    };
  }

  if (!isSupabaseConfigured) {
    return {
      ok: false,
      row: null,
      streetAlt: '',
      error: 'Supabase belum dikonfigurasi. Tidak dapat menyimpan perubahan patokan.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, row: null, streetAlt: '', error: 'Klien Supabase belum siap.' };
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionErr || !accessToken) {
    return {
      ok: false,
      row: null,
      streetAlt: '',
      error: 'Sesi autentikasi tidak ditemukan. Silakan masuk kembali.',
    };
  }

  const normalized = normalizeStreetAlt(trimmed);

  let payload: {
    ok?: boolean;
    row?: Record<string, unknown>;
    streetAlt?: string;
    error?: string;
  } = {};
  let resOk = false;
  let status = 0;

  try {
    const res = await fetch('/api/wo-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'update_street_alt',
        woId: cleanId,
        streetAlt: normalized,
      }),
    });
    resOk = res.ok;
    status = res.status;
    payload = (await res.json().catch(() => ({}))) as typeof payload;
  } catch {
    return {
      ok: false,
      row: null,
      streetAlt: '',
      error: 'Tidak dapat menghubungi server untuk menyimpan patokan.',
    };
  }

  if (!resOk || !payload.ok || !payload.row) {
    return {
      ok: false,
      row: null,
      streetAlt: '',
      error:
        payload.error ||
        `Gagal menyimpan ${STREET_ALT_LABEL}${status ? ` (HTTP ${status})` : ''}.`,
    };
  }

  const rawRow = payload.row;
  const hydrated = await hydrateWorkOrderRows([mapWorkOrderRow(rawRow)]);
  const mappedRow = hydrated.rows[0] ?? mapWorkOrderRow(rawRow);
  return {
    ok: true,
    row: mappedRow,
    streetAlt: mappedRow.streetAlt,
    error: null,
  };
}

export function buildWorkOrderSummary(order: WorkOrderRow): string {
  const overdueDays = getOverdueDaysWIB(order.scheduledAt, order.status);
  const phones = [order.phone1, order.phone2, order.phone3].filter(Boolean).join(' / ');
  const mainAddress = [order.address, order.clusterName]
    .filter(Boolean)
    .join(', ');
  const streetAlt = normalizeStreetAlt(order.streetAlt);
  const network = [
    order.fdtCode ? `FDT: ${order.fdtCode}` : '',
    order.fatCode ? `FAT: ${order.fatCode}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const lines: string[] = [
    `WO: ${order.ticketCode || '-'}`,
    `Status: ${order.status || '-'}${order.source ? ` (${order.source})` : ''}`,
    `Jadwal: ${formatDateWIB(order.scheduledAt)}${order.slotTime ? ` · Slot ${order.slotTime}` : ''}`,
  ];

  if (overdueDays > 0) {
    lines.push(`Overdue: ${formatOverdueDuration(overdueDays)}`);
  }

  lines.push(
    `Pelanggan: ${order.customerName || '-'}${order.customerId ? ` (ID: ${order.customerId})` : ''}`,
  );
  if (phones) lines.push(`Telepon: ${phones}`);
  if (mainAddress) lines.push(`Alamat: ${mainAddress}`);
  lines.push(`${STREET_ALT_LABEL}: ${streetAlt ?? STREET_ALT_PLACEHOLDER}`);
  if (order.area) lines.push(`Area: ${order.area}`);
  if (network) lines.push(`Jaringan: ${network}`);
  if (order.serviceType) lines.push(`Kategori: ${order.serviceType}`);
  lines.push(`Kontraktor: ${order.contractor || '-'}`);
  lines.push(`Installer: ${order.installer || '-'}`);
  if (order.updatedAt) lines.push(`Update: ${formatDateTimeWIB(order.updatedAt)}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
