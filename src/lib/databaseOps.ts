import * as XLSX from 'xlsx';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { getFilenameStampWIB } from './date';
import { mapWorkOrderRow } from './workOrders';
import { findRelationIdsForSearch, hydrateWorkOrderRows } from './woRelations';
import { isMissingTableErr, recordClientAuditLog } from './settingsOps';
import type {
  ContractorWithoutLeaderIssue,
  DataQualityReport,
  DuplicateCustomerIssue,
  InvalidPhoneIssue,
  ManagedWorkOrderRow,
} from '../types/app';

export async function fetchManagedWorkOrders(params: {
  mode: 'active' | 'deleted';
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  rows: ManagedWorkOrderRow[];
  total: number;
  deletedColumnSupported: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { rows: [], total: 0, deletedColumnSupported: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], total: 0, deletedColumnSupported: false, error: 'Klien Supabase belum siap.' };
  }

  const pageSize = Math.max(1, params.pageSize ?? 25);
  const page = Math.max(1, params.page ?? 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const cols = SCHEMA_MAPPING.woColumns;

  let query = supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*', { count: 'exact' })
    .order(cols.updatedAt, { ascending: false, nullsFirst: false })
    .order(cols.id, { ascending: true })
    .range(from, to);

  if (params.mode === 'deleted') {
    query = query.not('deleted_at', 'is', null);
  } else {
    query = query.is('deleted_at', null);
  }

  const term = params.search?.trim().replace(/[,%()*\\]/g, ' ');
  let searchOrClause = '';
  if (term) {
    const relMatches = await findRelationIdsForSearch(term);
    if (relMatches.error) {
      return {
        rows: [],
        total: 0,
        deletedColumnSupported: true,
        error: relMatches.error,
      };
    }
    const clauses = [
      `${cols.ticketCode}.ilike.%${term}%`,
      `${cols.customerName}.ilike.%${term}%`,
      `${cols.phone1}.ilike.%${term}%`,
    ];
    if (relMatches.contractorIds.length > 0) {
      clauses.push(`${cols.contractorId}.in.(${relMatches.contractorIds.join(',')})`);
    }
    if (relMatches.installerIds.length > 0) {
      clauses.push(`${cols.installerId}.in.(${relMatches.installerIds.join(',')})`);
    }
    searchOrClause = clauses.join(',');
    query = query.or(searchOrClause);
  }

  const { data, count, error } = await query;

  if (error) {
    if (/deleted_at/i.test(error.message)) {
      if (params.mode === 'deleted') {
        return {
          rows: [],
          total: 0,
          deletedColumnSupported: false,
          error: 'Kolom deleted_at belum ditemukan pada tabel work_orders.',
        };
      }
      // Fallback baca WO tanpa filter deleted_at
      let fbQuery = supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select('*', { count: 'exact' })
        .order(cols.updatedAt, { ascending: false, nullsFirst: false })
        .order(cols.id, { ascending: true })
        .range(from, to);
      if (searchOrClause) {
        fbQuery = fbQuery.or(searchOrClause);
      }
      const fbRes = await fbQuery;
      if (fbRes.error) {
        return { rows: [], total: 0, deletedColumnSupported: false, error: fbRes.error.message };
      }
      const fbMapped = ((fbRes.data ?? []) as Record<string, unknown>[]).map((raw) =>
        mapWorkOrderRow(raw),
      );
      const fbHydrated = await hydrateWorkOrderRows(fbMapped);
      const fbRows = fbHydrated.rows.map((row) => ({
        ...row,
        deletedAt: null,
      }));
      return {
        rows: fbRows,
        total: fbRes.count ?? fbRows.length,
        deletedColumnSupported: false,
        error: fbHydrated.error,
      };
    }
    return { rows: [], total: 0, deletedColumnSupported: true, error: error.message };
  }

  const rawRows = (data ?? []) as Record<string, unknown>[];
  const hydrated = await hydrateWorkOrderRows(rawRows.map((raw) => mapWorkOrderRow(raw)));
  const rows: ManagedWorkOrderRow[] = hydrated.rows.map((mapped, idx) => {
    const raw = rawRows[idx];
    return {
      ...mapped,
      deletedAt:
        raw && typeof raw.deleted_at === 'string' && raw.deleted_at.trim() ? raw.deleted_at : null,
    };
  });

  return {
    rows,
    total: count ?? rows.length,
    deletedColumnSupported: true,
    error: hydrated.error,
  };
}

