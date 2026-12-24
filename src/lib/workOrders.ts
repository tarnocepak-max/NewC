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
import type {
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

export function mapWorkOrderRow(raw: Record<string, unknown>): WorkOrderRow {
  const cols = SCHEMA_MAPPING.woColumns;
  const str = (key: string) => {
    const val = raw[key];
    return val === null || val === undefined ? '' : String(val);
  };
  const nullableStr = (key: string) => {
    const val = raw[key];
    return val === null || val === undefined || val === '' ? null : String(val);
  };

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
    contractor: str(cols.contractor),
    installer: str(cols.installer),
    installerId: nullableStr(cols.installerId),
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
    activeOnly: !hasExplicitStatus,
  };
}

function buildFilteredQuery(
  filter: WorkOrderFilter,
  usePlainDateBounds: boolean,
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

  if (filter.status && filter.status !== 'SEMUA') {
    if (filter.status === '__UNASSIGNED__') {
      query = query.or(`${cols.installer}.is.null,${cols.installer}.eq.`);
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

  if (filter.contractor.trim()) {
    query = query.eq(cols.contractor, filter.contractor.trim());
  }

  if (filter.area.trim()) {
    query = query.eq(cols.area, filter.area.trim());
  }

  if (filter.slot.trim()) {
    query = query.eq(cols.slotTime, filter.slot.trim());
  }

  if (filter.installer.trim()) {
    if (filter.installer === '__EMPTY__') {
      query = query.or(`${cols.installer}.is.null,${cols.installer}.eq.`);
    } else {
      query = query.eq(cols.installer, filter.installer.trim());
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
    const clean = filter.search.trim().replace(/[,%()]/g, '');
    if (clean) {
      query = query.or(
        [
          `${cols.ticketCode}.ilike.%${clean}%`,
          `${cols.customerName}.ilike.%${clean}%`,
          `${cols.address}.ilike.%${clean}%`,
          `${cols.phone1}.ilike.%${clean}%`,
          `${cols.customerId}.ilike.%${clean}%`,
        ].join(','),
      );
    }
  }

  return query;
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

  let query = buildFilteredQuery(filter, false);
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
    const retryQuery = buildFilteredQuery(filter, true);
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

  return {
    rows: ((data ?? []) as Record<string, unknown>[]).map(mapWorkOrderRow),
    total: count ?? 0,
    state: 'ready',
    message: null,
  };
}

export interface ExportBatchResult<T> {
  rows: T[];
  total: number | null;
  error: string | null;
}

export async function fetchBatchedWorkOrders<T>(params: {
  batchSize?: number;
  fetchBatch: (from: number, to: number, batchIndex: number) => Promise<ExportBatchResult<T>>;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<{ ok: boolean; rows: T[]; error: string | null }> {
  const batchSize = Math.max(1, params.batchSize ?? 500);
  const collected: T[] = [];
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

    collected.push(...res.rows);
    const totalForProgress = knownTotal ?? collected.length;
    params.onProgress?.(collected.length, totalForProgress);

    if (res.rows.length === 0) break;
    if (knownTotal !== null && collected.length >= knownTotal) break;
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

  let usePlainDateBounds = false;

  return fetchBatchedWorkOrders<WorkOrderRow>({
    batchSize: options?.batchSize ?? 500,
    onProgress: options?.onProgress,
    fetchBatch: async (from, to) => {
      let query = buildFilteredQuery(filter, usePlainDateBounds, { from, to });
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
        const retryQuery = buildFilteredQuery(filter, true, { from, to });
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

      return {
        rows: ((data ?? []) as Record<string, unknown>[]).map(mapWorkOrderRow),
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
  const selectCols = [
    cols.contractor,
    cols.area,
    cols.slotTime,
    cols.installer,
    cols.status,
  ].join(', ');

  const contractorsRaw: Array<unknown> = [];
  const areasRaw: Array<unknown> = [];
  const slotsRaw: Array<unknown> = [];
  const installersRaw: Array<unknown> = [];
  const statusesRaw: Array<unknown> = [];

  const fetchContractorsAll = async () => {
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.contractorsTable)
        .select('name')
        .order('name', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) break;
      const batch = (data ?? []) as Array<Record<string, unknown>>;
      for (const r of batch) contractorsRaw.push(r.name);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
  };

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
        contractorsRaw.push(r[cols.contractor]);
        areasRaw.push(r[cols.area]);
        slotsRaw.push(r[cols.slotTime]);
        installersRaw.push(r[cols.installer]);
        statusesRaw.push(r[cols.status]);
      }
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
  };

  await Promise.all([fetchContractorsAll(), fetchWorkOrderOptionsAll()]);

  return {
    contractors: uniqueSorted(contractorsRaw),
    areas: uniqueSorted(areasRaw),
    slots: uniqueSorted(slotsRaw),
    installers: uniqueSorted(installersRaw),
    statuses: uniqueSorted(statusesRaw),
  };
}

export async function fetchContractorsList(): Promise<string[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from(SCHEMA_MAPPING.contractorsTable)
    .select('name')
    .order('name');

  return uniqueSorted(((data ?? []) as Array<{ name?: string }>).map((r) => r.name));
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

  let overdueQuery = supabase
    .from(table)
    .select('*', { count: 'exact', head: true })
    .lt(cols.scheduledAt, `${todayIso}T00:00:00+07:00`);
  for (const excluded of NON_OVERDUE_STATUSES) {
    overdueQuery = overdueQuery.neq(cols.status, excluded);
  }

  const [totalRes, menungguRes, prosesRes, overdueRes, selesaiRes] = await Promise.all([
    supabase.from(table).select('*', { count: 'exact', head: true }),
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_WAITING_STATUSES),
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_IN_PROGRESS_STATUSES),
    overdueQuery,
    supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .in(cols.status, METRIC_COMPLETED_STATUSES),
  ]);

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
  const payload: Record<string, unknown> = {
    [cols.ticketCode]: cleanTextId(input.wo_number),
    [cols.scheduledAt]: input.appointment_date.trim(),
    [cols.slotTime]: input.slot_time.trim() || null,
    [cols.customerId]: cleanTextId(input.customer_id) || null,
    [cols.customerName]: input.customer_name.trim(),
    [cols.phone1]: normalizePhone62(input.phone1) || null,
    [cols.phone2]: normalizePhone62(input.phone2) || null,
    [cols.phone3]: normalizePhone62(input.phone3) || null,
    [cols.contractor]: input.contractor.trim() || null,
    [cols.area]: input.area.trim() || null,
    [cols.address]: input.street.trim() || null,
    [cols.streetAlt]: input.street_alt.trim() || null,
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

  return {
    ok: true,
    row: data ? mapWorkOrderRow(data as Record<string, unknown>) : null,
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
      const mapped = mapWorkOrderRow(raw);
      if (mapped.ticketCode) {
        result.set(mapped.ticketCode.trim().toLowerCase(), mapped);
      }
    }
  }

  return { rowsByNumber: result, error: null };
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

export function buildWorkOrderSummary(order: WorkOrderRow): string {
  const overdueDays = getOverdueDaysWIB(order.scheduledAt, order.status);
  const phones = [order.phone1, order.phone2, order.phone3].filter(Boolean).join(' / ');
  const fullAddress = [order.address, order.streetAlt, order.clusterName]
    .filter(Boolean)
    .join(', ');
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
  if (fullAddress) lines.push(`Alamat: ${fullAddress}`);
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
