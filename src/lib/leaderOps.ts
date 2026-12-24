import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { extractIsoDateWIB, getTodayIsoWIB } from './date';
import { mapWorkOrderRow } from './workOrders';
import {
  applyIdListFilter,
  hydrateWorkOrderRows,
  resolveContractorFilterIds,
} from './woRelations';
import type {
  AppSettings,
  AttendanceRecord,
  ContractorRecapRow,
  InstallerDirectoryItem,
  InstallerProgressRow,
  LeaveRecord,
  UserProfile,
  WaTemplateItem,
  WorkOrderRow,
} from '../types/app';

export const DEFAULT_QUOTA_FALLBACK = 6;
export const DEFAULT_SLA_HOURS_FALLBACK = 24;

const LOCKED_ASSIGN_STATUSES = new Set(['approved', 'cancelled', 'waiting_verification']);

export function isWoAssignableStatus(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return !LOCKED_ASSIGN_STATUSES.has(normalized);
}

export function isWoCancelled(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return normalized === 'cancelled' || normalized === 'canceled' || normalized === 'batal';
}

export function isWoCompleted(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return normalized === 'approved' || normalized === 'selesai' || normalized === 'done' || normalized === 'verified';
}

export function isWoWaitingVerification(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return normalized === 'waiting_verification' || normalized === 'menunggu verifikasi';
}

export function isWoInProgress(status: string | null | undefined): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return (
    normalized === 'proses' ||
    normalized === 'progress' ||
    normalized === 'on progress' ||
    normalized === 'on_progress' ||
    normalized === 'assigned' ||
    normalized === 'ditugaskan' ||
    normalized === 'jalan'
  );
}

export function isWoUnassigned(order: WorkOrderRow): boolean {
  return !order.installerId?.trim();
}

export function normalizeContractorName(name: string | null | undefined): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getEffectiveQuota(
  installer: Pick<InstallerDirectoryItem, 'dailyQuota'> | null | undefined,
  defaultQuota: number,
): number {
  if (
    installer &&
    typeof installer.dailyQuota === 'number' &&
    Number.isFinite(installer.dailyQuota) &&
    installer.dailyQuota >= 0
  ) {
    return installer.dailyQuota;
  }
  return Number.isFinite(defaultQuota) && defaultQuota >= 0
    ? defaultQuota
    : DEFAULT_QUOTA_FALLBACK;
}

export function isOrderMatchingInstaller(
  order: WorkOrderRow,
  installer: InstallerDirectoryItem,
): boolean {
  const orderInstallerId = order.installerId?.trim() ?? '';
  if (orderInstallerId) {
    return Boolean(installer.id && orderInstallerId.toLowerCase() === installer.id.toLowerCase());
  }
  const orderInstaller = order.installer.trim().toLowerCase();
  if (!orderInstaller) return false;
  if (orderInstaller === installer.id.toLowerCase()) return true;
  if (installer.email && orderInstaller === installer.email.trim().toLowerCase()) return true;
  if (installer.fullName && orderInstaller === installer.fullName.trim().toLowerCase()) return true;
  return false;
}

export function isInstallerMatchingContractor(
  installer: InstallerDirectoryItem,
  contractorValue: string | null | undefined,
): boolean {
  const target = normalizeContractorName(contractorValue);
  if (!target) return false;
  if (installer.contractorId && installer.contractorId.trim().toLowerCase() === target) return true;
  if (installer.contractorName && normalizeContractorName(installer.contractorName) === target) {
    return true;
  }
  return false;
}

