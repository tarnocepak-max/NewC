import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { extractIsoDateWIB, formatDateTimeWIB, getTodayIsoWIB } from './date';
import { mapWorkOrderRow } from './workOrders';
import { hydrateWorkOrderRows } from './woRelations';
import { isWoCancelled, isWoCompleted } from './leaderOps';
import { ACTIVE_REVISION_STATUSES } from './woStatus';
import {
  claimLegacyItemsForWo,
  deleteDraft,
  deleteQueuedReport,
  deleteQueuedUpload,
  getAllQueuedReports,
  getAllQueuedUploads,
  getCachedDroplists,
  putQueuedReport,
  putQueuedUpload,
  saveCachedDroplists,
  type ClaimLegacyResult,
  type LegacyDraftResolution,
} from './installerDb';
import type {
  AttendanceRecord,
  DroplistItem,
  EvidenceKind,
  EvidenceMeta,
  EvidenceRecord,
  EvidenceSlot,
  GeoFix,
  LeaveRecord,
  QueuedReportItem,
  QueuedUploadItem,
  ReportResultType,
  SpeedtestMeta,
  SubmitReportExtra,
  SyncQueueSnapshot,
  UserProfile,
  WorkOrderRow,
} from '../types/app';

export interface EvidenceSlotDefinition {
  slot: EvidenceSlot;
  label: string;
  description: string;
  requiredForDone: boolean;
  isSpeedtest?: boolean;
  isKendala?: boolean;
}

export const EVIDENCE_SLOTS: EvidenceSlotDefinition[] = [
  {
    slot: 'fat_pole',
    label: 'FAT Pole',
    description: 'Foto tiang dan boks FAT dari depan dengan kode terlihat jelas.',
    requiredForDone: true,
  },
  {
    slot: 'fat_attenuation',
    label: 'Redaman FAT',
    description: 'Foto pengukuran OPM di port FAT.',
    requiredForDone: true,
  },
  {
    slot: 'fat_port',
    label: 'Port FAT',
    description: 'Foto sambungan patchcord/port yang digunakan pada FAT.',
    requiredForDone: false,
  },
  {
    slot: 'customer_install',
    label: 'Instalasi Pelanggan',
    description: 'Foto hasil pemasangan perangkat ONT/kabel di rumah pelanggan.',
    requiredForDone: false,
  },
  {
    slot: 'barcode_sn',
    label: 'Barcode SN',
    description: 'Foto stiker SN/MAC pada bagian belakang atau dus ONT.',
    requiredForDone: false,
  },
  {
    slot: 'opm',
    label: 'OPM Rumah',
    description: 'Foto hasil ukur redaman OPM di sisi pelanggan.',
    requiredForDone: false,
  },
  {
    slot: 'speedtest',
    label: 'Speedtest',
    description: 'Foto hasil speedtest beserta angka download, upload, dan ping.',
    requiredForDone: false,
    isSpeedtest: true,
  },
  {
    slot: 'kendala',
    label: 'Foto Kendala',
    description: 'Dokumentasi hambatan lapangan bila instalasi terkendala.',
    requiredForDone: false,
    isKendala: true,
  },
];

export const CHECKIN_SLOT: EvidenceSlot = 'customer_house';
export const CHECKIN_KIND: EvidenceKind = 'checkin';

export function makeUniqueId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function buildEvidenceStoragePath(woId: string, slot: string, ext: 'jpg' | 'png' = 'jpg'): string {
  const safeWo = woId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSlot = slot.replace(/[^a-zA-Z0-9_-]/g, '');
  const unique = makeUniqueId(safeSlot || 'file');
  return `${safeWo}/${unique}.${ext}`;
}

export function buildAttendanceSelfiePath(
  staffId: string,
  workDate: string,
  phase: 'in' | 'out' = 'in',
): string {
  const safeStaff = staffId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeDate = workDate.replace(/[^0-9-]/g, '');
  return `${safeStaff}/${makeUniqueId(`${safeDate}_${phase}`)}.jpg`;
}

// ---------- Revision & Slot Sorting ----------

export function isRevisionWorkOrder(order: WorkOrderRow): boolean {
  const statusLow = (order.status ?? '').trim().toLowerCase();
  const raw = order.raw ?? {};
  const revFlag =
    raw.is_revision === true ||
    raw.revision === true ||
    (typeof raw.revision_count === 'number' && raw.revision_count > 0);
  if (revFlag) return true;
  return (
    statusLow.includes('revis') ||
    statusLow === 'rejected' ||
    statusLow === 'need_revision' ||
    statusLow === 'returned'
  );
}

function parseSlotStartMinutes(slotTime: string): number {
  if (!slotTime) return 9999;
  const match = slotTime.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) {
    const hourOnly = slotTime.match(/(\d{1,2})/);
    if (hourOnly) return Number(hourOnly[1]) * 60;
    return 9998;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function sortInstallerWorkOrders(rows: WorkOrderRow[]): WorkOrderRow[] {
  return [...rows].sort((a, b) => {
    const revA = isRevisionWorkOrder(a) ? 0 : 1;
    const revB = isRevisionWorkOrder(b) ? 0 : 1;
    if (revA !== revB) return revA - revB;

    const minA = parseSlotStartMinutes(a.slotTime);
    const minB = parseSlotStartMinutes(b.slotTime);
    if (minA !== minB) return minA - minB;

    const slotCmp = (a.slotTime || '').localeCompare(b.slotTime || '', 'id');
    if (slotCmp !== 0) return slotCmp;

    return (a.ticketCode || '').localeCompare(b.ticketCode || '', 'id');
  });
}

// ---------- Signed URL Cache ----------

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getEvidenceSignedUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;
  if (/^https?:\/\//i.test(storagePath) || storagePath.startsWith('blob:')) return storagePath;

  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }

  if (!isSupabaseConfigured) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase.storage
    .from(SCHEMA_MAPPING.storageBuckets.evidence)
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    return null;
  }

  signedUrlCache.set(storagePath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 3500 * 1000,
  });
  return data.signedUrl;
}

const attendanceSignedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getAttendanceSignedUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;
  if (/^https?:\/\//i.test(storagePath) || storagePath.startsWith('blob:')) return storagePath;

  const cached = attendanceSignedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }

  if (!isSupabaseConfigured) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  // Prioritas: bucket `attendance` untuk path `<user_id>/...`; bila path lama diawali `attendance/`, coba bucket `evidence`
  const isLegacyPath = storagePath.startsWith('attendance/');
  const primaryBucket = isLegacyPath
    ? SCHEMA_MAPPING.storageBuckets.evidence
    : SCHEMA_MAPPING.storageBuckets.attendance;
  const fallbackBucket = isLegacyPath
    ? SCHEMA_MAPPING.storageBuckets.attendance
    : SCHEMA_MAPPING.storageBuckets.evidence;

  const first = await supabase.storage.from(primaryBucket).createSignedUrl(storagePath, 3600);
  if (!first.error && first.data?.signedUrl) {
    attendanceSignedUrlCache.set(storagePath, {
      url: first.data.signedUrl,
      expiresAt: Date.now() + 3500 * 1000,
    });
    return first.data.signedUrl;
  }

  const second = await supabase.storage.from(fallbackBucket).createSignedUrl(storagePath, 3600);
  if (!second.error && second.data?.signedUrl) {
    attendanceSignedUrlCache.set(storagePath, {
      url: second.data.signedUrl,
      expiresAt: Date.now() + 3500 * 1000,
    });
    return second.data.signedUrl;
  }

  return null;
}

