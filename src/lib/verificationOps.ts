import * as XLSX from 'xlsx';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { formatDateTimeWIB, getFilenameStampWIB, getTodayIsoWIB } from './date';
import { buildGoogleMapsUrl, computeHaversineMeters } from './geo';
import { mapWorkOrderRow } from './workOrders';
import {
  applyIdListFilter,
  fetchWorkOrderRawRowsByIdsChunked,
  findRelationIdsForSearch,
  hydrateWorkOrderRows,
  resolveContractorFilterIds,
} from './woRelations';
import { normalizeReportResultParam } from './reportResultKpi';
import { fetchEvidenceForWo, getEvidenceSignedUrl } from './installerOps';
import {
  DISPATCH_OUTCOME_LABELS,
  normalizeDispatchOutcome,
  type DispatchOutcome,
} from './woStatus';
import type {
  DispatchOutcomeRecord,
  DispatchReportFilter,
  DispatchReportRow,
  EvidenceDistancePair,
  EvidenceGeoPoint,
  EvidenceRecord,
  QcChecklistState,
  VerificationDecision,
  VerificationRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../types/app';

export const DEFAULT_QC_CHECKLIST: QcChecklistState = {
  housePhotoOk: false,
  fatPhotoOk: false,
  attenuationPhotoOk: false,
  locationMatchOk: false,
  technicalDataOk: false,
};

export const QC_CHECKLIST_ITEMS: Array<{
  key: keyof QcChecklistState;
  label: string;
  hint: string;
}> = [
  {
    key: 'housePhotoOk',
    label: 'Foto rumah pelanggan jelas & sesuai alamat',
    hint: 'Nomor rumah atau tampak depan dapat dikenali.',
  },
  {
    key: 'fatPhotoOk',
    label: 'Foto FAT & kode tiang terlihat',
    hint: 'Kondisi boks dan label FAT sesuai data WO.',
  },
  {
    key: 'attenuationPhotoOk',
    label: 'Foto redaman OPM terbaca dengan jelas',
    hint: 'Nilai dBm di foto sesuai input laporan teknisi.',
  },
  {
    key: 'locationMatchOk',
    label: 'Lokasi penanda peta telah diperiksa',
    hint: 'Periksa sebaran Rumah, FAT, dan Redaman sebagai pertimbangan.',
  },
  {
    key: 'technicalDataOk',
    label: 'Kelengkapan data teknis, alasan & tanda tangan',
    hint: 'SN ONT, hasil laporan, catatan, dan bukti pendukung lengkap.',
  },
];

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

function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    code === '42P01' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

const verificationRefreshListeners = new Set<() => void>();

export function subscribeVerificationRefresh(listener: () => void): () => void {
  verificationRefreshListeners.add(listener);
  return () => {
    verificationRefreshListeners.delete(listener);
  };
}

export function emitVerificationRefresh(): void {
  for (const listener of verificationRefreshListeners) {
    listener();
  }
}

function toSafeCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.floor(parsed));
    }
  }
  return 0;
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