export function isOrderWithinLeaderScope(
  order: WorkOrderRow,
  user: UserProfile | null,
): boolean {
  if (!user || user.role === 'superadmin') return true;
  if (user.role !== 'leader') return false;
  const scopes = user.leaderScopes ?? [];
  if (scopes.length === 0) return true;
  const orderContractorId = (order.contractorId ?? '').trim().toLowerCase();
  const orderContractor = normalizeContractorName(order.contractor);
  const orderArea = order.area.trim().toLowerCase();
  return scopes.some((scope) => {
    const scopeContractorId = scope.contractorId.trim().toLowerCase();
    const scopeContractorName = normalizeContractorName(scope.contractorName);
    const contractorOk =
      (!orderContractorId && !orderContractor) ||
      (Boolean(orderContractorId) && orderContractorId === scopeContractorId) ||
      (Boolean(orderContractor) && orderContractor === scopeContractorId) ||
      Boolean(scopeContractorName && orderContractor && orderContractor === scopeContractorName);
    const scopeArea = scope.area.trim().toLowerCase();
    const areaOk = !scopeArea || scopeArea === '*' || !orderArea || orderArea === scopeArea;
    return contractorOk && areaOk;
  });
}

export function findApprovedLeaveForDate(
  staffId: string,
  dateIso: string,
  leaves: LeaveRecord[],
): LeaveRecord | null {
  if (!staffId || !dateIso) return null;
  return (
    leaves.find(
      (leave) =>
        leave.staffId === staffId &&
        leave.status.trim().toLowerCase() === 'approved' &&
        leave.dateFrom <= dateIso &&
        dateIso <= leave.dateTo,
    ) ?? null
  );
}

export function buildInstallerLoadKey(installerId: string, dateIso: string): string {
  return `${installerId}::${dateIso}`;
}

export function computeInstallerLoadMap(
  workOrders: WorkOrderRow[],
  installers: InstallerDirectoryItem[],
): Map<string, number> {
  const map = new Map<string, number>();
  const byId = new Map<string, InstallerDirectoryItem>();
  const byEmail = new Map<string, InstallerDirectoryItem>();
  const byName = new Map<string, InstallerDirectoryItem>();

  for (const inst of installers) {
    byId.set(inst.id, inst);
    if (inst.email) byEmail.set(inst.email.trim().toLowerCase(), inst);
    if (inst.fullName) byName.set(inst.fullName.trim().toLowerCase(), inst);
  }

  for (const order of workOrders) {
    if (isWoCancelled(order.status)) continue;
    const dateIso = extractIsoDateWIB(order.scheduledAt);
    if (!dateIso) continue;

    let resolvedId: string | null = null;
    if (order.installerId && byId.has(order.installerId)) {
      resolvedId = order.installerId;
    } else if (order.installer.trim()) {
      const low = order.installer.trim().toLowerCase();
      if (byId.has(order.installer.trim())) resolvedId = order.installer.trim();
      else if (byEmail.has(low)) resolvedId = byEmail.get(low)!.id;
      else if (byName.has(low)) resolvedId = byName.get(low)!.id;
    }

    if (!resolvedId) continue;
    const key = buildInstallerLoadKey(resolvedId, dateIso);
    map.set(key, (map.get(key) ?? 0) + 1);
  }

  return map;
}

function parseNumericSetting(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    return Number(raw);
  }
  return fallback;
}