// ---------- Fetch Installer Work Orders (Today + Revisions) ----------

export async function fetchInstallerTasksForToday(
  user: UserProfile,
): Promise<{ rows: WorkOrderRow[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { rows: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [], error: 'Klien Supabase belum siap.' };

  const cols = SCHEMA_MAPPING.woColumns;
  const todayIso = getTodayIsoWIB();

  const fetchAllMatching = async (
    mode: 'today' | 'revision',
    usePlainDate: boolean,
  ): Promise<{ rows: Record<string, unknown>[]; error: { message: string } | null }> => {
    const pageSize = 500;
    const collected: Record<string, unknown>[] = [];
    let offset = 0;

    while (true) {
      let query = supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select('*')
        .order(cols.slotTime, { ascending: true, nullsFirst: false })
        .order(cols.id, { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (user.id) {
        query = query.eq(cols.installerId, user.id);
      } else {
        return { rows: [], error: { message: 'ID pengguna installer tidak ditemukan.' } };
      }

      if (mode === 'today') {
        if (usePlainDate) {
          query = query.eq(cols.scheduledAt, todayIso);
        } else {
          query = query
            .gte(cols.scheduledAt, `${todayIso}T00:00:00+07:00`)
            .lte(cols.scheduledAt, `${todayIso}T23:59:59.999+07:00`);
        }
      } else {
        query = query.in(cols.status, ACTIVE_REVISION_STATUSES);
      }

      const { data, error } = await query;
      if (error) {
        return { rows: [], error };
      }

      const batch = (data ?? []) as Record<string, unknown>[];
      collected.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    return { rows: collected, error: null };
  };

  const runBranch = async (mode: 'today' | 'revision') => {
    let res = await fetchAllMatching(mode, false);

    if (
      res.error &&
      mode === 'today' &&
      /invalid input syntax for type date/i.test(res.error.message)
    ) {
      res = await fetchAllMatching(mode, true);
    }

    return res;
  };

  const [todayRes, revisionRes] = await Promise.all([
    runBranch('today'),
    runBranch('revision'),
  ]);

  if (todayRes.error && revisionRes.error) {
    return { rows: [], error: `Gagal memuat tugas: ${todayRes.error.message}` };
  }

  const byId = new Map<string, WorkOrderRow>();
  for (const raw of [...todayRes.rows, ...revisionRes.rows]) {
    const mapped = mapWorkOrderRow(raw);
    if (!mapped.id) continue;
    byId.set(mapped.id, mapped);
  }

  const filtered = Array.from(byId.values()).filter((wo) => {
    if (isRevisionWorkOrder(wo) && !isWoCancelled(wo.status) && !isWoCompleted(wo.status)) {
      return true;
    }
    return extractIsoDateWIB(wo.scheduledAt) === todayIso;
  });

  const hydrated = await hydrateWorkOrderRows(filtered);

  const partialErr = todayRes.error
    ? `Sebagian tugas hari ini gagal dimuat: ${todayRes.error.message}`
    : revisionRes.error
      ? `Sebagian tugas revisi gagal dimuat: ${revisionRes.error.message}`
      : hydrated.error;

  return { rows: sortInstallerWorkOrders(hydrated.rows), error: partialErr };
}

// ---------- Attendance (attendance table) ----------

export function mapAttendanceRow(raw: Record<string, unknown>): AttendanceRecord {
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
    accuracyM: numOrNull(raw.accuracy_m),
    inAddress: raw.in_address ? String(raw.in_address) : null,
    outLat: numOrNull(raw.out_lat),
    outLng: numOrNull(raw.out_lng),
    outSelfiePath: raw.out_selfie_path ? String(raw.out_selfie_path) : null,
    outAccuracyM: numOrNull(raw.out_accuracy_m),
    outAddress: raw.out_address ? String(raw.out_address) : null,
  };
}

export async function fetchMyTodayAttendance(
  staffId: string,
): Promise<{ record: AttendanceRecord | null; error: string | null }> {
  if (!isSupabaseConfigured || !staffId) {
    return { record: null, error: isSupabaseConfigured ? null : 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { record: null, error: 'Klien Supabase belum siap.' };

  const todayIso = getTodayIsoWIB();
  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.attendanceTable)
    .select('*')
    .eq('staff_id', staffId)
    .eq('work_date', todayIso)
    .maybeSingle();

  if (error) {
    return { record: null, error: error.message };
  }

  if (!data) return { record: null, error: null };
  return {
    record: mapAttendanceRow(data as Record<string, unknown>),
    error: null,
  };
}

export async function fetchMyTodayApprovedLeave(
  staffId: string,
  dateIso: string = getTodayIsoWIB(),
): Promise<{ leave: LeaveRecord | null; error: string | null }> {
  if (!isSupabaseConfigured || !staffId) {
    return { leave: null, error: isSupabaseConfigured ? null : 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { leave: null, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.leavesTable)
    .select('id, staff_id, date_from, date_to, kind, note, status, decided_by')
    .eq('staff_id', staffId)
    .lte('date_from', dateIso)
    .gte('date_to', dateIso)
    .order('date_from', { ascending: false });

  if (error) {
    return { leave: null, error: error.message };
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const approvedRow = rows.find(
    (raw) => String(raw.status ?? '').trim().toLowerCase() === 'approved',
  );
  if (!approvedRow) {
    return { leave: null, error: null };
  }

  return {
    leave: {
      id: String(approvedRow.id ?? ''),
      staffId: String(approvedRow.staff_id ?? ''),
      dateFrom: extractIsoDateWIB(approvedRow.date_from ? String(approvedRow.date_from) : ''),
      dateTo: extractIsoDateWIB(approvedRow.date_to ? String(approvedRow.date_to) : ''),
      kind: approvedRow.kind ? String(approvedRow.kind) : 'Cuti',
      note: approvedRow.note ? String(approvedRow.note) : '',
      status: approvedRow.status ? String(approvedRow.status) : 'approved',
      decidedBy: approvedRow.decided_by ? String(approvedRow.decided_by) : null,
    },
    error: null,
  };
}

function isValidNonZeroFix(fix: GeoFix | null | undefined): fix is GeoFix {
  if (!fix) return false;
  if (typeof fix.lat !== 'number' || typeof fix.lng !== 'number') return false;
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
  if (fix.lat < -90 || fix.lat > 90 || fix.lng < -180 || fix.lng > 180) return false;
  if (Math.abs(fix.lat) < 1e-6 && Math.abs(fix.lng) < 1e-6) return false;
  return true;
}

export function isMissingAttendanceColumnError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /column .* does not exist|schema cache/i.test(message);
}

export async function clockInAttendance(params: {
  staffId: string;
  fix: GeoFix;
  selfieBlob: Blob;
  address?: string | null;
}): Promise<{
  ok: boolean;
  record: AttendanceRecord | null;
  error: string | null;
  alreadySaved?: boolean;
}> {
  if (!isSupabaseConfigured) {
    return { ok: false, record: null, error: 'Supabase belum dikonfigurasi.' };
  }
  if (!isValidNonZeroFix(params.fix)) {
    return { ok: false, record: null, error: 'Koordinat GPS tidak valid (0,0 atau di luar batas).' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, record: null, error: 'Klien Supabase belum siap.' };

  // Cek dulu apakah absen masuk hari ini sudah tersimpan (mencegah duplikasi saat Kirim Ulang)
  const existingCheck = await fetchMyTodayAttendance(params.staffId);
  if (existingCheck.error) {
    return {
      ok: false,
      record: null,
      error: `Gagal memeriksa status absen masuk: ${existingCheck.error}`,
    };
  }
  if (existingCheck.record?.inAt) {
    return { ok: true, record: existingCheck.record, error: null, alreadySaved: true };
  }

  const todayIso = getTodayIsoWIB();
  const selfiePath = buildAttendanceSelfiePath(params.staffId, todayIso, 'in');

  const uploadRes = await supabase.storage
    .from(SCHEMA_MAPPING.storageBuckets.attendance)
    .upload(selfiePath, params.selfieBlob, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (uploadRes.error) {
    return {
      ok: false,
      record: null,
      error: `Gagal unggah selfie absen ke bucket attendance (${selfiePath}): ${uploadRes.error.message}`,
    };
  }

  const nowIso = new Date().toISOString();
  const basePayload: Record<string, unknown> = {
    staff_id: params.staffId,
    work_date: todayIso,
    in_at: nowIso,
    lat: params.fix.lat,
    lng: params.fix.lng,
    selfie_path: selfiePath,
  };
  const cleanInAddress = params.address?.trim() || null;
  const insertPayload = cleanInAddress
    ? { ...basePayload, in_address: cleanInAddress }
    : basePayload;

  let { data, error } = await supabase
    .from(SCHEMA_MAPPING.attendanceTable)
    .insert(insertPayload)
    .select('*')
    .single();

  // Fallback jika kolom in_address belum tersedia di database (sebelum SQL dijalankan)
  if (error && cleanInAddress && isMissingAttendanceColumnError(error.message)) {
    const retry = await supabase
      .from(SCHEMA_MAPPING.attendanceTable)
      .insert(basePayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    // Jika bentrok primary key (staff_id, work_date), cek ulang baris yang sudah tersimpan di server
    if (error.code === '23505' || /duplicate key|attendance_pkey/i.test(error.message)) {
      const recheck = await fetchMyTodayAttendance(params.staffId);
      if (recheck.record?.inAt) {
        void supabase.storage
          .from(SCHEMA_MAPPING.storageBuckets.attendance)
          .remove([selfiePath])
          .catch(() => undefined);
        return { ok: true, record: recheck.record, error: null, alreadySaved: true };
      }
    }
    // Bersihkan selfie yang terlanjur terunggah agar tidak menjadi file yatim saat Kirim Ulang
    void supabase.storage
      .from(SCHEMA_MAPPING.storageBuckets.attendance)
      .remove([selfiePath])
      .catch(() => undefined);
    return { ok: false, record: null, error: `Gagal mencatat absen masuk: ${error.message}` };
  }

  return {
    ok: true,
    record: mapAttendanceRow(data as Record<string, unknown>),
    error: null,
    alreadySaved: false,
  };
}

export async function clockOutAttendance(
  staffId: string,
  params?: { fix?: GeoFix | null; selfieBlob?: Blob | null; address?: string | null },
): Promise<{
  ok: boolean;
  outAt: string | null;
  outLat: number | null;
  outLng: number | null;
  outSelfiePath: string | null;
  outAddress?: string | null;
  error: string | null;
  alreadySaved?: boolean;
}> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      error: 'Supabase belum dikonfigurasi.',
    };
  }
  if (params?.fix && !isValidNonZeroFix(params.fix)) {
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      error: 'Koordinat GPS pulang tidak valid (0,0 atau di luar batas).',
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      error: 'Klien Supabase belum siap.',
    };
  }

  // Cek dulu apakah absen pulang hari ini sudah tersimpan (mencegah duplikasi saat Kirim Ulang)
  const existingCheck = await fetchMyTodayAttendance(staffId);
  if (existingCheck.error) {
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      error: `Gagal memeriksa status absen pulang: ${existingCheck.error}`,
    };
  }
  if (!existingCheck.record?.inAt) {
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      error: 'Belum ada absen masuk hari ini untuk dicatat pulang.',
    };
  }
  if (existingCheck.record.outAt) {
    return {
      ok: true,
      outAt: existingCheck.record.outAt,
      outLat: existingCheck.record.outLat ?? null,
      outLng: existingCheck.record.outLng ?? null,
      outSelfiePath: existingCheck.record.outSelfiePath ?? null,
      outAddress: existingCheck.record.outAddress ?? null,
      error: null,
      alreadySaved: true,
    };
  }

  const todayIso = getTodayIsoWIB();
  const nowIso = new Date().toISOString();
  let outSelfiePath: string | null = null;
  const outLat = params?.fix?.lat ?? null;
  const outLng = params?.fix?.lng ?? null;

  if (params?.selfieBlob) {
    outSelfiePath = buildAttendanceSelfiePath(staffId, todayIso, 'out');
    const uploadRes = await supabase.storage
      .from(SCHEMA_MAPPING.storageBuckets.attendance)
      .upload(outSelfiePath, params.selfieBlob, {
        contentType: 'image/jpeg',
        upsert: false,
      });

    if (uploadRes.error) {
      return {
        ok: false,
        outAt: null,
        outLat: null,
        outLng: null,
        outSelfiePath: null,
        error: `Gagal unggah selfie pulang ke bucket attendance (${outSelfiePath}): ${uploadRes.error.message}`,
      };
    }
  }

  const cleanOutAddress = params?.address?.trim() || null;
  const extendedWithoutAddress: Record<string, unknown> = { out_at: nowIso };
  if (outSelfiePath) extendedWithoutAddress.out_selfie_path = outSelfiePath;
  if (outLat !== null) extendedWithoutAddress.out_lat = outLat;
  if (outLng !== null) extendedWithoutAddress.out_lng = outLng;

  const extendedPayload: Record<string, unknown> = cleanOutAddress
    ? { ...extendedWithoutAddress, out_address: cleanOutAddress }
    : extendedWithoutAddress;

  let res = await supabase
    .from(SCHEMA_MAPPING.attendanceTable)
    .update(extendedPayload)
    .eq('staff_id', staffId)
    .eq('work_date', todayIso)
    .select('*')
    .maybeSingle();

  let usedAddressOnlyFallback = false;
  // Coba dulu tanpa out_address jika hanya out_address yang belum ada tetapi out_* lain sudah ada
  if (
    res.error &&
    cleanOutAddress &&
    Object.keys(extendedWithoutAddress).length > 1 &&
    isMissingAttendanceColumnError(res.error.message)
  ) {
    usedAddressOnlyFallback = true;
    res = await supabase
      .from(SCHEMA_MAPPING.attendanceTable)
      .update(extendedWithoutAddress)
      .eq('staff_id', staffId)
      .eq('work_date', todayIso)
      .select('*')
      .maybeSingle();
  }

  let usedOutFallback = false;
  // Fallback jika tabel attendance belum memiliki kolom out_lat / out_lng / out_selfie_path / out_address
  if (
    res.error &&
    Object.keys(extendedPayload).length > 1 &&
    isMissingAttendanceColumnError(res.error.message)
  ) {
    usedOutFallback = true;
    res = await supabase
      .from(SCHEMA_MAPPING.attendanceTable)
      .update({ out_at: nowIso })
      .eq('staff_id', staffId)
      .eq('work_date', todayIso)
      .select('*')
      .maybeSingle();
  }

  if (res.error) {
    if (outSelfiePath) {
      void supabase.storage
        .from(SCHEMA_MAPPING.storageBuckets.attendance)
        .remove([outSelfiePath])
        .catch(() => undefined);
    }
    return {
      ok: false,
      outAt: null,
      outLat: null,
      outLng: null,
      outSelfiePath: null,
      outAddress: null,
      error: `Gagal mencatat absen pulang: ${res.error.message}`,
    };
  }

  if (usedOutFallback && outSelfiePath) {
    // Kolom out_selfie_path belum tersedia di DB; bersihkan file agar tidak yatim
    void supabase.storage
      .from(SCHEMA_MAPPING.storageBuckets.attendance)
      .remove([outSelfiePath])
      .catch(() => undefined);
  }

  const saved = res.data ? mapAttendanceRow(res.data as Record<string, unknown>) : null;
  return {
    ok: true,
    outAt: saved?.outAt ?? nowIso,
    outLat: usedOutFallback ? null : (saved?.outLat ?? outLat),
    outLng: usedOutFallback ? null : (saved?.outLng ?? outLng),
    outSelfiePath: usedOutFallback ? null : (saved?.outSelfiePath ?? outSelfiePath),
    outAddress: usedOutFallback || usedAddressOnlyFallback
      ? null
      : (saved?.outAddress ?? cleanOutAddress),
    error: null,
    alreadySaved: false,
  };
}

// ---------- Installer Location Tracking (installer_locations) ----------

export async function insertInstallerLocation(
  fix: GeoFix,
  staffId?: string,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const payload: Record<string, unknown> = {
    lat: fix.lat,
    lng: fix.lng,
    accuracy_m: fix.accuracyM,
  };
  if (staffId) payload.staff_id = staffId;

  let { error } = await supabase.from(SCHEMA_MAPPING.installerLocationsTable).insert(payload);

  if (error && staffId && /column .*staff_id|schema cache/i.test(error.message)) {
    const fallback = await supabase.from(SCHEMA_MAPPING.installerLocationsTable).insert({
      lat: fix.lat,
      lng: fix.lng,
      accuracy_m: fix.accuracyM,
    });
    error = fallback.error;
  }

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}

// ---------- Evidence Fetch ----------

export async function fetchEvidenceForWo(woId: string): Promise<{ items: EvidenceRecord[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { items: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { items: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.evidenceTable)
    .select('id, wo_id, kind, slot, storage_path, lat, lng, accuracy_m, meta, created_at')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    return { items: [], error: error.message };
  }

  const items: EvidenceRecord[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => ({
    id: String(raw.id ?? `ev-${idx}`),
    woId: String(raw.wo_id ?? woId),
    kind: raw.kind === 'checkin' ? 'checkin' : 'evidence',
    slot: String(raw.slot ?? ''),
    storagePath: String(raw.storage_path ?? ''),
    lat: typeof raw.lat === 'number' && Number.isFinite(raw.lat) ? raw.lat : null,
    lng: typeof raw.lng === 'number' && Number.isFinite(raw.lng) ? raw.lng : null,
    accuracyM: typeof raw.accuracy_m === 'number' && Number.isFinite(raw.accuracy_m) ? raw.accuracy_m : null,
    meta:
      raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta)
        ? (raw.meta as Record<string, unknown>)
        : null,
    createdAt: raw.created_at ? String(raw.created_at) : null,
  }));

  return { items, error: null };
}

export async function fetchCheckinMapForWorkOrders(
  woIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isSupabaseConfigured || woIds.length === 0) return map;
  const supabase = getSupabaseClient();
  if (!supabase) return map;

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.evidenceTable)
    .select('wo_id, created_at, meta')
    .eq('kind', CHECKIN_KIND)
    .in('wo_id', woIds)
    .order('created_at', { ascending: true });

  if (error || !data) return map;

  for (const raw of data as Array<{
    wo_id?: string;
    created_at?: string;
    meta?: Record<string, unknown> | null;
  }>) {
    const woId = raw.wo_id;
    if (!woId || map.has(woId)) continue;
    const capturedIso =
      raw.meta && typeof raw.meta.captured_at_iso === 'string'
        ? raw.meta.captured_at_iso
        : raw.created_at;
    if (capturedIso) map.set(woId, capturedIso);
  }
  return map;
}

// ---------- Droplists ----------

export async function fetchDroplists(): Promise<{ items: DroplistItem[]; fromCache: boolean; error: string | null }> {
  if (isSupabaseConfigured && (typeof navigator === 'undefined' || navigator.onLine)) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.droplistsTable)
        .select('id, result, reason, remark, active')
        .eq('active', true)
        .order('result', { ascending: true })
        .order('reason', { ascending: true });

      if (!error && data) {
        const items: DroplistItem[] = (data as Record<string, unknown>[]).map((raw) => ({
          id: String(raw.id ?? ''),
          result: String(raw.result ?? '').toLowerCase(),
          reason: String(raw.reason ?? ''),
          remark: raw.remark ? String(raw.remark) : '',
          active: raw.active !== false,
        }));
        await saveCachedDroplists(items);
        return { items, fromCache: false, error: null };
      }

      const cached = await getCachedDroplists();
      return {
        items: cached,
        fromCache: cached.length > 0,
        error: error?.message ?? null,
      };
    }
  }

  const cached = await getCachedDroplists();
  return {
    items: cached,
    fromCache: true,
    error: isSupabaseConfigured ? null : 'Supabase belum dikonfigurasi.',
  };
}