function mapReportRecord(raw: Record<string, unknown>, idx = 0): WoReportRecord {
  const result = pickStr(raw, ['result', 'status', 'outcome', 'report_result']);
  const note = pickStr(raw, ['note', 'notes', 'summary', 'findings', 'body', 'description', 'remark']);
  return {
    id: pickStr(raw, ['id']) || `report-${idx}`,
    title: pickStr(raw, ['title', 'report_type', 'category', 'subject']) || (result ? `Laporan ${result}` : 'Laporan Lapangan'),
    summary: note,
    status: result,
    author: pickStr(raw, ['author_name', 'submitted_by_name', 'installer_name', 'created_by_name', 'submitted_by', 'created_by', 'author']),
    createdAt: pickNullableStr(raw, ['created_at', 'submitted_at', 'updated_at']),
    raw,
  };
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

export function getApproveOutcomeLabel(reportResult: string | null | undefined): {
  statusKey: DispatchOutcome;
  label: string;
} {
  const low = (reportResult ?? '').trim().toLowerCase();
  if (low === 'pending') {
    return { statusKey: 'pending', label: DISPATCH_OUTCOME_LABELS.pending };
  }
  if (low === 'reschedule' || low === 'rescheduled') {
    return { statusKey: 'reschedule', label: DISPATCH_OUTCOME_LABELS.reschedule };
  }
  if (low === 'cancel' || low === 'cancelled' || low === 'canceled' || low === 'batal') {
    return { statusKey: 'cancelled', label: DISPATCH_OUTCOME_LABELS.cancelled };
  }
  return { statusKey: 'done', label: DISPATCH_OUTCOME_LABELS.done };
}

export function getEvidenceSlotDisplayLabel(slot: string): string {
  switch (slot) {
    case 'customer_house':
      return 'Rumah';
    case 'fat_pole':
      return 'FAT';
    case 'fat_attenuation':
      return 'Redaman';
    case 'fat_port':
      return 'Port FAT';
    case 'customer_install':
      return 'Instalasi Pelanggan';
    case 'barcode_sn':
      return 'Barcode SN';
    case 'opm':
      return 'OPM Rumah';
    case 'speedtest':
      return 'Speedtest';
    case 'kendala':
      return 'Foto Kendala';
    default:
      return slot || 'Bukti';
  }
}

export function extractEvidenceGeoPoints(
  evidenceItems: EvidenceRecord[],
  signedUrlMap: Record<string, string | null>,
): EvidenceGeoPoint[] {
  const specs: Array<{
    slot: 'customer_house' | 'fat_pole' | 'fat_attenuation';
    label: 'Rumah' | 'FAT' | 'Redaman';
  }> = [
    { slot: 'customer_house', label: 'Rumah' },
    { slot: 'fat_pole', label: 'FAT' },
    { slot: 'fat_attenuation', label: 'Redaman' },
  ];

  // Pilih bukti terbaru yang memiliki koordinat valid untuk setiap slot wajib
  const sorted = [...evidenceItems].sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });

  const points: EvidenceGeoPoint[] = [];
  for (const spec of specs) {
    const match = sorted.find((ev) => {
      if (ev.slot !== spec.slot) return false;
      const lat = ev.lat;
      const lng = ev.lng;
      return (
        typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng)
      );
    });
    if (!match || match.lat === null || match.lng === null) continue;

    const metaCaptured =
      match.meta && typeof match.meta.captured_at_iso === 'string'
        ? match.meta.captured_at_iso
        : null;

    points.push({
      slot: spec.slot,
      label: spec.label,
      evidenceId: match.id,
      lat: match.lat,
      lng: match.lng,
      accuracyM: match.accuracyM,
      capturedAt: metaCaptured || match.createdAt,
      signedUrl: signedUrlMap[match.id] ?? null,
      googleMapsUrl: buildGoogleMapsUrl({ lat: match.lat, lng: match.lng }),
    });
  }

  return points;
}

export function computeEvidenceDistances(points: EvidenceGeoPoint[]): EvidenceDistancePair[] {
  const pairs: EvidenceDistancePair[] = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const a = points[i];
      const b = points[j];
      pairs.push({
        id: `${a.slot}-${b.slot}`,
        fromLabel: a.label,
        toLabel: b.label,
        meters: computeHaversineMeters(a.lat, a.lng, b.lat, b.lng),
      });
    }
  }
  return pairs;
}

export interface VerificationQueueItem {
  order: WorkOrderRow;
  latestReport: WoReportRecord | null;
}

export interface VerificationQueueFilter {
  includeAllStatuses?: boolean;
  search?: string;
  contractor?: string;
  area?: string;
  resultFilter?: string;
  page?: number;
  pageSize?: number;
}

export interface VerificationSummaryCounts {
  total: number;
  done: number;
  pending: number;
  reschedule: number;
  cancel: number;
  verifiedTodayApproved: number;
}

export const EMPTY_VERIFICATION_SUMMARY_COUNTS: VerificationSummaryCounts = {
  total: 0,
  done: 0,
  pending: 0,
  reschedule: 0,
  cancel: 0,
  verifiedTodayApproved: 0,
};

export type VerificationDataState = 'ready' | 'unconfigured' | 'rpc_missing' | 'error';

const PENDING_VERIFICATION_VIEW_COLUMNS = [
  'wo_id',
  'wo_number',
  'customer_id',
  'customer_name',
  'contractor_id',
  'area',
  'installer_id',
  'appointment_date',
  'report_id',
  'report_result',
  'report_created_at',
].join(', ');

interface PendingVerificationViewRow {
  wo_id?: string | null;
  wo_number?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  contractor_id?: string | null;
  area?: string | null;
  installer_id?: string | null;
  appointment_date?: string | null;
  report_id?: string | null;
  report_result?: string | null;
  report_created_at?: string | null;
}