export async function setWoDeletedRpc(
  woId: string,
  deleted: boolean,
  _woNumber?: string,
  _actorUserId?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.rpc('set_wo_deleted', {
    p_ids: [woId],
    p_deleted: deleted,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export async function permanentDeleteWoApi(params: {
  accessToken: string | null;
  woId: string;
  confirmWoNumber: string;
}): Promise<{ ok: boolean; error: string | null }> {
  if (!params.accessToken) {
    return { ok: false, error: 'Sesi autentikasi tidak ditemukan.' };
  }
  try {
    const res = await fetch('/api/wo-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        action: 'permanent_delete_wo',
        woId: params.woId,
        confirmWoNumber: params.confirmWoNumber.trim(),
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !payload.ok) {
      return { ok: false, error: payload.error || 'Gagal menghapus permanen WO.' };
    }
    return { ok: true, error: null };
  } catch {
    return { ok: false, error: 'Tidak dapat menghubungi endpoint /api/wo-admin.' };
  }
}

// ---------- Cek Kualitas Data ----------

function validateIndonesianPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Nomor kosong';
  const digits = trimmed.replace(/[\s\-().+]/g, '');
  if (!/^\d+$/.test(digits)) return 'Mengandung karakter selain angka';
  if (digits.startsWith('62')) {
    if (digits.length < 10 || digits.length > 15) return `Panjang tidak wajar (${digits.length} digit)`;
    return null;
  }
  if (digits.startsWith('0')) {
    if (digits.length < 9 || digits.length > 14) return `Panjang tidak wajar (${digits.length} digit)`;
    return null;
  }
  if (digits.startsWith('8')) {
    if (digits.length < 8 || digits.length > 13) return `Panjang tidak wajar (${digits.length} digit)`;
    return null;
  }
  return 'Harus diawali 0, 62, atau 8';
}

function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  return digits;
}

async function fetchAllWorkOrdersForQualityScan(): Promise<{
  rows: Array<Record<string, unknown>>;
  error: string | null;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], error: 'Klien Supabase belum siap.' };

  const pageSize = 1000;
  let includeDeletedCol = true;
  let offset = 0;
  const collected: Array<Record<string, unknown>> = [];

  while (true) {
    const selectCols = includeDeletedCol
      ? 'id, wo_number, customer_id, customer_name, phone1, phone2, phone3, contractor_id, deleted_at'
      : 'id, wo_number, customer_id, customer_name, phone1, phone2, phone3, contractor_id';

    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select(selectCols)
      .order(SCHEMA_MAPPING.woColumns.id, { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      if (includeDeletedCol && /deleted_at/i.test(error.message)) {
        includeDeletedCol = false;
        offset = 0;
        collected.length = 0;
        continue;
      }
      return { rows: [], error: `Gagal memindai work_orders (baris ${offset + 1}+): ${error.message}` };
    }

    const batch = (data ?? []) as unknown as Array<Record<string, unknown>>;
    collected.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return { rows: collected, error: null };
}

export async function runDataQualityScan(): Promise<{
  report: DataQualityReport | null;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { report: null, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { report: null, error: 'Klien Supabase belum siap.' };

  const [woRes, contractorsRes, scopesRes, profilesRes] = await Promise.all([
    fetchAllWorkOrdersForQualityScan(),
    supabase.from(SCHEMA_MAPPING.contractorsTable).select('id, name'),
    supabase.from(SCHEMA_MAPPING.leaderScopesTable).select('leader_id, contractor_id, area'),
    supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(`id, ${SCHEMA_MAPPING.profileRoleColumn}, ${SCHEMA_MAPPING.profileActiveColumn}, ${SCHEMA_MAPPING.profileContractorIdColumn}`),
  ]);

  if (woRes.error) {
    return { report: null, error: woRes.error };
  }
  if (contractorsRes.error) {
    return { report: null, error: `Gagal memuat kontraktor: ${contractorsRes.error.message}` };
  }
  if (scopesRes.error) {
    return { report: null, error: `Gagal memuat cakupan leader: ${scopesRes.error.message}` };
  }
  if (profilesRes.error) {
    return { report: null, error: `Gagal memuat profil staff: ${profilesRes.error.message}` };
  }

  // Abaikan WO yang sudah soft-delete bila kolom deleted_at ada
  const activeWoRows = woRes.rows.filter((r) => !r.deleted_at);

  const byCustomerId = new Map<
    string,
    { customerId: string; customerName: string; phone: string; woIds: string[]; woNumbers: string[] }
  >();
  const byNamePhone = new Map<
    string,
    { customerId: string; customerName: string; phone: string; woIds: string[]; woNumbers: string[] }
  >();
  const invalidPhones: InvalidPhoneIssue[] = [];

  for (const row of activeWoRows) {
    const woId = String(row.id ?? '');
    const woNumber = String(row.wo_number ?? woId);
    const customerId = String(row.customer_id ?? '').trim();
    const customerName = String(row.customer_name ?? '').trim();
    const phone1 = String(row.phone1 ?? '').trim();
    const phone2 = String(row.phone2 ?? '').trim();
    const phone3 = String(row.phone3 ?? '').trim();

    if (customerId) {
      const k = customerId.toLowerCase();
      const group = byCustomerId.get(k) ?? {
        customerId,
        customerName,
        phone: phone1,
        woIds: [],
        woNumbers: [],
      };
      group.woIds.push(woId);
      group.woNumbers.push(woNumber);
      if (!group.customerName && customerName) group.customerName = customerName;
      if (!group.phone && phone1) group.phone = phone1;
      byCustomerId.set(k, group);
    }

    if (customerName && phone1) {
      const normPhone = normalizePhoneDigits(phone1);
      if (normPhone.length >= 8) {
        const k = `${customerName.toLowerCase().replace(/\s+/g, ' ')}::${normPhone}`;
        const group = byNamePhone.get(k) ?? {
          customerId,
          customerName,
          phone: phone1,
          woIds: [],
          woNumbers: [],
        };
        group.woIds.push(woId);
        group.woNumbers.push(woNumber);
        byNamePhone.set(k, group);
      }
    }

    const p1Err = validateIndonesianPhone(phone1);
    if (p1Err) {
      invalidPhones.push({
        woId,
        woNumber,
        customerName,
        field: 'phone1',
        value: phone1 || '(kosong)',
        reason: p1Err,
      });
    }
    if (phone2) {
      const p2Err = validateIndonesianPhone(phone2);
      if (p2Err) {
        invalidPhones.push({ woId, woNumber, customerName, field: 'phone2', value: phone2, reason: p2Err });
      }
    }
    if (phone3) {
      const p3Err = validateIndonesianPhone(phone3);
      if (p3Err) {
        invalidPhones.push({ woId, woNumber, customerName, field: 'phone3', value: phone3, reason: p3Err });
      }
    }
  }

  const duplicateCustomers: DuplicateCustomerIssue[] = [];
  const seenCustPair = new Set<string>();

  for (const [k, group] of byCustomerId.entries()) {
    if (group.woIds.length > 1) {
      seenCustPair.add(group.woIds.slice().sort().join(','));
      duplicateCustomers.push({
        key: `cid-${k}`,
        reason: 'customer_id',
        customerId: group.customerId,
        customerName: group.customerName || '-',
        phone: group.phone || '-',
        count: group.woIds.length,
        woIds: group.woIds,
        woNumbers: group.woNumbers,
      });
    }
  }

  for (const [k, group] of byNamePhone.entries()) {
    if (group.woIds.length > 1) {
      const sig = group.woIds.slice().sort().join(',');
      if (seenCustPair.has(sig)) continue;
      duplicateCustomers.push({
        key: `np-${k}`,
        reason: 'nama_telepon',
        customerId: group.customerId || '-',
        customerName: group.customerName,
        phone: group.phone,
        count: group.woIds.length,
        woIds: group.woIds,
        woNumbers: group.woNumbers,
      });
    }
  }

  duplicateCustomers.sort((a, b) => b.count - a.count);

  const contractors = (contractorsRes.data ?? []) as Array<{ id: string; name: string }>;
  const scopes = (scopesRes.data ?? []) as Array<{ leader_id: string; contractor_id: string }>;
  const profiles = (profilesRes.data ?? []) as unknown as Array<Record<string, unknown>>;

  const activeLeaderIds = new Set<string>();
  const installerCountByContractor = new Map<string, number>();

  for (const p of profiles) {
    const id = String(p.id ?? '');
    const role = String(p[SCHEMA_MAPPING.profileRoleColumn] ?? '').toLowerCase();
    const active = p[SCHEMA_MAPPING.profileActiveColumn] === true;
    const contractorId = String(p[SCHEMA_MAPPING.profileContractorIdColumn] ?? '').trim();
    if (role === 'leader' && active && id) {
      activeLeaderIds.add(id);
    }
    if (role === 'installer' && active && contractorId) {
      installerCountByContractor.set(
        contractorId,
        (installerCountByContractor.get(contractorId) ?? 0) + 1,
      );
    }
  }

  const contractorsWithLeader = new Set<string>();
  for (const s of scopes) {
    if (s.contractor_id && activeLeaderIds.has(s.leader_id)) {
      contractorsWithLeader.add(s.contractor_id);
    }
  }

  const woCountByContractorId = new Map<string, number>();
  for (const row of activeWoRows) {
    const cid = String(row.contractor_id ?? '').trim().toLowerCase();
    if (cid) {
      woCountByContractorId.set(cid, (woCountByContractorId.get(cid) ?? 0) + 1);
    }
  }

  const contractorsWithoutLeader: ContractorWithoutLeaderIssue[] = contractors
    .filter((c) => !contractorsWithLeader.has(c.id))
    .map((c) => ({
      contractorId: c.id,
      contractorName: c.name || c.id,
      activeInstallers: installerCountByContractor.get(c.id) ?? 0,
      totalWo: woCountByContractorId.get(c.id.toLowerCase()) ?? 0,
    }))
    .sort((a, b) => b.totalWo - a.totalWo || b.activeInstallers - a.activeInstallers);

  return {
    report: {
      scannedAt: new Date().toISOString(),
      totalWoScanned: activeWoRows.length,
      totalContractorsScanned: contractors.length,
      duplicateCustomers,
      invalidPhones,
      contractorsWithoutLeader,
    },
    error: null,
  };
}

export function exportDataQualityToExcel(report: DataQualityReport): void {
  const wb = XLSX.utils.book_new();

  const dupRows = report.duplicateCustomers.map((d) => ({
    Kriteria: d.reason === 'customer_id' ? 'ID Pelanggan Sama' : 'Nama & Telepon Sama',
    'ID Pelanggan': d.customerId,
    Pelanggan: d.customerName,
    Telepon: d.phone,
    'Jumlah WO': d.count,
    'Daftar Nomor WO': d.woNumbers.join(', '),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    dupRows.length > 0 ? XLSX.utils.json_to_sheet(dupRows) : XLSX.utils.aoa_to_sheet([['Tidak ada duplikat']]),
    'Duplikat Pelanggan',
  );

  const phoneRows = report.invalidPhones.map((p) => ({
    'Nomor WO': p.woNumber,
    Pelanggan: p.customerName,
    Kolom: p.field,
    Nilai: p.value,
    Keterangan: p.reason,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    phoneRows.length > 0 ? XLSX.utils.json_to_sheet(phoneRows) : XLSX.utils.aoa_to_sheet([['Semua telepon valid']]),
    'Telepon Tidak Valid',
  );

  const leaderRows = report.contractorsWithoutLeader.map((c) => ({
    'ID Kontraktor': c.contractorId,
    Kontraktor: c.contractorName,
    'Installer Aktif': c.activeInstallers,
    'Total WO': c.totalWo,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    leaderRows.length > 0
      ? XLSX.utils.json_to_sheet(leaderRows)
      : XLSX.utils.aoa_to_sheet([['Semua kontraktor memiliki leader']]),
    'Kontraktor Tanpa Leader',
  );

  XLSX.writeFile(wb, `MoraJaws_KualitasData_${getFilenameStampWIB()}.xlsx`);
}

// ---------- Backup Export (JSON lengkap + Excel multi-sheet) ----------

export interface BackupTableTarget {
  table: string;
  sheetName: string;
  label: string;
}

export const BACKUP_TABLES: BackupTableTarget[] = [
  { table: SCHEMA_MAPPING.workOrdersTable, sheetName: 'work_orders', label: 'Work Orders' },
  { table: SCHEMA_MAPPING.profilesTable, sheetName: 'profiles', label: 'Profil Staff' },
  { table: SCHEMA_MAPPING.contractorsTable, sheetName: 'contractors', label: 'Kontraktor' },
  { table: SCHEMA_MAPPING.basecampsTable, sheetName: 'basecamps', label: 'Basecamp' },
  { table: SCHEMA_MAPPING.leaderScopesTable, sheetName: 'leader_scopes', label: 'Cakupan Leader' },
  { table: SCHEMA_MAPPING.droplistsTable, sheetName: 'droplists', label: 'Droplist Alasan' },
  { table: SCHEMA_MAPPING.settingsTable, sheetName: 'settings', label: 'Pengaturan' },
  { table: SCHEMA_MAPPING.attendanceTable, sheetName: 'attendance', label: 'Absensi' },
  { table: SCHEMA_MAPPING.leavesTable, sheetName: 'leaves', label: 'Cuti / Izin' },
  { table: SCHEMA_MAPPING.evidenceTable, sheetName: 'evidence', label: 'Bukti Foto' },
  { table: SCHEMA_MAPPING.reportsTable, sheetName: 'reports', label: 'Laporan Lapangan' },
  { table: SCHEMA_MAPPING.verificationsTable, sheetName: 'verifications', label: 'Verifikasi' },
  { table: SCHEMA_MAPPING.detailTables.messages, sheetName: 'messages', label: 'Pesan LiveChat' },
  { table: SCHEMA_MAPPING.notificationsTable, sheetName: 'notifications', label: 'Notifikasi' },
  { table: SCHEMA_MAPPING.installerLocationsTable, sheetName: 'installer_locations', label: 'Lokasi Installer' },
  { table: SCHEMA_MAPPING.auditLogsTable, sheetName: 'audit_logs', label: 'Audit Logs' },
];

export interface BackupSnapshotResult {
  exportedAtWib: string;
  app: string;
  tables: Record<string, Array<Record<string, unknown>>>;
  skipped: Array<{ table: string; reason: string }>;
  rowCounts: Record<string, number>;
}

async function fetchEntireTablePaginated(
  table: string,
): Promise<{ rows: Array<Record<string, unknown>>; missing: boolean; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], missing: false, error: 'Klien Supabase belum siap.' };

  const pageSize = 1000;
  const collected: Array<Record<string, unknown>> = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .range(offset, offset + pageSize - 1);

    if (error) {
      if (isMissingTableErr(error)) {
        return { rows: [], missing: true, error: 'Tabel belum tersedia.' };
      }
      return { rows: [], missing: false, error: error.message };
    }

    const batch = (data ?? []) as Array<Record<string, unknown>>;
    collected.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return { rows: collected, missing: false, error: null };
}

export async function buildDatabaseBackupSnapshot(params: {
  tables?: string[];
  onProgress?: (table: string, done: number, total: number) => void;
  actorUserId?: string | null;
}): Promise<BackupSnapshotResult> {
  const selectedTargets = params.tables?.length
    ? BACKUP_TABLES.filter((t) => params.tables!.includes(t.table))
    : BACKUP_TABLES;

  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const skipped: Array<{ table: string; reason: string }> = [];
  const rowCounts: Record<string, number> = {};

  for (let i = 0; i < selectedTargets.length; i += 1) {
    const target = selectedTargets[i];
    params.onProgress?.(target.label, i + 1, selectedTargets.length);
    const res = await fetchEntireTablePaginated(target.table);
    if (res.missing) {
      skipped.push({ table: target.table, reason: res.error || 'Tabel belum tersedia.' });
      continue;
    }
    if (res.error) {
      throw new Error(
        `Backup dibatalkan agar file tidak terpotong: gagal mengambil tabel "${target.label}" (${target.table}) — ${res.error}`,
      );
    }
    tables[target.table] = res.rows;
    rowCounts[target.table] = res.rows.length;
  }

  const snapshot: BackupSnapshotResult = {
    exportedAtWib: getFilenameStampWIB(),
    app: 'MoraJaws',
    tables,
    skipped,
    rowCounts,
  };

  await recordClientAuditLog(params.actorUserId, 'backup_export', {
    table_count: Object.keys(tables).length,
    total_rows: Object.values(rowCounts).reduce((a, b) => a + b, 0),
    skipped_count: skipped.length,
  });

  return snapshot;
}

export function downloadBackupAsJson(snapshot: BackupSnapshotResult): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `MoraJaws_Backup_${snapshot.exportedAtWib}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function flattenCellForExcel(val: unknown): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return typeof val === 'string' && val.length > 32000 ? `${val.slice(0, 32000)}...` : val;
  }
  const str = JSON.stringify(val);
  return str.length > 32000 ? `${str.slice(0, 32000)}...` : str;
}

export function downloadBackupAsExcel(snapshot: BackupSnapshotResult): void {
  const wb = XLSX.utils.book_new();

  // Sheet ringkasan di urutan pertama
  const summaryRows = Object.entries(snapshot.rowCounts).map(([table, count]) => ({
    Tabel: table,
    'Jumlah Baris': count,
    Status: 'Berhasil',
  }));
  for (const s of snapshot.skipped) {
    summaryRows.push({
      Tabel: s.table,
      'Jumlah Baris': 0,
      Status: `Dilewati: ${s.reason}`,
    });
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan');

  for (const target of BACKUP_TABLES) {
    const rows = snapshot.tables[target.table];
    if (!rows) continue;
    const safeSheetName = target.sheetName.slice(0, 31);
    if (rows.length === 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['(Tabel kosong)']]), safeSheetName);
      continue;
    }
    const normalized = rows.map((row) => {
      const out: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(row)) {
        out[k] = flattenCellForExcel(v);
      }
      return out;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(normalized), safeSheetName);
  }

  XLSX.writeFile(wb, `MoraJaws_Backup_${snapshot.exportedAtWib}.xlsx`);
}
