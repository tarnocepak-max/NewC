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
import { fetchEvidenceForWo, getEvidenceSignedUrl } from './installerOps';
import { WAITING_VERIFICATION_STATUSES } from './woStatus';
import type {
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
  statusKey: string;
  label: string;
} {
  const low = (reportResult ?? '').trim().toLowerCase();
  if (low === 'pending') {
    return { statusKey: 'pending', label: 'Pending' };
  }
  if (low === 'reschedule' || low === 'rescheduled') {
    return { statusKey: 'rescheduled', label: 'Reschedule' };
  }
  if (low === 'cancel' || low === 'cancelled' || low === 'canceled' || low === 'batal') {
    return { statusKey: 'cancelled', label: 'Cancel / Batal' };
  }
  return { statusKey: 'approved', label: 'Done / Selesai' };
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
}

interface ResolvedVerificationWoFilters {
  contractorIds: string[];
  searchContractorIds: string[];
  searchInstallerIds: string[];
}

function applyVerificationWoFilters<
  T extends {
    in: (col: string, vals: readonly string[]) => T;
    eq: (col: string, val: string) => T;
    or: (expr: string) => T;
  },
>(
  query: T,
  params: Pick<VerificationQueueFilter, 'includeAllStatuses' | 'area' | 'search'>,
  resolved: ResolvedVerificationWoFilters,
): T {
  const cols = SCHEMA_MAPPING.woColumns;
  let next = query;

  if (!params.includeAllStatuses) {
    next = next.in(cols.status, WAITING_VERIFICATION_STATUSES);
  }
  if (resolved.contractorIds.length > 0) {
    next = applyIdListFilter(next, cols.contractorId, resolved.contractorIds);
  }
  if (params.area?.trim()) {
    next = next.eq(cols.area, params.area.trim());
  }
  if (params.search?.trim()) {
    const clean = params.search.trim().replace(/[,%()]/g, '');
    if (clean) {
      const orClauses = [
        `${cols.ticketCode}.ilike.%${clean}%`,
        `${cols.customerName}.ilike.%${clean}%`,
        `${cols.customerId}.ilike.%${clean}%`,
        `${cols.area}.ilike.%${clean}%`,
      ];
      if (resolved.searchContractorIds.length > 0) {
        orClauses.push(`${cols.contractorId}.in.(${resolved.searchContractorIds.join(',')})`);
      }
      if (resolved.searchInstallerIds.length > 0) {
        orClauses.push(`${cols.installerId}.in.(${resolved.searchInstallerIds.join(',')})`);
      }
      next = next.or(orClauses.join(','));
    }
  }
  return next;
}

function normalizeReportResultBucket(status: string | null | undefined): keyof Omit<VerificationSummaryCounts, 'total'> | null {
  const r = (status ?? '').trim().toLowerCase();
  if (r === 'done' || r === 'selesai') return 'done';
  if (r === 'pending') return 'pending';
  if (r === 'reschedule' || r === 'rescheduled') return 'reschedule';
  if (r === 'cancel' || r === 'cancelled' || r === 'batal') return 'cancel';
  return null;
}