function buildFallbackOrderFromViewRow(row: PendingVerificationViewRow): WorkOrderRow {
  const woId = (row.wo_id ?? '').trim();
  return {
    id: woId,
    ticketCode: (row.wo_number ?? '').trim() || woId,
    customerId: (row.customer_id ?? '').trim(),
    customerName: (row.customer_name ?? '').trim(),
    phone1: '',
    phone2: '',
    phone3: '',
    address: '',
    streetAlt: '',
    clusterName: '',
    area: (row.area ?? '').trim(),
    fdtCode: '',
    fatCode: '',
    slotTime: '',
    source: '',
    serviceType: '',
    contractorId: row.contractor_id ? String(row.contractor_id).trim() : null,
    contractor: '',
    installerId: row.installer_id ? String(row.installer_id).trim() : null,
    installer: '',
    status: 'waiting_verification',
    scheduledAt: row.appointment_date ? String(row.appointment_date).trim() : null,
    updatedAt: null,
    raw: row as unknown as Record<string, unknown>,
  };
}

function sanitizeOrSearchTerm(rawTerm: string): string {
  return rawTerm.trim().replace(/[,%()*\\]/g, '');
}

/**
 * SUMBER DATA TUNGGAL untuk badge menu, dot neon, KPI "Menunggu Verifikasi",
 * 4 KPI hasil report antrean, dan KPI "Terverifikasi Hari Ini" (00.00-23.59 WIB).
 * Tidak menerima filter pencarian/kontraktor/area/hasil sehingga selalu global sesuai RLS.
 * Mengembalikan 1 baris: waiting, done, pending, reschedule, cancel, verified_today.
 */