// ---------- Queueing & Auto-Sync Engine ----------

type SyncListener = (snapshot: SyncQueueSnapshot) => void;

const syncListeners = new Set<SyncListener>();
let syncInProgress = false;
let lastSyncAt: string | null = null;
let lastSyncError: string | null = null;
let activeQueueUserId: string | null = null;

export function setActiveQueueUserId(userId: string | null): void {
  const next = typeof userId === 'string' && userId.trim() ? userId.trim() : null;
  if (activeQueueUserId === next) return;
  activeQueueUserId = next;
  lastSyncError = null;
  void emitSyncSnapshot();
}

export async function getSyncSnapshot(userId?: string | null): Promise<SyncQueueSnapshot> {
  const targetUserId = userId !== undefined ? userId : activeQueueUserId;
  if (!targetUserId) {
    return {
      uploads: [],
      reports: [],
      syncing: false,
      lastSyncAt,
      lastError: null,
    };
  }
  const [uploads, reports] = await Promise.all([
    getAllQueuedUploads(targetUserId),
    getAllQueuedReports(targetUserId),
  ]);
  return {
    uploads,
    reports,
    syncing: syncInProgress,
    lastSyncAt,
    lastError: lastSyncError,
  };
}

async function emitSyncSnapshot(): Promise<void> {
  const snapshot = await getSyncSnapshot();
  for (const listener of syncListeners) {
    listener(snapshot);
  }
}