export async function fetchAppSettings(): Promise<{
  settings: AppSettings;
  error: string | null;
}> {
  const defaults: AppSettings = {
    defaultQuota: DEFAULT_QUOTA_FALLBACK,
    slaHours: DEFAULT_SLA_HOURS_FALLBACK,
    waTemplates: [],
  };

  if (!isSupabaseConfigured) {
    return { settings: defaults, error: 'Supabase belum dikonfigurasi.' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) return { settings: defaults, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .select('key, value');

  if (error) {
    return { settings: defaults, error: error.message };
  }

  const rows = (data ?? []) as Array<{ key?: string; value?: unknown }>;
  const settings: AppSettings = { ...defaults };

  for (const row of rows) {
    if (row.key === 'default_quota') {
      settings.defaultQuota = parseNumericSetting(row.value, DEFAULT_QUOTA_FALLBACK);
    } else if (row.key === 'sla_hours') {
      settings.slaHours = parseNumericSetting(row.value, DEFAULT_SLA_HOURS_FALLBACK);
    } else if (row.key === 'wa_templates' && Array.isArray(row.value)) {
      settings.waTemplates = row.value as Array<string | WaTemplateItem>;
    }
  }

  return { settings, error: null };
}

export async function updateDefaultQuotaSetting(
  newQuota: number,
): Promise<{ ok: boolean; error: string | null }> {
  if (!Number.isInteger(newQuota) || newQuota < 0) {
    return { ok: false, error: 'Kuota default harus bilangan bulat ≥ 0.' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .upsert({ key: 'default_quota', value: newQuota }, { onConflict: 'key' });

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

export async function updateInstallerDailyQuota(
  staffId: string,
  dailyQuota: number | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (dailyQuota !== null && (!Number.isInteger(dailyQuota) || dailyQuota < 0)) {
    return { ok: false, error: 'Kuota harus bilangan bulat ≥ 0 atau kosong (ikut default).' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.profilesTable)
    .update({ [SCHEMA_MAPPING.profileQuotaColumn]: dailyQuota })
    .eq(SCHEMA_MAPPING.profileIdColumn, staffId);

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

function readPhoneCandidate(row: Record<string, unknown>): string | null {
  const candidates = ['phone', 'wa_number', 'phone_number', 'whatsapp', 'no_hp', 'telepon'];
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function readQuotaCandidate(row: Record<string, unknown>): number | null {
  const candidates = [SCHEMA_MAPPING.profileQuotaColumn, 'daily_quota', 'quota', 'kuota'];
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

export async function fetchInstallersDirectory(
  accessToken: string | null,
  user: UserProfile | null,
): Promise<{
  installers: InstallerDirectoryItem[];
  source: 'api' | 'supabase' | 'none';
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { installers: [], source: 'none', error: 'Supabase belum dikonfigurasi.' };
  }

  // Prioritas 1: endpoint server /api/installers agar email auth.users terisi lengkap
  if (accessToken) {
    try {
      const res = await fetch('/api/installers', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { installers?: InstallerDirectoryItem[] };
        return {
          installers: Array.isArray(data.installers) ? data.installers : [],
          source: 'api',
          error: null,
        };
      }
    } catch {
      // Lanjut fallback query profiles langsung
    }
  }

  // Prioritas 2: query langsung ke Supabase tunduk RLS
  const supabase = getSupabaseClient();
  if (!supabase) return { installers: [], source: 'none', error: 'Klien Supabase belum siap.' };

  const [profilesRes, contractorsRes] = await Promise.all([
    supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select('*')
      .eq(SCHEMA_MAPPING.profileRoleColumn, 'installer'),
    supabase.from(SCHEMA_MAPPING.contractorsTable).select('id, name').order('name'),
  ]);

  if (profilesRes.error) {
    return { installers: [], source: 'supabase', error: profilesRes.error.message };
  }

  const contractorMap = new Map<string, string>();
  for (const c of (contractorsRes.data ?? []) as Array<{ id: string; name: string }>) {
    contractorMap.set(c.id, c.name);
  }

  const allowedContractorIds = new Set<string>();
  if (user?.role === 'leader' && user.leaderScopes?.length) {
    for (const s of user.leaderScopes) {
      if (s.contractorId) allowedContractorIds.add(s.contractorId);
    }
  }

  const installers = ((profilesRes.data ?? []) as Array<Record<string, unknown>>)
    .map((row) => {
      const id = String(row.id ?? '');
      const rawContractorId = row[SCHEMA_MAPPING.profileContractorIdColumn];
      const contractorId =
        typeof rawContractorId === 'string' && rawContractorId.trim()
          ? rawContractorId.trim()
          : null;
      const rawName = row[SCHEMA_MAPPING.profileNameColumn];
      return {
        id,
        email: typeof row.email === 'string' ? row.email.trim() : '',
        fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
        phone: readPhoneCandidate(row),
        active: row[SCHEMA_MAPPING.profileActiveColumn] === true,
        contractorId,
        contractorName: contractorId ? (contractorMap.get(contractorId) ?? null) : null,
        dailyQuota: readQuotaCandidate(row),
      };
    })
    .filter((item) => {
      if (user?.role !== 'leader') return true;
      if (allowedContractorIds.size === 0) return false;
      return Boolean(item.contractorId && allowedContractorIds.has(item.contractorId));
    })
    .sort((a, b) => {
      const nameA = (a.fullName || a.email || a.id).toLowerCase();
      const nameB = (b.fullName || b.email || b.id).toLowerCase();
      return nameA.localeCompare(nameB, 'id');
    });

  return { installers, source: 'supabase', error: null };
}

function mapAttendanceRow(raw: Record<string, unknown>): AttendanceRecord {
  const numOrNull = (val: unknown): number | null => {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) return Number(val);
    return null;
  };
  return {
    staffId: String(raw.staff_id ?? ''),
    workDate: String(raw.work_date ?? ''),
    inAt: raw.in_at ? String(raw.in_at) : null,
    outAt: raw.out_at ? String(raw.out_at) : null,
    lat: numOrNull(raw.lat),
    lng: numOrNull(raw.lng),
    selfiePath: raw.selfie_path ? String(raw.selfie_path) : null,
    inAddress: raw.in_address ? String(raw.in_address) : null,
    outLat: numOrNull(raw.out_lat),
    outLng: numOrNull(raw.out_lng),
    outSelfiePath: raw.out_selfie_path ? String(raw.out_selfie_path) : null,
    outAddress: raw.out_address ? String(raw.out_address) : null,
  };
}

export async function fetchAttendanceByDate(
  workDate: string,
): Promise<{ records: AttendanceRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) return { records: [], error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { records: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.attendanceTable)
    .select('*')
    .eq('work_date', workDate);

  if (error) return { records: [], error: error.message };
  return {
    records: ((data ?? []) as Record<string, unknown>[]).map(mapAttendanceRow),
    error: null,
  };
}

export async function fetchAttendanceHistoryForStaff(
  staffId: string,
  limit = 14,
): Promise<{ records: AttendanceRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) return { records: [], error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { records: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.attendanceTable)
    .select('*')
    .eq('staff_id', staffId)
    .order('work_date', { ascending: false })
    .limit(limit);

  if (error) return { records: [], error: error.message };
  return {
    records: ((data ?? []) as Record<string, unknown>[]).map(mapAttendanceRow),
    error: null,
  };
}

function mapLeaveRow(raw: Record<string, unknown>): LeaveRecord {
  return {
    id: String(raw.id ?? ''),
    staffId: String(raw.staff_id ?? ''),
    dateFrom: extractIsoDateWIB(raw.date_from ? String(raw.date_from) : ''),
    dateTo: extractIsoDateWIB(raw.date_to ? String(raw.date_to) : ''),
    kind: raw.kind ? String(raw.kind) : 'Cuti',
    note: raw.note ? String(raw.note) : '',
    status: raw.status ? String(raw.status) : 'requested',
    decidedBy: raw.decided_by ? String(raw.decided_by) : null,
  };
}

export async function fetchLeavesOverlapping(
  dateFrom: string,
  dateTo: string,
): Promise<{ leaves: LeaveRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) return { leaves: [], error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { leaves: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .select('id, staff_id, date_from, date_to, kind, note, status, decided_by')
    .lte('date_from', dateTo)
    .gte('date_to', dateFrom)
    .order('date_from', { ascending: false });

  if (error) return { leaves: [], error: error.message };
  return {
    leaves: ((data ?? []) as Record<string, unknown>[]).map(mapLeaveRow),
    error: null,
  };
}

export async function fetchLeavesForStaff(
  staffId: string,
  limit = 20,
): Promise<{ leaves: LeaveRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) return { leaves: [], error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { leaves: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .select('id, staff_id, date_from, date_to, kind, note, status, decided_by')
    .eq('staff_id', staffId)
    .order('date_from', { ascending: false })
    .limit(limit);

  if (error) return { leaves: [], error: error.message };
  return {
    leaves: ((data ?? []) as Record<string, unknown>[]).map(mapLeaveRow),
    error: null,
  };
}

export async function fetchWorkOrdersForRange(params: {
  dateFrom?: string;
  dateTo?: string;
  contractor?: string;
  area?: string;
  limit?: number;
}): Promise<{ rows: WorkOrderRow[]; truncated?: boolean; error: string | null }> {
  if (!isSupabaseConfigured) return { rows: [], truncated: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], truncated: false, error: 'Klien Supabase belum siap.' };

  const ctFilter = await resolveContractorFilterIds(params.contractor);
  if (ctFilter.error) {
    return { rows: [], truncated: false, error: ctFilter.error };
  }
  if (ctFilter.unmatched) {
    return { rows: [], truncated: false, error: null };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const maxRows = params.limit ?? 1500;
  const pageSize = 1000;
  const collected: WorkOrderRow[] = [];
  let plainDate = false;
  let offset = 0;
  let totalCount: number | null = null;

  while (collected.length < maxRows) {
    const fetchCount = Math.min(pageSize, maxRows - collected.length);
    const runQuery = async (usePlain: boolean) => {
      let query = supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select('*', { count: offset === 0 ? 'exact' : undefined })
        .order(cols.scheduledAt, { ascending: true, nullsFirst: false })
        .order(cols.slotTime, { ascending: true, nullsFirst: false })
        .order(cols.id, { ascending: true })
        .range(offset, offset + fetchCount - 1);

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

    let res = await runQuery(plainDate);
    if (
      res.error &&
      !plainDate &&
      /invalid input syntax for type date/i.test(res.error.message) &&
      (params.dateFrom || params.dateTo)
    ) {
      plainDate = true;
      res = await runQuery(true);
    }

    if (res.error) return { rows: [], truncated: false, error: res.error.message };
    if (offset === 0 && typeof res.count === 'number') totalCount = res.count;

    const batch = ((res.data ?? []) as Record<string, unknown>[]).map((raw) =>
      mapWorkOrderRow(raw),
    );
    collected.push(...batch);
    if (batch.length < fetchCount) break;
    offset += batch.length;
  }

  const hydrated = await hydrateWorkOrderRows(collected);
  const truncated =
    totalCount !== null ? totalCount > collected.length : collected.length >= maxRows;

  return {
    rows: hydrated.rows,
    truncated,
    error: hydrated.error,
  };
}

export async function assignWorkOrderRpc(
  woId: string,
  installerId: string,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.rpc(SCHEMA_MAPPING.rpcs.assignWo, {
    p_wo: woId,
    p_installer: installerId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}

export function buildInstallerProgressRows(params: {
  installers: InstallerDirectoryItem[];
  workOrders: WorkOrderRow[];
  attendance: AttendanceRecord[];
  leaves: LeaveRecord[];
  defaultQuota: number;
  targetDate: string;
}): InstallerProgressRow[] {
  const attendanceMap = new Map<string, AttendanceRecord>();
  for (const att of params.attendance) {
    attendanceMap.set(att.staffId, att);
  }

  const todayIso = getTodayIsoWIB();

  return params.installers.map((installer) => {
    const matched = params.workOrders.filter((wo) => isOrderMatchingInstaller(wo, installer));
    let menunggu = 0;
    let proses = 0;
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

      if (!cancelled && woDate === params.targetDate) {
        loadToday += 1;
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

    return {
      installer,
      effectiveQuota,
      loadToday,
      remainingQuota,
      totalWo: matched.length,
      menunggu,
      proses,
      waitingVerification,
      selesai,
      overdue,
      batal,
      attendance: attendanceMap.get(installer.id) ?? null,
      activeLeave: findApprovedLeaveForDate(installer.id, params.targetDate, params.leaves),
      workOrders: matched.sort((a, b) => (a.slotTime || '').localeCompare(b.slotTime || '')),
    };
  });
}

export function buildContractorRecapRows(
  workOrders: WorkOrderRow[],
  installers: InstallerDirectoryItem[],
  defaultQuota: number,
): ContractorRecapRow[] {
  const todayIso = getTodayIsoWIB();
  const groupMap = new Map<string, ContractorRecapRow>();

  const ensureGroup = (contractorName: string): ContractorRecapRow => {
    const key = contractorName.trim() || 'Tanpa Kontraktor';
    let existing = groupMap.get(key);
    if (!existing) {
      existing = {
        contractor: key,
        totalWo: 0,
        unassigned: 0,
        menunggu: 0,
        proses: 0,
        waitingVerification: 0,
        selesai: 0,
        overdue: 0,
        batal: 0,
        activeInstallers: 0,
        totalDailyQuota: 0,
        areas: [],
      };
      groupMap.set(key, existing);
    }
    return existing;
  };

  const areaMaps = new Map<string, Map<string, ContractorRecapRow['areas'][number]>>();

  for (const wo of workOrders) {
    const group = ensureGroup(wo.contractor);
    const areaKey = wo.area.trim() || 'Tanpa Area';
    let aMap = areaMaps.get(group.contractor);
    if (!aMap) {
      aMap = new Map();
      areaMaps.set(group.contractor, aMap);
    }
    let areaRow = aMap.get(areaKey);
    if (!areaRow) {
      areaRow = {
        area: areaKey,
        totalWo: 0,
        unassigned: 0,
        proses: 0,
        waitingVerification: 0,
        selesai: 0,
        overdue: 0,
        batal: 0,
      };
      aMap.set(areaKey, areaRow);
    }

    const cancelled = isWoCancelled(wo.status);
    const completed = isWoCompleted(wo.status);
    const waiting = isWoWaitingVerification(wo.status);
    const inProg = isWoInProgress(wo.status);
    const unassigned = isWoUnassigned(wo);
    const woDate = extractIsoDateWIB(wo.scheduledAt);
    const isOverdue = Boolean(!cancelled && !completed && woDate && woDate < todayIso);

    group.totalWo += 1;
    areaRow.totalWo += 1;
    if (unassigned && !cancelled) {
      group.unassigned += 1;
      areaRow.unassigned += 1;
    }
    if (cancelled) {
      group.batal += 1;
      areaRow.batal += 1;
    } else if (completed) {
      group.selesai += 1;
      areaRow.selesai += 1;
    } else if (waiting) {
      group.waitingVerification += 1;
      areaRow.waitingVerification += 1;
    } else if (inProg) {
      group.proses += 1;
      areaRow.proses += 1;
    } else {
      group.menunggu += 1;
    }
    if (isOverdue) {
      group.overdue += 1;
      areaRow.overdue += 1;
    }
  }

  for (const inst of installers) {
    if (!inst.active) continue;
    const contractorLabel = inst.contractorName || inst.contractorId || 'Tanpa Kontraktor';
    const group = ensureGroup(contractorLabel);
    group.activeInstallers += 1;
    group.totalDailyQuota += getEffectiveQuota(inst, defaultQuota);
  }

  return Array.from(groupMap.values())
    .map((group) => {
      const areas = Array.from(areaMaps.get(group.contractor)?.values() ?? []).sort((a, b) =>
        a.area.localeCompare(b.area, 'id'),
      );
      return { ...group, areas };
    })
    .sort((a, b) => a.contractor.localeCompare(b.contractor, 'id'));
}