export async function fetchVerificationSummary(): Promise<{
  counts: VerificationSummaryCounts;
  state: VerificationDataState;
  message: string | null;
}> {
  if (!isSupabaseConfigured) {
    return {
      counts: EMPTY_VERIFICATION_SUMMARY_COUNTS,
      state: 'unconfigured',
      message: 'Supabase belum dikonfigurasi.',
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      counts: EMPTY_VERIFICATION_SUMMARY_COUNTS,
      state: 'unconfigured',
      message: 'Klien Supabase belum siap.',
    };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.verificationSummary;
  const viewName = SCHEMA_MAPPING.pendingVerificationWosView;
  const { data, error } = await supabase.rpc(rpcName).single();
  if (error) {
    if (isMissingRpcError(error)) {
      return {
        counts: EMPTY_VERIFICATION_SUMMARY_COUNTS,
        state: 'rpc_missing',
        message:
          `Fungsi database "${rpcName}" / view "${viewName}" belum tersedia. ` +
          'Pastikan migrasi verifikasi sudah diterapkan di Supabase.',
      };
    }
    return {
      counts: EMPTY_VERIFICATION_SUMMARY_COUNTS,
      state: 'error',
      message: `Gagal memuat ringkasan verifikasi: ${error.message}`,
    };
  }

  const row = (data ?? null) as Record<string, unknown> | null;
  return {
    counts: {
      total: toSafeCount(row?.waiting),
      done: toSafeCount(row?.done),
      pending: toSafeCount(row?.pending),
      reschedule: toSafeCount(row?.reschedule),
      cancel: toSafeCount(row?.cancel),
      verifiedTodayApproved: toSafeCount(row?.verified_today),
    },
    state: 'ready',
    message: null,
  };
}

/**
 * Daftar antrean verifikasi berpaginasi & terfilter dari view `v_pending_verification_wos`
 * (atau `work_orders` bila mode "Semua Status" aktif).
 * Filter hanya memengaruhi daftar & `total` (jumlah terfilter), bukan KPI maupun badge.
 */
export async function fetchVerificationQueue(
  params?: VerificationQueueFilter,
): Promise<{
  items: VerificationQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  state: VerificationDataState;
  message: string | null;
}> {
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.max(1, params?.pageSize ?? 25);

  if (!isSupabaseConfigured) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'unconfigured',
      message: 'Supabase belum dikonfigurasi.',
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'unconfigured',
      message: 'Klien Supabase belum siap.',
    };
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const area = params?.area?.trim() ?? '';
  const searchRaw = params?.search?.trim() ?? '';
  const searchClean = searchRaw ? sanitizeOrSearchTerm(searchRaw) : '';
  const normalizedResult = normalizeReportResultParam(params?.resultFilter);

  if (params?.resultFilter?.trim() && !normalizedResult) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'ready',
      message: null,
    };
  }

  // Resolve relasi kontraktor/installer untuk filter dan pencarian berbasis ID
  const [ctRes, searchRelRes] = await Promise.all([
    resolveContractorFilterIds(params?.contractor),
    searchClean
      ? findRelationIdsForSearch(searchClean)
      : Promise.resolve({ contractorIds: [], installerIds: [], error: null }),
  ]);
  const filterRelErr = ctRes.error || searchRelRes.error || null;
  if (filterRelErr) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'error',
      message: `Gagal memuat relasi filter verifikasi: ${filterRelErr}`,
    };
  }
  if (ctRes.unmatched) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'ready',
      message: null,
    };
  }

  if (params?.includeAllStatuses) {
    const cols = SCHEMA_MAPPING.woColumns;
    let query = supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select('*', { count: 'exact' })
      .is('deleted_at', null);

    if (ctRes.ids.length > 0) {
      query = applyIdListFilter(query, cols.contractorId, ctRes.ids);
    }
    if (area) {
      query = query.eq(cols.area, area);
    }
    if (searchClean) {
      const orClauses = [
        `${cols.ticketCode}.ilike.%${searchClean}%`,
        `${cols.customerName}.ilike.%${searchClean}%`,
        `${cols.customerId}.ilike.%${searchClean}%`,
        `${cols.area}.ilike.%${searchClean}%`,
      ];
      if (searchRelRes.contractorIds.length > 0) {
        orClauses.push(`${cols.contractorId}.in.(${searchRelRes.contractorIds.join(',')})`);
      }
      if (searchRelRes.installerIds.length > 0) {
        orClauses.push(`${cols.installerId}.in.(${searchRelRes.installerIds.join(',')})`);
      }
      query = query.or(orClauses.join(','));
    }

    if (normalizedResult) {
      const { data: repRows, error: repErr } = await supabase
        .from(SCHEMA_MAPPING.reportsTable)
        .select('wo_id, result, created_at, id')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (repErr) {
        return {
          items: [],
          total: 0,
          page,
          pageSize,
          state: 'error',
          message: `Gagal memfilter hasil laporan: ${repErr.message}`,
        };
      }

      const latestByWo = new Map<string, string>();
      for (const r of (repRows ?? []) as Array<{ wo_id?: string | null; result?: string | null }>) {
        const wId = (r.wo_id ?? '').trim();
        if (!wId || latestByWo.has(wId)) continue;
        latestByWo.set(wId, (r.result ?? '').trim().toLowerCase());
      }
      const matchedWoIds = Array.from(latestByWo.entries())
        .filter(([, result]) => result === normalizedResult)
        .map(([wId]) => wId);

      if (matchedWoIds.length === 0) {
        return {
          items: [],
          total: 0,
          page,
          pageSize,
          state: 'ready',
          message: null,
        };
      }
      query = applyIdListFilter(query, cols.id, matchedWoIds);
    }

    const { data, error, count } = await query
      .order(cols.updatedAt, { ascending: false, nullsFirst: false })
      .order(cols.id, { ascending: true })
      .range(from, to);

    if (error) {
      return {
        items: [],
        total: 0,
        page,
        pageSize,
        state: 'error',
        message: `Gagal memuat daftar Work Order: ${error.message}`,
      };
    }

    const rawWos = (data ?? []) as Record<string, unknown>[];
    const hydratedOrders = await hydrateWorkOrderRows(rawWos.map((raw) => mapWorkOrderRow(raw)));
    const orders = hydratedOrders.rows;
    const woIds = orders.map((o) => o.id).filter(Boolean);

    const reportByWoId = new Map<string, WoReportRecord>();
    if (woIds.length > 0) {
      const reportsMap = await fetchReportsByWoIds(woIds);
      for (const [woId, list] of reportsMap.entries()) {
        if (list.length > 0) {
          reportByWoId.set(woId, list[0]);
        }
      }
    }

    return {
      items: orders.map((order) => ({
        order,
        latestReport: reportByWoId.get(order.id) ?? null,
      })),
      total: toSafeCount(count),
      page,
      pageSize,
      state: 'ready',
      message: hydratedOrders.error,
    };
  }

  const viewName = SCHEMA_MAPPING.pendingVerificationWosView;
  let viewQuery = supabase
    .from(viewName)
    .select(PENDING_VERIFICATION_VIEW_COLUMNS, { count: 'exact' });

  if (ctRes.ids.length > 0) {
    viewQuery = applyIdListFilter(viewQuery, 'contractor_id', ctRes.ids);
  }
  if (area) {
    viewQuery = viewQuery.eq('area', area);
  }
  if (normalizedResult) {
    viewQuery = viewQuery.eq('report_result', normalizedResult);
  }
  if (searchClean) {
    const orClauses = [
      `wo_number.ilike.%${searchClean}%`,
      `customer_name.ilike.%${searchClean}%`,
      `customer_id.ilike.%${searchClean}%`,
      `area.ilike.%${searchClean}%`,
    ];
    if (searchRelRes.contractorIds.length > 0) {
      orClauses.push(`contractor_id.in.(${searchRelRes.contractorIds.join(',')})`);
    }
    if (searchRelRes.installerIds.length > 0) {
      orClauses.push(`installer_id.in.(${searchRelRes.installerIds.join(',')})`);
    }
    viewQuery = viewQuery.or(orClauses.join(','));
  }

  const { data, error, count } = await viewQuery
    .order('report_created_at', { ascending: false, nullsFirst: false })
    .order('wo_id', { ascending: true })
    .range(from, to);

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        items: [],
        total: 0,
        page,
        pageSize,
        state: 'rpc_missing',
        message:
          `View "${viewName}" belum tersedia. ` +
          'Pastikan migrasi verifikasi sudah diterapkan di Supabase.',
      };
    }
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      state: 'error',
      message: `Gagal memuat antrean verifikasi: ${error.message}`,
    };
  }

  const viewRows = (Array.isArray(data) ? data : []) as PendingVerificationViewRow[];
  const woIds = viewRows.map((r) => (r.wo_id ?? '').trim()).filter(Boolean);

  if (woIds.length === 0) {
    return {
      items: [],
      total: toSafeCount(count),
      page,
      pageSize,
      state: 'ready',
      message: null,
    };
  }

  const [fullWoRes, reportsMap] = await Promise.all([
    fetchWorkOrderRawRowsByIdsChunked(woIds, '*'),
    fetchReportsByWoIds(woIds),
  ]);

  const rawWoById = new Map<string, Record<string, unknown>>();
  for (const raw of fullWoRes.rows) {
    const id = pickStr(raw, [SCHEMA_MAPPING.woColumns.id]);
    if (id) rawWoById.set(id, raw);
  }

  const unhydratedOrders = viewRows
    .map((row) => {
      const woId = (row.wo_id ?? '').trim();
      if (!woId) return null;
      const fullRaw = rawWoById.get(woId);
      if (fullRaw) return mapWorkOrderRow(fullRaw);
      return buildFallbackOrderFromViewRow(row);
    })
    .filter((o): o is WorkOrderRow => o !== null);

  const hydratedOrders = await hydrateWorkOrderRows(unhydratedOrders);
  const orderById = new Map<string, WorkOrderRow>();
  for (const order of hydratedOrders.rows) {
    if (order.id) orderById.set(order.id, order);
  }

  const reportByWoId = new Map<string, WoReportRecord>();
  for (const [woId, list] of reportsMap.entries()) {
    if (list.length > 0) {
      reportByWoId.set(woId, list[0]);
    }
  }

  const viewReportByWoId = new Map<string, WoReportRecord>();
  for (const row of viewRows) {
    const woId = (row.wo_id ?? '').trim();
    const repId = (row.report_id ?? '').trim();
    if (!woId || !repId) continue;
    const status = (row.report_result ?? '').trim();
    viewReportByWoId.set(woId, {
      id: repId,
      title: status ? `Laporan ${status}` : 'Laporan Lapangan',
      summary: '',
      status,
      author: '',
      createdAt: row.report_created_at ?? null,
      raw: {
        id: repId,
        wo_id: woId,
        result: status,
        created_at: row.report_created_at ?? null,
      },
    });
  }

  const items: VerificationQueueItem[] = viewRows
    .map((row) => {
      const woId = (row.wo_id ?? '').trim();
      const order = orderById.get(woId);
      if (!order) return null;
      return {
        order,
        latestReport: reportByWoId.get(woId) ?? viewReportByWoId.get(woId) ?? null,
      };
    })
    .filter((item): item is VerificationQueueItem => item !== null);

  return {
    items,
    total: toSafeCount(count),
    page,
    pageSize,
    state: 'ready',
    message: hydratedOrders.error || fullWoRes.error || null,
  };
}