async function fetchMatchingReportWoIdsByResult(resultFilter: string): Promise<string[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const target = resultFilter.trim().toLowerCase();
  if (!target) return [];

  const resultVariants: string[] =
    target === 'done'
      ? ['done', 'selesai']
      : target === 'reschedule'
        ? ['reschedule', 'rescheduled']
        : target === 'cancel'
          ? ['cancel', 'cancelled', 'batal']
          : [target];

  const tablesToTry = [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports];
  for (const table of tablesToTry) {
    const ids = new Set<string>();
    const pageSize = 1000;
    let offset = 0;
    let missing = false;

    while (true) {
      const { data, error } = await supabase
        .from(table)
        .select('wo_id, result, created_at')
        .in('result', resultVariants)
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) {
        if (isMissingRelationError(error)) {
          missing = true;
          break;
        }
        // Fallback tanpa filter result jika kolom bernama lain
        const fb = await supabase
          .from(table)
          .select('wo_id, created_at, status')
          .order('created_at', { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (fb.error) return [];
        const fbBatch = (fb.data ?? []) as Record<string, unknown>[];
        for (const raw of fbBatch) {
          const woId = pickStr(raw, ['wo_id']);
          const status = pickStr(raw, ['status']).toLowerCase();
          if (woId && resultVariants.includes(status)) ids.add(woId);
        }
        if (fbBatch.length < pageSize) break;
        offset += pageSize;
        continue;
      }

      const batch = (data ?? []) as Record<string, unknown>[];
      for (const raw of batch) {
        const woId = pickStr(raw, ['wo_id']);
        if (woId) ids.add(woId);
      }
      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    if (!missing) return Array.from(ids);
  }
  return [];
}

export async function fetchVerificationQueue(
  params?: VerificationQueueFilter,
): Promise<{
  items: VerificationQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: VerificationSummaryCounts;
  state: 'ready' | 'unconfigured' | 'error';
  message: string | null;
}> {
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.max(1, params?.pageSize ?? 25);
  const emptyCounts: VerificationSummaryCounts = {
    total: 0,
    done: 0,
    pending: 0,
    reschedule: 0,
    cancel: 0,
  };

  if (!isSupabaseConfigured) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      counts: emptyCounts,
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
      counts: emptyCounts,
      state: 'unconfigured',
      message: 'Klien Supabase belum siap.',
    };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Resolve relasi kontraktor/installer untuk filter dan pencarian berbasis ID
  const [ctRes, searchRelRes] = await Promise.all([
    resolveContractorFilterIds(params?.contractor),
    params?.search?.trim()
      ? findRelationIdsForSearch(params.search)
      : Promise.resolve({ contractorIds: [], installerIds: [], error: null }),
  ]);
  const filterRelErr = ctRes.error || searchRelRes.error || null;
  if (filterRelErr) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      counts: emptyCounts,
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
      counts: emptyCounts,
      state: 'ready',
      message: null,
    };
  }

  const resolvedWoFilters: ResolvedVerificationWoFilters = {
    contractorIds: ctRes.ids,
    searchContractorIds: searchRelRes.contractorIds,
    searchInstallerIds: searchRelRes.installerIds,
  };

  // Jika filter hasil laporan aktif, saring di server berdasarkan wo_id dari tabel reports
  let resultMatchedIds: string[] | null = null;
  if (params?.resultFilter?.trim()) {
    resultMatchedIds = await fetchMatchingReportWoIdsByResult(params.resultFilter);
    if (resultMatchedIds.length === 0) {
      return {
        items: [],
        total: 0,
        page,
        pageSize,
        counts: emptyCounts,
        state: 'ready',
        message: null,
      };
    }
  }

  let pageQuery = supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*', { count: 'exact' })
    .order(cols.updatedAt, { ascending: false, nullsFirst: false })
    .order(cols.id, { ascending: true });

  pageQuery = applyVerificationWoFilters(
    pageQuery,
    {
      includeAllStatuses: params?.includeAllStatuses,
      area: params?.area,
      search: params?.search,
    },
    resolvedWoFilters,
  );

  if (resultMatchedIds && resultMatchedIds.length > 0) {
    // Hindari URL terlalu panjang di PostgREST: gunakan chunk 300 bila banyak, atau langsung in()
    if (resultMatchedIds.length <= 300) {
      pageQuery = pageQuery.in(cols.id, resultMatchedIds);
    } else {
      const idSet = new Set(resultMatchedIds);
      const collected: Record<string, unknown>[] = [];
      let scanOffset = 0;
      const scanSize = 1000;
      while (true) {
        let scanQ = supabase
          .from(SCHEMA_MAPPING.workOrdersTable)
          .select('*')
          .order(cols.updatedAt, { ascending: false, nullsFirst: false })
          .order(cols.id, { ascending: true })
          .range(scanOffset, scanOffset + scanSize - 1);
        scanQ = applyVerificationWoFilters(
          scanQ,
          {
            includeAllStatuses: params?.includeAllStatuses,
            area: params?.area,
            search: params?.search,
          },
          resolvedWoFilters,
        );
        const scanRes = await scanQ;
        if (scanRes.error) {
          return {
            items: [],
            total: 0,
            page,
            pageSize,
            counts: emptyCounts,
            state: 'error',
            message: `Gagal memuat antrean verifikasi: ${scanRes.error.message}`,
          };
        }
        const batch = (scanRes.data ?? []) as Record<string, unknown>[];
        for (const r of batch) {
          const rid = pickStr(r, [cols.id]);
          if (rid && idSet.has(rid)) collected.push(r);
        }
        if (batch.length < scanSize) break;
        scanOffset += scanSize;
      }

      const pagedHydrated = await hydrateWorkOrderRows(
        collected.slice(from, to + 1).map((raw) => mapWorkOrderRow(raw)),
      );
      const pagedRows = pagedHydrated.rows;
      const pageWoIds = pagedRows.map((o) => o.id).filter(Boolean);
      const reportByWoId = new Map<string, WoReportRecord>();
      if (pageWoIds.length > 0) {
        const reportsMap = await fetchReportsByWoIds(pageWoIds);
        for (const [woId, list] of reportsMap.entries()) {
          if (list.length > 0) reportByWoId.set(woId, list[0]);
        }
      }
      const counts = await computeVerificationCountsServer(
        collected.map((r) => pickStr(r, [cols.id])).filter(Boolean),
      );
      return {
        items: pagedRows.map((order) => ({
          order,
          latestReport: reportByWoId.get(order.id) ?? null,
        })),
        total: collected.length,
        page,
        pageSize,
        counts,
        state: 'ready',
        message: pagedHydrated.error,
      };
    }
  }

  const { data, count, error } = await pageQuery.range(from, to);
  if (error) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      counts: emptyCounts,
      state: 'error',
      message: `Gagal memuat antrean verifikasi: ${error.message}`,
    };
  }

  const hydratedOrders = await hydrateWorkOrderRows(
    ((data ?? []) as Record<string, unknown>[]).map((raw) => mapWorkOrderRow(raw)),
  );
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

  // Hitung ringkasan total & hasil laporan di server untuk seluruh filter aktif
  const allFilteredIds: string[] = [];
  if ((count ?? 0) > 0) {
    const idPageSize = 1000;
    let idOffset = 0;
    while (true) {
      let idQuery = supabase
        .from(SCHEMA_MAPPING.workOrdersTable)
        .select(cols.id)
        .order(cols.id, { ascending: true })
        .range(idOffset, idOffset + idPageSize - 1);
      idQuery = applyVerificationWoFilters(
        idQuery,
        {
          includeAllStatuses: params?.includeAllStatuses,
          area: params?.area,
          search: params?.search,
        },
        resolvedWoFilters,
      );
      if (resultMatchedIds && resultMatchedIds.length > 0 && resultMatchedIds.length <= 300) {
        idQuery = idQuery.in(cols.id, resultMatchedIds);
      }
      const idRes = await idQuery;
      if (idRes.error) break;
      const batch = ((idRes.data ?? []) as unknown) as Array<Record<string, unknown>>;
      for (const r of batch) {
        const id = pickStr(r, [cols.id]);
        if (id) allFilteredIds.push(id);
      }
      if (batch.length < idPageSize) break;
      idOffset += idPageSize;
    }
  }

  const counts = await computeVerificationCountsServer(allFilteredIds, count ?? orders.length);

  const items: VerificationQueueItem[] = orders.map((order) => ({
    order,
    latestReport: reportByWoId.get(order.id) ?? null,
  }));

  return {
    items,
    total: count ?? orders.length,
    page,
    pageSize,
    counts,
    state: 'ready',
    message: hydratedOrders.error,
  };
}