export function subscribeSyncQueue(listener: SyncListener): () => void {
  syncListeners.add(listener);
  void getSyncSnapshot().then(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function isNetworkLikeError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /network|fetch|offline|timeout|timed out|abort|failed to fetch|load failed/i.test(msg);
}

const inFlightCheckinByWo = new Map<
  string,
  Promise<{
    item: QueuedUploadItem;
    syncedImmediately: boolean;
    error: string | null;
    duplicateBlocked?: boolean;
    reconciledConfirmed?: boolean;
  }>
>();

export async function reconcileCheckinEvidenceForWo(
  woId: string,
  storagePath?: string | null,
): Promise<{ confirmed: boolean; items: EvidenceRecord[]; error: string | null }> {
  const res = await fetchEvidenceForWo(woId);
  if (res.error) {
    return { confirmed: false, items: [], error: res.error };
  }
  const checkinRows = res.items.filter((r) => r.woId === woId && r.kind === CHECKIN_KIND);
  const matched = storagePath
    ? checkinRows.some((r) => r.storagePath === storagePath)
    : checkinRows.length > 0;
  return {
    confirmed: matched || checkinRows.length > 0,
    items: res.items,
    error: null,
  };
}

export async function queueEvidencePhoto(params: {
  woId: string;
  woNumber: string;
  kind: EvidenceKind;
  slot: EvidenceSlot;
  blob: Blob;
  fix: GeoFix | null;
  installerName: string;
  userId?: string;
  speedtest?: SpeedtestMeta;
}): Promise<{
  item: QueuedUploadItem;
  syncedImmediately: boolean;
  error: string | null;
  duplicateBlocked?: boolean;
  reconciledConfirmed?: boolean;
}> {
  const ownerId = (params.userId ?? activeQueueUserId ?? '').trim();
  if (!ownerId) {
    throw new Error('Akun aktif tidak ditemukan untuk menyimpan antrean foto.');
  }

  // Prevent duplicate concurrent Check-in uploads for the same WO
  if (params.kind === CHECKIN_KIND) {
    const inFlight = inFlightCheckinByWo.get(params.woId);
    if (inFlight) {
      const existing = await inFlight;
      return { ...existing, duplicateBlocked: true };
    }
    const existingUploads = await getAllQueuedUploads(ownerId);
    const activeQueuedCheckin = existingUploads.find(
      (u) =>
        u.woId === params.woId &&
        u.itemType === 'evidence' &&
        u.kind === CHECKIN_KIND &&
        (u.status === 'pending' || u.status === 'uploading'),
    );
    if (activeQueuedCheckin) {
      return {
        item: activeQueuedCheckin,
        syncedImmediately: false,
        error: null,
        duplicateBlocked: true,
      };
    }
  }

  const runCapture = async (): Promise<{
    item: QueuedUploadItem;
    syncedImmediately: boolean;
    error: string | null;
    duplicateBlocked?: boolean;
    reconciledConfirmed?: boolean;
  }> => {
    const capturedIso = params.fix?.capturedAtIso ?? new Date().toISOString();
    const offlineCaptured = typeof navigator !== 'undefined' ? !navigator.onLine : false;

    const meta: EvidenceMeta = {
      captured_at_iso: capturedIso,
      captured_at_wib: formatDateTimeWIB(capturedIso),
      wo_number: params.woNumber,
      installer_name: params.installerName,
      lat: params.fix?.lat ?? null,
      lng: params.fix?.lng ?? null,
      accuracy_m: params.fix?.accuracyM ?? null,
      offline_captured: offlineCaptured,
    };
    if (params.speedtest) {
      meta.speedtest = params.speedtest;
    }

    const item: QueuedUploadItem = {
      id: makeUniqueId('up'),
      woId: params.woId,
      userId: ownerId,
      woNumber: params.woNumber,
      itemType: 'evidence',
      kind: params.kind,
      slot: params.slot,
      storagePath: buildEvidenceStoragePath(params.woId, params.slot, 'jpg'),
      contentType: 'image/jpeg',
      blob: params.blob,
      lat: params.fix?.lat ?? null,
      lng: params.fix?.lng ?? null,
      accuracyM: params.fix?.accuracyM ?? null,
      meta: meta as unknown as Record<string, unknown>,
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
    };

    await putQueuedUpload(item);
    await emitSyncSnapshot();

    // Coba kirim langsung bila online
    if (isSupabaseConfigured && (typeof navigator === 'undefined' || navigator.onLine)) {
      const res = await processUploadItem(item);
      if (res.ok) {
        if (params.kind === CHECKIN_KIND) {
          const reconciled = await reconcileCheckinEvidenceForWo(params.woId, item.storagePath);
          await emitSyncSnapshot();
          if (reconciled.confirmed) {
            return { item, syncedImmediately: true, error: null, reconciledConfirmed: true };
          }
          return {
            item: { ...item, status: 'pending' },
            syncedImmediately: false,
            error: reconciled.error || 'Menunggu konfirmasi Check-in dari server.',
            reconciledConfirmed: false,
          };
        }
        await emitSyncSnapshot();
        return { item, syncedImmediately: true, error: null };
      }

      // Pada timeout / gangguan jaringan saat Check-in, rekonsiliasi status server sebelum menyatakan gagal
      if (params.kind === CHECKIN_KIND && isNetworkLikeError(res.error)) {
        const reconciled = await reconcileCheckinEvidenceForWo(params.woId, item.storagePath);
        if (reconciled.confirmed && reconciled.items.some((r) => r.storagePath === item.storagePath)) {
          await deleteQueuedUpload(item.id, ownerId);
          await emitSyncSnapshot();
          return { item, syncedImmediately: true, error: null, reconciledConfirmed: true };
        }
        await emitSyncSnapshot();
        return {
          item: { ...item, status: 'error', lastError: res.error },
          syncedImmediately: false,
          error: res.error,
          reconciledConfirmed: reconciled.confirmed,
        };
      }

      await emitSyncSnapshot();
      return {
        item: { ...item, status: 'error', lastError: res.error },
        syncedImmediately: false,
        error: res.error,
      };
    }

    return { item, syncedImmediately: false, error: null };
  };

  if (params.kind !== CHECKIN_KIND) {
    return runCapture();
  }

  const promise = runCapture().finally(() => {
    inFlightCheckinByWo.delete(params.woId);
  });
  inFlightCheckinByWo.set(params.woId, promise);
  return promise;
}

export function isStorageDuplicateError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as {
    statusCode?: string | number;
    status?: string | number;
    error?: string;
    message?: string;
  };
  const statusCode = err.statusCode !== undefined ? String(err.statusCode).trim() : '';
  const status = err.status !== undefined ? String(err.status).trim() : '';
  if (statusCode === '409' || status === '409') return true;
  const errorField = typeof err.error === 'string' ? err.error : '';
  const message = typeof err.message === 'string' ? err.message : '';
  return /\b(duplicate|already exists)\b/i.test(`${errorField} ${message}`);
}