export async function fetchVerificationQueueItemById(
  woId: string,
): Promise<VerificationQueueItem | null> {
  if (!isSupabaseConfigured || !woId) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*')
    .eq(SCHEMA_MAPPING.woColumns.id, woId)
    .maybeSingle();

  if (error || !data) return null;
  const hydrated = await hydrateWorkOrderRows([mapWorkOrderRow(data as Record<string, unknown>)]);
  const order = hydrated.rows[0];
  const reportsMap = await fetchReportsByWoIds([order.id]);
  const latestReport = (reportsMap.get(order.id) ?? [])[0] ?? null;
  return { order, latestReport };
}

async function fetchReportsByWoIds(woIds: string[]): Promise<Map<string, WoReportRecord[]>> {
  const resultMap = new Map<string, WoReportRecord[]>();
  if (!isSupabaseConfigured || woIds.length === 0) return resultMap;
  const supabase = getSupabaseClient();
  if (!supabase) return resultMap;

  const tablesToTry = [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports];
  for (const table of tablesToTry) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .in('wo_id', woIds)
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingRelationError(error)) continue;
      return resultMap;
    }

    ((data ?? []) as Record<string, unknown>[]).forEach((raw, idx) => {
      const woId = pickStr(raw, ['wo_id']);
      if (!woId) return;
      const list = resultMap.get(woId) ?? [];
      list.push(mapReportRecord(raw, idx));
      resultMap.set(woId, list);
    });
    return resultMap;
  }

  return resultMap;
}

