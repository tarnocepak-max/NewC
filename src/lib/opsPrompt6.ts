import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import {
  fetchContractorNameMapByIds,
  fetchProfileDisplayNameMapByIds,
  fetchWorkOrderRawRowsByIdsChunked,
} from './woRelations';
import { extractIsoDateWIB, getTodayIsoWIB } from './date';
import { mapAttendanceRow, getAttendanceSignedUrl } from './installerOps';
import { normalizeContractorName } from './leaderOps';
import type {
  AppRole,
  AttendanceRecord,
  BasecampRecord,
  ContractorRecord,
  InstallerLastLocation,
  LeaveRecord,
  MapEvidencePoint,
  RosterSettings,
  RosterShiftCode,
  StaffDirectoryRecord,
  UserProfile,
} from '../types/app';

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);

export const LOCATION_ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 menit

export function isLocationFresh(
  location: InstallerLastLocation | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!location?.recordedAt) return false;
  const ts = new Date(location.recordedAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= LOCATION_ONLINE_WINDOW_MS && ts <= nowMs + 60_000;
}

function numOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
    return Number(val);
  }
  return null;
}

export function isLeaderAllowedContractor(
  user: UserProfile | null,
  contractorId: string | null | undefined,
  contractorName?: string | null,
): boolean {
  if (!user || user.role !== 'leader') return true;
  const scopes = user.leaderScopes ?? [];
  if (scopes.length === 0) return false;
  const targetId = (contractorId ?? '').trim().toLowerCase();
  const targetName = normalizeContractorName(contractorName);
  return scopes.some((scope) => {
    const scopeId = scope.contractorId.trim().toLowerCase();
    const scopeName = normalizeContractorName(scope.contractorName);
    if (targetId && scopeId && targetId === scopeId) return true;
    if (targetName && scopeName && targetName === scopeName) return true;
    return false;
  });
}

// ---------- Contractors CRUD ----------