export interface ProcessUploadDeps {
  supabase?: ReturnType<typeof getSupabaseClient>;
  putQueuedUpload?: typeof putQueuedUpload;
  deleteQueuedUpload?: typeof deleteQueuedUpload;
}

const inFlightUploadPromises = new Map<string, Promise<{ ok: boolean; error: string | null }>>();

export async function processUploadItem(
  item: QueuedUploadItem,
  deps?: ProcessUploadDeps,
): Promise<{ ok: boolean; error: string | null }> {
  const existingPromise = inFlightUploadPromises.get(item.id);
  if (existingPromise) {
    return existingPromise;
  }

  const run = async (): Promise<{ ok: boolean; error: string | null }> => {
    const supabase = deps && 'supabase' in deps ? deps.supabase : getSupabaseClient();
    if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };
    const saveUpload = deps?.putQueuedUpload ?? putQueuedUpload;
    const removeUpload = deps?.deleteQueuedUpload ?? deleteQueuedUpload;

    const uploading: QueuedUploadItem = {
      ...item,
      status: 'uploading',
      attempts: (item.attempts ?? 0) + 1,
      lastError: null,
    };
    await saveUpload(uploading);

    try {
      const { error: storageError } = await supabase.storage
        .from(SCHEMA_MAPPING.storageBuckets.evidence)
        .upload(item.storagePath, item.blob, {
          contentType: item.contentType,
          upsert: false,
        });

      if (storageError && !isStorageDuplicateError(storageError)) {
        throw new Error(`Upload storage gagal: ${storageError.message}`);
      }

      if (item.itemType === 'evidence') {
        const { data: existingRows, error: checkError } = await supabase
          .from(SCHEMA_MAPPING.evidenceTable)
          .select('id')
          .eq('storage_path', item.storagePath)
          .limit(1);

        if (checkError) {
          throw new Error(`Cek data evidence gagal: ${checkError.message}`);
        }

        const alreadyExists = Array.isArray(existingRows) && existingRows.length > 0;
        if (!alreadyExists) {
          const { error: insertError } = await supabase
            .from(SCHEMA_MAPPING.evidenceTable)
            .insert({
              wo_id: item.woId,
              kind: item.kind ?? 'evidence',
              slot: item.slot ?? 'kendala',
              storage_path: item.storagePath,
              lat: item.lat,
              lng: item.lng,
              accuracy_m: item.accuracyM,
              meta: item.meta ?? {},
            });

          if (insertError) {
            throw new Error(`Simpan data evidence gagal: ${insertError.message}`);
          }
        }
      }

      await removeUpload(item.id, item.userId);
      return { ok: true, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengirim berkas.';
      await saveUpload({
        ...uploading,
        status: 'error',
        lastError: message,
      });
      return { ok: false, error: message };
    }
  };

  const promise = run().finally(() => {
    inFlightUploadPromises.delete(item.id);
  });
  inFlightUploadPromises.set(item.id, promise);
  return promise;
}