export async function fetchWoEvidenceWithUrls(woId: string): Promise<{
  evidence: EvidenceRecord[];
  signedUrlMap: Record<string, string | null>;
  error: string | null;
}> {
  const evRes = await fetchEvidenceForWo(woId);
  if (evRes.error) {
    return { evidence: [], signedUrlMap: {}, error: evRes.error };
  }

  const signedUrlMap: Record<string, string | null> = {};
  await Promise.all(
    evRes.items.map(async (item) => {
      if (item.storagePath) {
        signedUrlMap[item.id] = await getEvidenceSignedUrl(item.storagePath);
      } else {
        signedUrlMap[item.id] = null;
      }
    }),
  );

  return { evidence: evRes.items, signedUrlMap, error: null };
}

export async function fetchDispatchOutcomesByWoId(woId: string): Promise<{
  items: DispatchOutcomeRecord[];
  latest: DispatchOutcomeRecord | null;
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured || !woId) {
    return { items: [], latest: null, tableMissing: false, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], latest: null, tableMissing: false, error: 'Klien Supabase belum siap.' };
  }

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.woDispatchOutcomesTable)
    .select('id, wo_id, outcome, decided_by, decided_at, previous_outcome, verification_id, created_at')
    .eq('wo_id', woId)
    .order('decided_at', { ascending: false })
    .order('id', { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) {
      return { items: [], latest: null, tableMissing: true, error: null };
    }
    return { items: [], latest: null, tableMissing: false, error: error.message };
  }

  const items: DispatchOutcomeRecord[] = [];
  for (const raw of (data ?? []) as Array<Record<string, unknown>>) {
    const outcome = normalizeDispatchOutcome(pickStr(raw, ['outcome']));
    if (!outcome) continue;
    const prevOutcome = normalizeDispatchOutcome(pickNullableStr(raw, ['previous_outcome']));
    items.push({
      id: pickStr(raw, ['id']),
      woId: pickStr(raw, ['wo_id']) || woId,
      outcome,
      decidedBy: pickStr(raw, ['decided_by']),
      decidedAt: pickStr(raw, ['decided_at', 'created_at']),
      previousOutcome: prevOutcome,
      verificationId: pickNullableStr(raw, ['verification_id']),
      createdAt: pickStr(raw, ['created_at', 'decided_at']),
    });
  }

  return { items, latest: items[0] ?? null, tableMissing: false, error: null };
}

export async function fetchWoVerificationBundle(woId: string): Promise<{
  evidence: EvidenceRecord[];
  signedUrlMap: Record<string, string | null>;
  reports: WoReportRecord[];
  verifications: VerificationRecord[];
  dispatchOutcomes: DispatchOutcomeRecord[];
  latestDispatchOutcome: DispatchOutcomeRecord | null;
  dispatchOutcomesTableMissing: boolean;
  signatureUrl: string | null;
  error: string | null;
  verificationsTableMissing: boolean;
}> {
  const [evBundle, reportsMap, verRes, outcomeRes] = await Promise.all([
    fetchWoEvidenceWithUrls(woId),
    fetchReportsByWoIds([woId]),
    fetchVerificationsByWoId(woId),
    fetchDispatchOutcomesByWoId(woId),
  ]);

  const reports = reportsMap.get(woId) ?? [];
  let signatureUrl: string | null = null;
  for (const rep of reports) {
    const raw = rep.raw ?? {};
    const extra = raw.extra && typeof raw.extra === 'object' ? (raw.extra as Record<string, unknown>) : raw;
    const sigPath = pickStr(extra, ['signature_path', 'signature_url']);
    if (sigPath) {
      signatureUrl = await getEvidenceSignedUrl(sigPath);
      break;
    }
  }

  return {
    evidence: evBundle.evidence,
    signedUrlMap: evBundle.signedUrlMap,
    reports,
    verifications: verRes.items,
    dispatchOutcomes: outcomeRes.items,
    latestDispatchOutcome: outcomeRes.latest,
    dispatchOutcomesTableMissing: outcomeRes.tableMissing,
    signatureUrl,
    error: evBundle.error || verRes.error || outcomeRes.error,
    verificationsTableMissing: verRes.tableMissing,
  };
}