export async function fetchContractorsList(): Promise<{
  contractors: ContractorRecord[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { contractors: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { contractors: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.contractorsTable)
    .select('id, name')
    .order('name', { ascending: true });

  if (error) return { contractors: [], error: error.message };
  return {
    contractors: ((data ?? []) as Array<{ id?: unknown; name?: unknown }>)
      .map((row) => ({
        id: String(row.id ?? ''),
        name: String(row.name ?? '').trim(),
      }))
      .filter((item) => item.id && item.name),
    error: null,
  };
}

export async function createContractor(
  name: string,
): Promise<{ ok: boolean; contractor: ContractorRecord | null; error: string | null }> {
  const clean = name.trim();
  if (!clean) return { ok: false, contractor: null, error: 'Nama kontraktor wajib diisi.' };
  if (!isSupabaseConfigured) {
    return { ok: false, contractor: null, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, contractor: null, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.contractorsTable)
    .insert({ name: clean })
    .select('id, name')
    .single();

  if (error) return { ok: false, contractor: null, error: error.message };
  return {
    ok: true,
    contractor: {
      id: String((data as { id?: unknown }).id ?? ''),
      name: String((data as { name?: unknown }).name ?? clean),
    },
    error: null,
  };
}

export async function updateContractor(
  id: string,
  name: string,
): Promise<{ ok: boolean; error: string | null }> {
  const clean = name.trim();
  if (!id || !clean) return { ok: false, error: 'ID dan nama kontraktor wajib diisi.' };
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.contractorsTable)
    .update({ name: clean })
    .eq('id', id);

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

export async function deleteContractor(id: string): Promise<{ ok: boolean; error: string | null }> {
  if (!id) return { ok: false, error: 'ID kontraktor tidak valid.' };
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.from(SCHEMA_MAPPING.contractorsTable).delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

// ---------- Staff Directory ----------

export async function fetchAllStaffDirectory(
  user: UserProfile | null,
  accessToken: string | null,
): Promise<{ staff: StaffDirectoryRecord[]; contractors: ContractorRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { staff: [], contractors: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { staff: [], contractors: [], error: 'Klien Supabase belum siap.' };

  const [profilesRes, contractorsRes] = await Promise.all([
    supabase.from(SCHEMA_MAPPING.profilesTable).select('*'),
    supabase.from(SCHEMA_MAPPING.contractorsTable).select('id, name').order('name', { ascending: true }),
  ]);

  const contractors: ContractorRecord[] = ((contractorsRes.data ?? []) as Array<{ id?: unknown; name?: unknown }>)
    .map((c) => ({ id: String(c.id ?? ''), name: String(c.name ?? '').trim() }))
    .filter((c) => c.id && c.name);

  const contractorNameMap = new Map<string, string>();
  for (const c of contractors) contractorNameMap.set(c.id, c.name);

  // Opsional perkaya email installer lewat endpoint /api/installers bila tersedia
  const emailEnrich = new Map<string, string>();
  if (accessToken) {
    try {
      const res = await fetch('/api/installers', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          installers?: Array<{ id?: string; email?: string }>;
        };
        for (const inst of payload.installers ?? []) {
          if (inst.id && inst.email) emailEnrich.set(inst.id, inst.email);
        }
      }
    } catch {
      // Gunakan fallback kolom profiles saja
    }
  }

  if (profilesRes.error) {
    return { staff: [], contractors, error: profilesRes.error.message };
  }

  const staff: StaffDirectoryRecord[] = ((profilesRes.data ?? []) as Array<Record<string, unknown>>)
    .map((row) => {
      const id = String(row[SCHEMA_MAPPING.profileIdColumn] ?? row.id ?? '');
      const roleRaw = String(row[SCHEMA_MAPPING.profileRoleColumn] ?? 'installer').toLowerCase();
      const role: AppRole = VALID_ROLES.has(roleRaw as AppRole) ? (roleRaw as AppRole) : 'installer';
      const rawContractorId = row[SCHEMA_MAPPING.profileContractorIdColumn];
      const contractorId =
        typeof rawContractorId === 'string' && rawContractorId.trim() ? rawContractorId.trim() : null;
      const rawName = row[SCHEMA_MAPPING.profileNameColumn];
      const rawEmail = typeof row.email === 'string' ? row.email.trim() : '';

      return {
        id,
        email: rawEmail || emailEnrich.get(id) || '',
        fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
        role,
        active: row[SCHEMA_MAPPING.profileActiveColumn] !== false,
        contractorId,
        contractorName: contractorId ? (contractorNameMap.get(contractorId) ?? null) : null,
        dailyQuota: numOrNull(row[SCHEMA_MAPPING.profileQuotaColumn] ?? row.daily_quota ?? row.quota),
      };
    })
    .filter((item) => {
      if (!item.id) return false;
      if (user?.role === 'leader') {
        if (item.id === user.id) return true;
        return isLeaderAllowedContractor(user, item.contractorId, item.contractorName);
      }
      if (user?.role === 'installer') {
        return item.id === user.id;
      }
      return true;
    })
    .sort((a, b) => {
      const nameA = (a.fullName || a.email || a.id).toLowerCase();
      const nameB = (b.fullName || b.email || b.id).toLowerCase();
      return nameA.localeCompare(nameB, 'id');
    });

  return { staff, contractors, error: null };
}

// ---------- Attendance Monitoring & Locations ----------

export async function fetchAllAttendanceByDate(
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
    records: ((data ?? []) as Array<Record<string, unknown>>).map(mapAttendanceRow),
    error: null,
  };
}

export async function fetchLatestInstallerLocations(
  limit = 600,
): Promise<{ byStaffId: Map<string, InstallerLastLocation>; list: InstallerLastLocation[]; error: string | null }> {
  const byStaffId = new Map<string, InstallerLastLocation>();
  if (!isSupabaseConfigured) {
    return { byStaffId, list: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { byStaffId, list: [], error: 'Klien Supabase belum siap.' };

  let res = await supabase
    .from(SCHEMA_MAPPING.installerLocationsTable)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (res.error && /created_at/i.test(res.error.message)) {
    res = await supabase
      .from(SCHEMA_MAPPING.installerLocationsTable)
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(limit);
  }

  if (res.error && /updated_at/i.test(res.error.message)) {
    res = await supabase.from(SCHEMA_MAPPING.installerLocationsTable).select('*').limit(limit);
  }

  if (res.error) {
    return { byStaffId, list: [], error: res.error.message };
  }

  const rows = ((res.data ?? []) as Array<Record<string, unknown>>).map((raw) => {
    const staffId = String(raw.staff_id ?? raw.user_id ?? raw.installer_id ?? '').trim();
    const lat = numOrNull(raw.lat);
    const lng = numOrNull(raw.lng);
    const accuracyM = numOrNull(raw.accuracy_m ?? raw.accuracy);
    const recordedAt = String(raw.created_at ?? raw.recorded_at ?? raw.updated_at ?? '');
    return { staffId, lat, lng, accuracyM, recordedAt };
  });

  // Sort terbaru di depan untuk menjaga akurasi bila query fallback tanpa ORDER BY
  rows.sort((a, b) => {
    const ta = new Date(a.recordedAt).getTime() || 0;
    const tb = new Date(b.recordedAt).getTime() || 0;
    return tb - ta;
  });

  for (const row of rows) {
    if (!row.staffId || row.lat === null || row.lng === null) continue;
    if (byStaffId.has(row.staffId)) continue;
    byStaffId.set(row.staffId, {
      staffId: row.staffId,
      lat: row.lat,
      lng: row.lng,
      accuracyM: row.accuracyM,
      recordedAt: row.recordedAt || new Date().toISOString(),
    });
  }

  return {
    byStaffId,
    list: Array.from(byStaffId.values()),
    error: null,
  };
}

export { getAttendanceSignedUrl };

// ---------- Roster (settings.roster) ----------

export function createDefaultRosterSettings(): RosterSettings {
  return {
    version: 1,
    cycleWorkDays: 6,
    cycleOffDays: 1,
    baseDate: getTodayIsoWIB(),
    staffOffsets: {},
    manualOverrides: {},
    updatedAt: null,
    updatedBy: null,
  };
}

function parseRosterValue(raw: unknown): RosterSettings {
  const defaults = createDefaultRosterSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  const cycleWorkDays = Number(obj.cycleWorkDays ?? obj.work_days ?? 6);
  const cycleOffDays = Number(obj.cycleOffDays ?? obj.off_days ?? 1);
  const baseDate =
    typeof obj.baseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.baseDate)
      ? obj.baseDate
      : defaults.baseDate;

  const staffOffsets: Record<string, number> = {};
  if (obj.staffOffsets && typeof obj.staffOffsets === 'object' && !Array.isArray(obj.staffOffsets)) {
    for (const [key, val] of Object.entries(obj.staffOffsets as Record<string, unknown>)) {
      const n = Number(val);
      if (Number.isFinite(n)) staffOffsets[key] = Math.trunc(n);
    }
  }

  const manualOverrides: Record<string, Record<string, RosterShiftCode>> = {};
  if (
    obj.manualOverrides &&
    typeof obj.manualOverrides === 'object' &&
    !Array.isArray(obj.manualOverrides)
  ) {
    for (const [staffId, dateMap] of Object.entries(obj.manualOverrides as Record<string, unknown>)) {
      if (!dateMap || typeof dateMap !== 'object' || Array.isArray(dateMap)) continue;
      const cleanMap: Record<string, RosterShiftCode> = {};
      for (const [dateIso, code] of Object.entries(dateMap as Record<string, unknown>)) {
        if (code === 'K' || code === 'L') cleanMap[dateIso] = code;
      }
      if (Object.keys(cleanMap).length > 0) manualOverrides[staffId] = cleanMap;
    }
  }

  return {
    version: 1,
    cycleWorkDays: Number.isFinite(cycleWorkDays) && cycleWorkDays >= 1 ? Math.trunc(cycleWorkDays) : 6,
    cycleOffDays: Number.isFinite(cycleOffDays) && cycleOffDays >= 0 ? Math.trunc(cycleOffDays) : 1,
    baseDate,
    staffOffsets,
    manualOverrides,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : null,
  };
}

export async function fetchRosterSettings(): Promise<{
  roster: RosterSettings;
  error: string | null;
}> {
  const defaults = createDefaultRosterSettings();
  if (!isSupabaseConfigured) {
    return { roster: defaults, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { roster: defaults, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .select('key, value')
    .eq('key', 'roster')
    .maybeSingle();

  if (error) return { roster: defaults, error: error.message };
  if (!data) return { roster: defaults, error: null };

  return {
    roster: parseRosterValue((data as { value?: unknown }).value),
    error: null,
  };
}

export async function saveRosterSettings(
  roster: RosterSettings,
  updatedBy: string,
): Promise<{ ok: boolean; saved: RosterSettings | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, saved: null, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, saved: null, error: 'Klien Supabase belum siap.' };

  const payload: RosterSettings = {
    ...roster,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .upsert({ key: 'roster', value: payload }, { onConflict: 'key' });

  if (error) return { ok: false, saved: null, error: error.message };
  return { ok: true, saved: payload, error: null };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fMs = Date.UTC(fy, fm - 1, fd);
  const tMs = Date.UTC(ty, tm - 1, td);
  return Math.round((tMs - fMs) / 86_400_000);
}

export function computeShiftForDate(
  staffId: string,
  dateIso: string,
  roster: RosterSettings,
): RosterShiftCode {
  const override = roster.manualOverrides[staffId]?.[dateIso];
  if (override === 'K' || override === 'L') return override;

  const workDays = Math.max(1, roster.cycleWorkDays || 6);
  const offDays = Math.max(0, roster.cycleOffDays ?? 1);
  const cycleLen = workDays + offDays;
  if (offDays === 0 || cycleLen <= 0) return 'K';

  const offset = roster.staffOffsets[staffId] ?? 0;
  const delta = diffDaysIso(roster.baseDate, dateIso);
  const pos = (((delta + offset) % cycleLen) + cycleLen) % cycleLen;
  return pos < workDays ? 'K' : 'L';
}

export function generateStaggeredOffsets(
  staffIds: string[],
  cycleWorkDays: number,
  cycleOffDays: number,
): Record<string, number> {
  const cycleLen = Math.max(1, cycleWorkDays + cycleOffDays);
  const offsets: Record<string, number> = {};
  staffIds.forEach((id, idx) => {
    offsets[id] = idx % cycleLen;
  });
  return offsets;
}

export function getMonthDatesIso(year: number, month1To12: number): string[] {
  const daysInMonth = new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  const out: string[] = [];
  const mm = String(month1To12).padStart(2, '0');
  for (let d = 1; d <= daysInMonth; d += 1) {
    out.push(`${year}-${mm}-${String(d).padStart(2, '0')}`);
  }
  return out;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatMonthLabelID(year: number, month1To12: number): string {
  return `${MONTH_NAMES_ID[month1To12 - 1] ?? ''} ${year}`;
}

export function getWeekdayShortID(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][day] ?? '';
}

export function isWeekendIso(dateIso: string): boolean {
  const [y, m, d] = dateIso.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

// ---------- Leaves ----------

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

export async function fetchLeavesInRange(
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
    leaves: ((data ?? []) as Array<Record<string, unknown>>).map(mapLeaveRow),
    error: null,
  };
}

export async function createLeaveRequest(params: {
  staffId: string;
  dateFrom: string;
  dateTo: string;
  kind: string;
  note: string;
}): Promise<{ ok: boolean; leave: LeaveRecord | null; error: string | null }> {
  if (!params.dateFrom || !params.dateTo) {
    return { ok: false, leave: null, error: 'Tanggal mulai dan selesai wajib diisi.' };
  }
  if (params.dateFrom > params.dateTo) {
    return { ok: false, leave: null, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, leave: null, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, leave: null, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .insert({
      staff_id: params.staffId,
      date_from: params.dateFrom,
      date_to: params.dateTo,
      kind: params.kind.trim() || 'Cuti',
      note: params.note.trim(),
      status: 'requested',
    })
    .select('id, staff_id, date_from, date_to, kind, note, status, decided_by')
    .single();

  if (error) return { ok: false, leave: null, error: error.message };
  return { ok: true, leave: mapLeaveRow(data as Record<string, unknown>), error: null };
}

export async function decideLeaveRequest(params: {
  leaveId: string;
  decision: 'approved' | 'rejected';
  decidedBy: string;
}): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .update({
      status: params.decision,
      decided_by: params.decidedBy,
    })
    .eq('id', params.leaveId);

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

export async function cancelOwnLeaveRequest(
  leaveId: string,
  staffId: string,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .delete()
    .eq('id', leaveId)
    .eq('staff_id', staffId)
    .eq('status', 'requested');

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

// ---------- Basecamps ----------

export async function fetchBasecamps(
  user: UserProfile | null,
): Promise<{ basecamps: BasecampRecord[]; contractors: ContractorRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { basecamps: [], contractors: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { basecamps: [], contractors: [], error: 'Klien Supabase belum siap.' };

  const [bcRes, ctRes] = await Promise.all([
    supabase.from(SCHEMA_MAPPING.basecampsTable).select('*').order('name', { ascending: true }),
    supabase.from(SCHEMA_MAPPING.contractorsTable).select('id, name').order('name', { ascending: true }),
  ]);

  const contractors: ContractorRecord[] = ((ctRes.data ?? []) as Array<{ id?: unknown; name?: unknown }>)
    .map((c) => ({ id: String(c.id ?? ''), name: String(c.name ?? '').trim() }))
    .filter((c) => c.id && c.name);
  const ctMap = new Map(contractors.map((c) => [c.id, c.name]));

  if (bcRes.error) {
    return {
      basecamps: [],
      contractors: ctRes.error ? [] : contractors,
      error: bcRes.error.message,
    };
  }

  if (ctRes.error) {
    return { basecamps: [], contractors: [], error: ctRes.error.message };
  }

  const basecamps: BasecampRecord[] = ((bcRes.data ?? []) as Array<Record<string, unknown>>)
    .map((row) => {
      const contractorId =
        typeof row.contractor_id === 'string' && row.contractor_id.trim()
          ? row.contractor_id.trim()
          : null;
      return {
        id: String(row.id ?? ''),
        name: String(row.name ?? '').trim(),
        contractorId,
        contractorName: contractorId ? (ctMap.get(contractorId) ?? null) : null,
        area: typeof row.area === 'string' ? row.area.trim() : '',
        address: typeof row.address === 'string' ? row.address.trim() : '',
        lat: numOrNull(row.lat),
        lng: numOrNull(row.lng),
        phone: typeof row.phone === 'string' ? row.phone.trim() : '',
        notes: typeof row.notes === 'string' ? row.notes.trim() : '',
        active: row.active !== false,
        createdAt: row.created_at ? String(row.created_at) : null,
      };
    })
    .filter((bc) => {
      if (!bc.id) return false;
      if (user?.role === 'leader') {
        return isLeaderAllowedContractor(user, bc.contractorId, bc.contractorName);
      }
      return true;
    });

  return { basecamps, contractors, error: null };
}

export async function saveBasecamp(params: {
  id?: string | null;
  name: string;
  contractorId: string | null;
  area: string;
  address: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  notes: string;
  active: boolean;
}): Promise<{ ok: boolean; error: string | null }> {
  const cleanName = params.name.trim();
  if (!cleanName) return { ok: false, error: 'Nama basecamp wajib diisi.' };
  if (params.lat !== null && (params.lat < -90 || params.lat > 90)) {
    return { ok: false, error: 'Latitude harus berada di antara -90 hingga 90.' };
  }
  if (params.lng !== null && (params.lng < -180 || params.lng > 180)) {
    return { ok: false, error: 'Longitude harus berada di antara -180 hingga 180.' };
  }
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const payload = {
    name: cleanName,
    contractor_id: params.contractorId || null,
    area: params.area.trim() || null,
    address: params.address.trim() || null,
    lat: params.lat,
    lng: params.lng,
    phone: params.phone.trim() || null,
    notes: params.notes.trim() || null,
    active: params.active,
  };

  const { error } = params.id
    ? await supabase.from(SCHEMA_MAPPING.basecampsTable).update(payload).eq('id', params.id)
    : await supabase.from(SCHEMA_MAPPING.basecampsTable).insert(payload);

  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

export async function deleteBasecamp(id: string): Promise<{ ok: boolean; error: string | null }> {
  if (!id) return { ok: false, error: 'ID basecamp tidak valid.' };
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.from(SCHEMA_MAPPING.basecampsTable).delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null };
}

// ---------- Map Evidence Points ----------

export async function fetchEvidencePointsForMap(params: {
  dateFrom: string;
  dateTo: string;
  limit?: number;
}): Promise<{ points: MapEvidencePoint[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { points: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { points: [], error: 'Klien Supabase belum siap.' };

  const maxRows = params.limit ?? 350;
  let query = supabase
    .from(SCHEMA_MAPPING.evidenceTable)
    .select('id, wo_id, kind, slot, storage_path, lat, lng, accuracy_m, meta, created_at')
    .not('lat', 'is', null)
    .not('lng', 'is', null)
    .order('created_at', { ascending: false })
    .limit(maxRows);

  if (params.dateFrom) {
    query = query.gte('created_at', `${params.dateFrom}T00:00:00+07:00`);
  }
  if (params.dateTo) {
    query = query.lte('created_at', `${params.dateTo}T23:59:59+07:00`);
  }

  const { data, error } = await query;
  if (error) return { points: [], error: error.message };

  const rawRows = (data ?? []) as Array<Record<string, unknown>>;
  const woIds = Array.from(
    new Set(rawRows.map((r) => String(r.wo_id ?? '').trim()).filter(Boolean)),
  );

  const woMap = new Map<
    string,
    {
      woNumber: string;
      customerName: string;
      contractor: string;
      area: string;
      installerName: string;
      installerId: string | null;
    }
  >();

  let relationError: string | null = null;
  if (woIds.length > 0) {
    const cols = SCHEMA_MAPPING.woColumns;
    const selectCols = `${cols.id}, ${cols.ticketCode}, ${cols.customerName}, ${cols.contractorId}, ${cols.area}, ${cols.installerId}`;
    const woRes = await fetchWorkOrderRawRowsByIdsChunked(woIds, selectCols);

    if (woRes.error) {
      return { points: [], error: `Gagal memuat relasi WO pada peta: ${woRes.error}` };
    }

    const woRows = woRes.rows;
    const contractorIds = woRows
      .map((r) => (r[cols.contractorId] ? String(r[cols.contractorId]).trim() : ''))
      .filter(Boolean);
    const installerIds = woRows
      .map((r) => (r[cols.installerId] ? String(r[cols.installerId]).trim() : ''))
      .filter(Boolean);

    const [ctMapRes, pfMapRes] = await Promise.all([
      fetchContractorNameMapByIds(contractorIds),
      fetchProfileDisplayNameMapByIds(installerIds),
    ]);
    relationError = ctMapRes.error || pfMapRes.error || null;

    for (const row of woRows) {
      const id = String(row[cols.id] ?? '');
      if (!id) continue;
      const contractorId = row[cols.contractorId] ? String(row[cols.contractorId]).trim() : '';
      const installerId = row[cols.installerId] ? String(row[cols.installerId]).trim() : '';
      woMap.set(id, {
        woNumber: String(row[cols.ticketCode] ?? id),
        customerName: String(row[cols.customerName] ?? ''),
        contractor: contractorId ? (ctMapRes.map.get(contractorId) ?? '') : '',
        area: String(row[cols.area] ?? ''),
        installerName: installerId ? (pfMapRes.map.get(installerId) ?? '') : '',
        installerId: installerId || null,
      });
    }
  }

  const points: MapEvidencePoint[] = [];
  for (const raw of rawRows) {
    const lat = numOrNull(raw.lat);
    const lng = numOrNull(raw.lng);
    if (lat === null || lng === null) continue;
    const woId = String(raw.wo_id ?? '');
    const woInfo = woMap.get(woId);
    const meta =
      raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta)
        ? (raw.meta as Record<string, unknown>)
        : {};
    points.push({
      id: String(raw.id ?? ''),
      woId,
      woNumber: woInfo?.woNumber || String(meta.wo_number ?? woId),
      customerName: woInfo?.customerName || '',
      contractor: woInfo?.contractor || '',
      area: woInfo?.area || '',
      installerName: woInfo?.installerName || String(meta.installer_name ?? ''),
      installerId: woInfo?.installerId ?? null,
      kind: raw.kind === 'checkin' ? 'checkin' : 'evidence',
      slot: String(raw.slot ?? ''),
      storagePath: String(raw.storage_path ?? ''),
      lat,
      lng,
      accuracyM: numOrNull(raw.accuracy_m),
      createdAt: raw.created_at ? String(raw.created_at) : null,
    });
  }

  return { points, error: relationError };
}