export interface ProcessReportDeps {
  supabase?: ReturnType<typeof getSupabaseClient>;
  putQueuedReport?: typeof putQueuedReport;
  deleteQueuedReport?: typeof deleteQueuedReport;
  deleteDraft?: typeof deleteDraft;
}

export async function processReportItem(
  item: QueuedReportItem,
  remainingUploadIds: Set<string>,
  deps?: ProcessReportDeps,
): Promise<{ ok: boolean; deferred: boolean; error: string | null }> {
  // Tunda sampai semua upload foto & tanda tangan WO ini selesai
  const blocking = item.dependsOnUploadIds.filter((id) => remainingUploadIds.has(id));
  if (blocking.length > 0) {
    return { ok: false, deferred: true, error: null };
  }

  const supabase = deps && 'supabase' in deps ? deps.supabase : getSupabaseClient();
  if (!supabase) return { ok: false, deferred: false, error: 'Klien Supabase belum siap.' };
  const saveReport = deps?.putQueuedReport ?? putQueuedReport;
  const removeReport = deps?.deleteQueuedReport ?? deleteQueuedReport;
  const removeDraft = deps?.deleteDraft ?? deleteDraft;

  const uploading: QueuedReportItem = {
    ...item,
    status: 'uploading',
    attempts: item.attempts + 1,
    lastError: null,
  };
  await saveReport(uploading);

  try {
    // Antrean lama (termasuk action_taken bila ada) dikirim apa adanya tanpa validasi ulang 3 foto.
    const { error } = await supabase.rpc(SCHEMA_MAPPING.rpcs.submitReport, {
      p_wo: item.pWo,
      p_result: item.pResult,
      p_note: item.pNote,
      p_date: item.pResult === 'reschedule' ? item.pDate : null,
      p_extra: item.pExtra,
    });

    if (error) {
      throw new Error(error.message);
    }

    await removeReport(item.id, item.userId);
    await removeDraft(item.woId, item.userId);
    return { ok: true, deferred: false, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal mengirim laporan.';
    await saveReport({
      ...uploading,
      status: 'error',
      lastError: message,
    });
    return { ok: false, deferred: false, error: message };
  }
}

export async function runSyncQueue(explicitUserId?: string | null): Promise<SyncQueueSnapshot> {
  const targetUserId = (explicitUserId ?? activeQueueUserId ?? '').trim() || null;
  if (!targetUserId) {
    return getSyncSnapshot(null);
  }
  if (syncInProgress) {
    return getSyncSnapshot(targetUserId);
  }
  if (!isSupabaseConfigured || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return getSyncSnapshot(targetUserId);
  }

  syncInProgress = true;
  lastSyncError = null;
  await emitSyncSnapshot();

  try {
    const uploads = await getAllQueuedUploads(targetUserId);
    for (const up of uploads) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      if (activeQueueUserId && activeQueueUserId !== targetUserId) break;
      if (!up.userId || up.userId !== targetUserId) continue;
      if (inFlightUploadPromises.has(up.id)) {
        await inFlightUploadPromises.get(up.id);
        continue;
      }
      const res = await processUploadItem(up);
      if (!res.ok) {
        lastSyncError = res.error;
        if (isNetworkLikeError(res.error)) break;
      }
    }

    const afterUploads = await getAllQueuedUploads(targetUserId);
    const remainingIds = new Set(afterUploads.map((u) => u.id));
    const reports = await getAllQueuedReports(targetUserId);
    for (const rep of reports) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      if (activeQueueUserId && activeQueueUserId !== targetUserId) break;
      if (!rep.userId || rep.userId !== targetUserId) continue;
      const res = await processReportItem(rep, remainingIds);
      if (!res.ok && !res.deferred) {
        lastSyncError = res.error;
        if (isNetworkLikeError(res.error)) break;
      }
    }

    lastSyncAt = new Date().toISOString();
  } finally {
    syncInProgress = false;
    await emitSyncSnapshot();
  }

  return getSyncSnapshot(targetUserId);
}