export async function fetchVerificationsByWoId(woId: string): Promise<{
  items: VerificationRecord[];
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], tableMissing: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], tableMissing: false, error: 'Klien Supabase belum siap.' };
  }

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.verificationsTable)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) {
      return { items: [], tableMissing: true, error: null };
    }
    return { items: [], tableMissing: false, error: error.message };
  }

  const rows = (data ?? []) as Record<string, unknown>[];
  const verifierIds = Array.from(
    new Set(
      rows
        .map((r) => pickNullableStr(r, ['verified_by', 'dispatch_id', 'actor_id', 'created_by']))
        .filter((v): v is string => Boolean(v)),
    ),
  );
  const nameMap = await fetchProfileNameMap(verifierIds);

  const items: VerificationRecord[] = rows.map((raw, idx) => {
    const verifiedBy = pickNullableStr(raw, ['verified_by', 'dispatch_id', 'actor_id', 'created_by']);
    return {
      id: pickStr(raw, ['id']) || `ver-${idx}`,
      woId: pickStr(raw, ['wo_id']) || woId,
      reportId: pickNullableStr(raw, ['report_id']),
      decision: normalizeDecision(pickStr(raw, ['decision', 'action', 'status', 'verdict'])),
      resultStatus: pickStr(raw, ['result_status', 'final_status', 'result', 'outcome']),
      note: pickStr(raw, ['note', 'notes', 'comment', 'reason']),
      checklist: mapChecklist(raw.checklist ?? raw.qc_checklist),
      verifiedBy,
      verifiedByName:
        pickStr(raw, ['verified_by_name', 'dispatch_name', 'actor_name']) ||
        (verifiedBy ? nameMap.get(verifiedBy) || verifiedBy.slice(0, 8) : 'Dispatch'),
      createdAt: pickNullableStr(raw, ['created_at', 'verified_at']),
      raw,
    };
  });

  return { items, tableMissing: false, error: null };
}

async function fetchProfileNameMap(userIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isSupabaseConfigured || userIds.length === 0) return map;
  const supabase = getSupabaseClient();
  if (!supabase) return map;

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.profilesTable)
    .select('id, full_name, email')
    .in('id', userIds);

  if (error || !data) return map;
  for (const row of data as Array<Record<string, unknown>>) {
    const id = pickStr(row, ['id']);
    if (!id) continue;
    const display = pickStr(row, ['full_name', 'email']);
    if (display) map.set(id, display);
  }
  return map;
}

export async function submitVerificationRpc(params: {
  reportId: string | null | undefined;
  decision: VerificationDecision;
  note: string;
  dispatchOutcome?: DispatchOutcome | null;
  qcChecklistComplete?: boolean;
}): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Klien Supabase belum siap.' };
  }
  const reportId = params.reportId?.trim() ?? '';
  if (!reportId) {
    return { ok: false, error: 'ID laporan tidak ditemukan. Verifikasi tidak dapat disimpan.' };
  }
  const noteTrimmed = params.note.trim();
  if (params.decision === 'approve' && !noteTrimmed) {
    return { ok: false, error: 'Remarks wajib diisi.' };
  }
  if (params.decision === 'revision' && !noteTrimmed) {
    return { ok: false, error: 'Catatan wajib diisi saat memilih Revisi.' };
  }

  let validatedOutcome: DispatchOutcome | null = null;
  if (params.decision === 'approve') {
    if (!params.qcChecklistComplete) {
      return {
        ok: false,
        error: 'Lengkapi seluruh item checklist QC sebelum menyimpan keputusan Approve.',
      };
    }
    validatedOutcome = normalizeDispatchOutcome(params.dispatchOutcome ?? null);
    if (!validatedOutcome) {
      return {
        ok: false,
        error: 'Pilih Status WO Baru (Done, Pending, Cancelled, atau Reschedule).',
      };
    }
  }

  const rpcName = SCHEMA_MAPPING.rpcs.verifyReport;
  const payload: Record<string, unknown> = {
    p_report: reportId,
    p_decision: params.decision,
    p_note: noteTrimmed,
    p_dispatch_outcome: validatedOutcome,
    p_qc_checklist_complete: params.decision === 'approve' ? Boolean(params.qcChecklistComplete) : false,
  };

  const { error } = await supabase.rpc(rpcName, payload);

  if (error) {
    return { ok: false, error: error.message };
  }

  emitVerificationRefresh();
  return { ok: true, error: null };
}

// ---------- Dispatch Report (verifications + reports + work_orders) ----------