async function computeVerificationCountsServer(
  woIds: string[],
  fallbackTotal?: number,
): Promise<VerificationSummaryCounts> {
  const counts: VerificationSummaryCounts = {
    total: fallbackTotal ?? woIds.length,
    done: 0,
    pending: 0,
    reschedule: 0,
    cancel: 0,
  };
  if (woIds.length === 0) return counts;

  const supabase = getSupabaseClient();
  if (!supabase) return counts;

  const latestByWo = new Map<string, string>();
  const tablesToTry = [SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports];
  for (const table of tablesToTry) {
    let missing = false;
    for (let i = 0; i < woIds.length; i += 200) {
      const chunk = woIds.slice(i, i + 200);
      const { data, error } = await supabase
        .from(table)
        .select('wo_id, result, created_at')
        .in('wo_id', chunk)
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingRelationError(error)) {
          missing = true;
          break;
        }
        return counts;
      }

      for (const raw of (data ?? []) as Record<string, unknown>[]) {
        const woId = pickStr(raw, ['wo_id']);
        if (!woId || latestByWo.has(woId)) continue;
        const status = pickStr(raw, ['result', 'status']);
        latestByWo.set(woId, status);
      }
    }
    if (!missing) break;
  }

  for (const status of latestByWo.values()) {
    const bucket = normalizeReportResultBucket(status);
    if (bucket) counts[bucket] += 1;
  }
  return counts;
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

export async function fetchWoVerificationBundle(woId: string): Promise<{
  evidence: EvidenceRecord[];
  signedUrlMap: Record<string, string | null>;
  reports: WoReportRecord[];
  verifications: VerificationRecord[];
  signatureUrl: string | null;
  error: string | null;
  verificationsTableMissing: boolean;
}> {
  const [evBundle, reportsMap, verRes] = await Promise.all([
    fetchWoEvidenceWithUrls(woId),
    fetchReportsByWoIds([woId]),
    fetchVerificationsByWoId(woId),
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
    signatureUrl,
    error: evBundle.error || verRes.error,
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
  if (params.decision === 'revision' && !noteTrimmed) {
    return { ok: false, error: 'Catatan wajib diisi saat memilih Revisi.' };
  }

  const rpcName = SCHEMA_MAPPING.rpcs.verifyReport;
  const { error } = await supabase.rpc(rpcName, {
    p_report: reportId,
    p_decision: params.decision,
    p_note: noteTrimmed,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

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