export interface SubmitOrQueueReportDeps {
  getAllQueuedUploads?: typeof getAllQueuedUploads;
  putQueuedUpload?: typeof putQueuedUpload;
  putQueuedReport?: typeof putQueuedReport;
  deleteDraft?: typeof deleteDraft;
  emitSyncSnapshot?: () => Promise<void>;
  runSyncQueue?: () => Promise<SyncQueueSnapshot>;
  isOnline?: boolean;
  isConfigured?: boolean;
}

export async function submitOrQueueReport(
  params: {
    woId: string;
    userId?: string;
    woNumber: string;
    pResult: ReportResultType;
    pNote: string;
    pDate: string | null;
    reasonId: string | null;
    actionTaken?: string | null;
    materials: string | null;
    opmDbm: number | null;
    snOnt: string | null;
    signatureBlob: Blob | null;
    pendingUploadIdsForWo: string[];
    hasCheckin?: boolean;
    hasFatPole?: boolean;
    hasFatAttenuation?: boolean;
  },
  deps?: SubmitOrQueueReportDeps,
): Promise<{
  ok: boolean;
  queuedOffline: boolean;
  error: string | null;
}> {
  const ownerId = (params.userId ?? activeQueueUserId ?? '').trim() || undefined;
  if (!ownerId && !deps?.putQueuedReport) {
    return {
      ok: false,
      queuedOffline: false,
      error: 'Akun aktif tidak ditemukan untuk menyimpan antrean laporan.',
    };
  }
  const loadQueuedUploads = deps?.getAllQueuedUploads ?? getAllQueuedUploads;
  const saveUpload = deps?.putQueuedUpload ?? putQueuedUpload;
  const saveReport = deps?.putQueuedReport ?? putQueuedReport;
  const removeDraft = deps?.deleteDraft ?? deleteDraft;
  const notifySync = deps?.emitSyncSnapshot ?? emitSyncSnapshot;
  const triggerSync = deps?.runSyncQueue ?? runSyncQueue;
  const configured = deps?.isConfigured ?? isSupabaseConfigured;
  const online =
    deps?.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine);

  // Validasi 3 foto wajib untuk semua hasil laporan baru (termasuk foto di antrean offline).
  const queuedUploads = await loadQueuedUploads(ownerId);
  const queuedEvidenceForWo = queuedUploads.filter(
    (u) => u.woId === params.woId && u.itemType === 'evidence',
  );
  // Check-in WAJIB terkonfirmasi backend (tidak boleh mengandalkan foto antrean offline).
  const hasCheckinReady = Boolean(params.hasCheckin);
  const hasFatPoleReady =
    Boolean(params.hasFatPole) || queuedEvidenceForWo.some((u) => u.slot === 'fat_pole');
  const hasFatAttenuationReady =
    Boolean(params.hasFatAttenuation) ||
    queuedEvidenceForWo.some((u) => u.slot === 'fat_attenuation');

  if (!hasCheckinReady) {
    return {
      ok: false,
      queuedOffline: false,
      error: 'Check-in wajib dikonfirmasi oleh server terlebih dahulu sebelum mengirim laporan.',
    };
  }

  const missingPhotos: string[] = [];
  if (!hasFatPoleReady) missingPhotos.push('FAT Pole');
  if (!hasFatAttenuationReady) missingPhotos.push('Redaman FAT');
  if (missingPhotos.length > 0) {
    return {
      ok: false,
      queuedOffline: false,
      error: `Foto bukti wajib belum lengkap (${3 - missingPhotos.length}/3). Lengkapi: ${missingPhotos.join(', ')} terlebih dahulu.`,
    };
  }

  let signaturePath: string | null = null;
  let signatureQueueId: string | null = null;
  const dependsOnUploadIds = [...params.pendingUploadIdsForWo];

  if (params.signatureBlob) {
    signaturePath = buildEvidenceStoragePath(params.woId, 'signature', 'png');
    const sigItem: QueuedUploadItem = {
      id: makeUniqueId('sig'),
      woId: params.woId,
      ...(ownerId ? { userId: ownerId } : {}),
      woNumber: params.woNumber,
      itemType: 'signature',
      kind: null,
      slot: null,
      storagePath: signaturePath,
      contentType: 'image/png',
      blob: params.signatureBlob,
      lat: null,
      lng: null,
      accuracyM: null,
      meta: {
        captured_at_iso: new Date().toISOString(),
        wo_number: params.woNumber,
      },
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
    };
    await saveUpload(sigItem);
    signatureQueueId = sigItem.id;
    dependsOnUploadIds.push(sigItem.id);
  }

  // Untuk laporan baru, jangan sertakan kunci action_taken sama sekali di p_extra.
  const trimmedLegacyAction =
    typeof params.actionTaken === 'string' ? params.actionTaken.trim() : '';
  const pExtra: SubmitReportExtra = {
    reason_id: params.reasonId || null,
    materials: params.materials?.trim() || null,
    opm_dbm:
      typeof params.opmDbm === 'number' && Number.isFinite(params.opmDbm)
        ? params.opmDbm
        : null,
    sn_ont: params.snOnt?.trim() || null,
    signature_path: signaturePath,
    ...(trimmedLegacyAction ? { action_taken: trimmedLegacyAction } : {}),
  };

  const reportItem: QueuedReportItem = {
    id: makeUniqueId('rep'),
    woId: params.woId,
    ...(ownerId ? { userId: ownerId } : {}),
    woNumber: params.woNumber,
    pWo: params.woId,
    pResult: params.pResult,
    pNote: params.pNote.trim(),
    pDate: params.pResult === 'reschedule' ? (params.pDate || null) : null,
    pExtra,
    dependsOnUploadIds,
    signatureQueueId,
    capturedAtIso: new Date().toISOString(),
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  };

  await saveReport(reportItem);
  await notifySync();

  // Jika sedang offline, laporan aman di IndexedDB dan akan terkirim otomatis saat online
  if (!configured || !online) {
    await removeDraft(params.woId, ownerId);
    return {
      ok: true,
      queuedOffline: true,
      error: null,
    };
  }

  const snapshot = await triggerSync();
  const stillQueued = snapshot.reports.find((r) => r.id === reportItem.id);
  if (!stillQueued) {
    return { ok: true, queuedOffline: false, error: null };
  }

  if (isNetworkLikeError(stillQueued.lastError)) {
    await removeDraft(params.woId, ownerId);
    return { ok: true, queuedOffline: true, error: null };
  }

  // Biarkan tetap di antrean supaya bisa di-retry setelah perbaikan atau saat foto selesai
  return {
    ok: false,
    queuedOffline: true,
    error: stillQueued.lastError || 'Laporan tersimpan di antrean sinkronisasi.',
  };
}