export async function fetchDispatchReportRows(filter: Pick<DispatchReportFilter, 'dateFrom' | 'dateTo'>): Promise<{
  rows: DispatchReportRow[];
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error';
  message: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { rows: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const fromIso = filter.dateFrom ? `${filter.dateFrom}T00:00:00+07:00` : '';
  const toIso = filter.dateTo ? `${filter.dateTo}T23:59:59.999+07:00` : '';

  let query = supabase
    .from(SCHEMA_MAPPING.verificationsTable)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1000);

  if (fromIso) query = query.gte('created_at', fromIso);
  if (toIso) query = query.lte('created_at', toIso);

  const { data, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) {
      return {
        rows: [],
        state: 'table_missing',
        message: `Tabel "${SCHEMA_MAPPING.verificationsTable}" belum tersedia di Supabase.`,
      };
    }
    return { rows: [], state: 'error', message: `Gagal memuat laporan dispatch: ${error.message}` };
  }

  const rawRows = (data ?? []) as Record<string, unknown>[];
  if (rawRows.length === 0) {
    return { rows: [], state: 'ready', message: null };
  }

  const woIds = Array.from(
    new Set(rawRows.map((r) => pickStr(r, ['wo_id'])).filter(Boolean)),
  );
  const reportIds = Array.from(
    new Set(rawRows.map((r) => pickStr(r, ['report_id'])).filter(Boolean)),
  );
  const dispatchIds = Array.from(
    new Set(
      rawRows
        .map((r) => pickStr(r, ['verified_by', 'dispatch_id', 'actor_id', 'created_by']))
        .filter(Boolean),
    ),
  );

  const [woRes, reportsMap, dispatchNameMap] = await Promise.all([
    fetchWorkOrderRawRowsByIdsChunked(woIds, '*'),
    fetchReportsByWoIds(woIds),
    fetchProfileNameMap(dispatchIds),
  ]);

  if (woRes.error) {
    return { rows: [], state: 'error', message: woRes.error };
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
    for (const rep of list) {
      reportById.set(rep.id, rep);
    }
  }
  // Jika ada report_id spesifik di verifications yang belum ada di map
  const missingReportIds = reportIds.filter((id) => !reportById.has(id));
  if (missingReportIds.length > 0) {
    for (const tbl of [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports]) {
      const { data: extraReps, error: extraErr } = await supabase
        .from(tbl)
        .select('*')
        .in('id', missingReportIds);
      if (!extraErr && extraReps) {
        (extraReps as Record<string, unknown>[]).forEach((r, idx) => {
          const rep = mapReportRecord(r, idx);
          reportById.set(rep.id, rep);
        });
        break;
      }
    }
  }

  const rows: DispatchReportRow[] = rawRows.map((raw, idx) => {
    const woId = pickStr(raw, ['wo_id']);
    const reportId = pickNullableStr(raw, ['report_id']);
    const wo = woId ? (woMap.get(woId) ?? null) : null;
    const reportsForWo = woId ? (reportsMap.get(woId) ?? []) : [];
    const matchedReport =
      (reportId ? reportById.get(reportId) : null) ??
      reportsForWo[0] ??
      null;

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
      installer: wo?.installer || matchedReport?.author || pickStr(raw, ['installer_name', 'installer']) || '—',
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

  return { rows, state: 'ready', message: relationError };
}

export function getDefaultDispatchReportFilter(): DispatchReportFilter {
  const today = getTodayIsoWIB();
  return {
    dateFrom: today,
    dateTo: today,
    contractor: '',
    area: '',
    installer: '',
    dispatch: '',
    decision: 'all',
    search: '',
  };
}

export function exportDispatchReportToExcel(rows: DispatchReportRow[]): void {
  const headers = [
    'Waktu Verifikasi',
    'Nomor WO',
    'Pelanggan',
    'Kontraktor',
    'Area',
    'Installer',
    'Hasil Laporan',
    'Keputusan',
    'Catatan',
    'Nama Dispatch',
  ];

  const data = rows.map((row) => ({
    'Waktu Verifikasi': formatDateTimeWIB(row.verifiedAt),
    'Nomor WO': row.woNumber,
    Pelanggan: row.customerName,
    Kontraktor: row.contractor,
    Area: row.area,
    Installer: row.installer,
    'Hasil Laporan': row.reportResult,
    Keputusan: row.decision === 'approve' ? 'Approve' : 'Revision',
    Catatan: row.note || '',
    'Nama Dispatch': row.dispatchName,
  }));

  const worksheet =
    data.length > 0
      ? XLSX.utils.json_to_sheet(data, { header: headers })
      : XLSX.utils.aoa_to_sheet([headers]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Laporan Dispatch');
  XLSX.writeFile(workbook, `MoraJaws_LaporanDispatch_${getFilenameStampWIB()}.xlsx`);
}