export async function retrySyncNow(userId?: string | null): Promise<SyncQueueSnapshot> {
  return runSyncQueue(userId);
}

export async function discardQueuedUpload(id: string): Promise<void> {
  await deleteQueuedUpload(id, activeQueueUserId);
  await emitSyncSnapshot();
}

export async function discardQueuedReport(id: string): Promise<void> {
  await deleteQueuedReport(id, activeQueueUserId);
  await emitSyncSnapshot();
}

export async function refreshSyncQueue(): Promise<void> {
  await emitSyncSnapshot();
}

export interface VerifyLegacyWoAssignmentsResult {
  status: 'ok' | 'offline' | 'error';
  /** Map woId -> wo_number for WOs verified assigned to the active userId by the server. */
  assignedWoNumbers: Map<string, string>;
  error: string | null;
}

export async function verifyLegacyWoAssignments(
  woIds: string[],
  activeUserId: string | null | undefined,
  deps?: {
    supabase?: ReturnType<typeof getSupabaseClient>;
    isOnline?: boolean;
  },
): Promise<VerifyLegacyWoAssignmentsResult> {
  const userId = typeof activeUserId === 'string' ? activeUserId.trim() : '';
  const uniqueIds = Array.from(new Set(woIds.map((id) => id.trim()).filter(Boolean)));
  const online =
    deps?.isOnline !== undefined
      ? deps.isOnline
      : typeof navigator === 'undefined'
        ? true
        : navigator.onLine !== false;

  if (!online) {
    return {
      status: 'offline',
      assignedWoNumbers: new Map(),
      error: 'Sedang offline. Sambungkan internet untuk memverifikasi penugasan WO.',
    };
  }
  if (!userId || uniqueIds.length === 0) {
    return { status: 'ok', assignedWoNumbers: new Map(), error: null };
  }

  const supabase = deps?.supabase !== undefined ? deps.supabase : getSupabaseClient();
  if (!supabase || (deps?.supabase === undefined && !isSupabaseConfigured)) {
    return {
      status: 'error',
      assignedWoNumbers: new Map(),
      error: 'Koneksi server belum tersedia untuk memverifikasi WO.',
    };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const assignedWoNumbers = new Map<string, string>();
  try {
    const chunkSize = 200;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select(`${cols.id}, ${cols.ticketCode}, ${cols.installerId}`)
        .in(cols.id, chunk)
        .eq(cols.installerId, userId);

      if (error) {
        return {
          status: isNetworkLikeError(error) ? 'offline' : 'error',
          assignedWoNumbers: new Map(),
          error: isNetworkLikeError(error)
            ? 'Gagal menghubungi server karena koneksi terputus. Data lama tetap disimpan aman.'
            : error.message || 'Gagal memverifikasi penugasan WO di server.',
        };
      }

      for (const raw of (data ?? []) as unknown as Array<Record<string, unknown>>) {
        const id = typeof raw[cols.id] === 'string' ? (raw[cols.id] as string).trim() : '';
        const owner =
          typeof raw[cols.installerId] === 'string' ? (raw[cols.installerId] as string).trim() : '';
        if (id && owner === userId) {
          const woNum =
            typeof raw[cols.ticketCode] === 'string' && (raw[cols.ticketCode] as string).trim()
              ? (raw[cols.ticketCode] as string).trim()
              : id;
          assignedWoNumbers.set(id, woNum);
        }
      }
    }
    return { status: 'ok', assignedWoNumbers, error: null };
  } catch (err) {
    return {
      status: isNetworkLikeError(err) ? 'offline' : 'error',
      assignedWoNumbers: new Map(),
      error: isNetworkLikeError(err)
        ? 'Koneksi terputus saat verifikasi WO. Data lama tetap disimpan aman.'
        : err instanceof Error
          ? err.message
          : 'Gagal memverifikasi penugasan WO di server.',
    };
  }
}

export async function claimLegacyWoWithServerCheck(params: {
  woId: string;
  targetUserId: string;
  draftResolution?: LegacyDraftResolution;
  deps?: {
    supabase?: ReturnType<typeof getSupabaseClient>;
    isOnline?: boolean;
  };
}): Promise<ClaimLegacyResult> {
  const verify = await verifyLegacyWoAssignments([params.woId], params.targetUserId, params.deps);
  if (verify.status !== 'ok') {
    return {
      ok: false,
      claimedDrafts: 0,
      claimedUploads: 0,
      claimedReports: 0,
      conflict: false,
      error: verify.error || 'Tidak dapat memverifikasi penugasan WO ke server.',
    };
  }
  const verifiedIds = new Set(verify.assignedWoNumbers.keys());
  const result = await claimLegacyItemsForWo({
    woId: params.woId,
    targetUserId: params.targetUserId,
    verifiedAssignedWoIds: verifiedIds,
    draftResolution: params.draftResolution,
  });
  if (result.ok && (result.claimedUploads > 0 || result.claimedReports > 0)) {
    await emitSyncSnapshot();
  }
  return result;
}

