import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING, isWorkOrderSchemaReady } from './schema';
import { mapWorkOrderRow } from './workOrders';
import { hydrateWorkOrderRows } from './woRelations';
import type { WorkOrderRow } from '../types/app';

export interface GlobalWoSearchItem {
  id: string;
  woNumber: string;
  customerId: string;
  status: string;
  scheduledAt: string | null;
}

export interface GlobalWoSearchResult {
  items: GlobalWoSearchItem[];
  error: string | null;
  aborted?: boolean;
}

export const GLOBAL_WO_SEARCH_LIMIT = 8;

/**
 * Membersihkan delimiter filter PostgREST agar input tidak memperluas klausa `.or(...)`.
 */
export function sanitizeStrictWoSearchTerm(raw: string): string {
  return raw.trim().replace(/[,%()*\\]/g, '').trim();
}

/**
 * Pencarian global Top Bar yang dibatasi ketat HANYA pada:
 * 1. wo_number (SCHEMA_MAPPING.woColumns.ticketCode)
 * 2. customer_id (SCHEMA_MAPPING.woColumns.customerId)
 *
 * Menggunakan klien Supabase terautentikasi existing sehingga seluruh kebijakan RLS
 * berdasarkan role pengguna (superadmin, dispatch, leader via leader_scopes, installer
 * via installer_id) tetap berlaku penuh tanpa memperluas scope.
 */
export async function searchWorkOrdersStrict(
  rawQuery: string,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<GlobalWoSearchResult> {
  const clean = sanitizeStrictWoSearchTerm(rawQuery);
  if (!clean) {
    return { items: [], error: null };
  }

  if (!isSupabaseConfigured) {
    return {
      items: [],
      error: 'Supabase belum dikonfigurasi.',
    };
  }

  if (!isWorkOrderSchemaReady || !SCHEMA_MAPPING.workOrdersTable) {
    return {
      items: [],
      error: 'Skema Work Order belum siap.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      items: [],
      error: 'Klien Supabase belum siap.',
    };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const maxItems = Math.max(1, Math.min(options?.limit ?? GLOBAL_WO_SEARCH_LIMIT, 20));
  const selectCols = [
    cols.id,
    cols.ticketCode,
    cols.customerId,
    cols.status,
    cols.scheduledAt,
  ].join(', ');

  // Pencarian ketat hanya dua kolom otoritatif: wo_number dan customer_id.
  const orFilter = `${cols.ticketCode}.ilike.%${clean}%,${cols.customerId}.ilike.%${clean}%`;

  let query = supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select(selectCols)
    .or(orFilter)
    .order(cols.updatedAt, { ascending: false, nullsFirst: false })
    .order(cols.id, { ascending: true })
    .limit(maxItems);

  if (options?.signal) {
    query = query.abortSignal(options.signal);
  }

  const { data, error } = await query;

  if (options?.signal?.aborted) {
    return { items: [], error: null, aborted: true };
  }

  if (error) {
    if (error.message && /abort/i.test(error.message)) {
      return { items: [], error: null, aborted: true };
    }
    return {
      items: [],
      error: `Gagal mencari Work Order: ${error.message}`,
    };
  }

  const seen = new Set<string>();
  const items: GlobalWoSearchItem[] = [];
  const rows = ((data ?? []) as unknown) as Array<Record<string, unknown>>;

  for (const row of rows) {
    const idRaw = row[cols.id];
    const id = idRaw === null || idRaw === undefined ? '' : String(idRaw).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const woRaw = row[cols.ticketCode];
    const cidRaw = row[cols.customerId];
    const statusRaw = row[cols.status];
    const schedRaw = row[cols.scheduledAt];

    items.push({
      id,
      woNumber: woRaw === null || woRaw === undefined || String(woRaw).trim() === ''
        ? id
        : String(woRaw).trim(),
      customerId: cidRaw === null || cidRaw === undefined ? '' : String(cidRaw).trim(),
      status: statusRaw === null || statusRaw === undefined ? '' : String(statusRaw).trim(),
      scheduledAt:
        schedRaw === null || schedRaw === undefined || String(schedRaw).trim() === ''
          ? null
          : String(schedRaw),
    });
  }

  return { items, error: null };
}

/**
 * Memuat detail lengkap satu Work Order berdasarkan ID menggunakan klien terautentikasi
 * dan RLS existing untuk ditampilkan di WorkOrderSidePanel tanpa menambah route baru.
 */
export async function fetchAuthorizedWorkOrderById(
  woId: string,
): Promise<{ row: WorkOrderRow | null; error: string | null }> {
  const cleanId = woId.trim();
  if (!cleanId) {
    return { row: null, error: 'ID Work Order tidak valid.' };
  }

  if (!isSupabaseConfigured || !isWorkOrderSchemaReady || !SCHEMA_MAPPING.workOrdersTable) {
    return { row: null, error: 'Koneksi Work Order belum tersedia.' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { row: null, error: 'Klien Supabase belum siap.' };
  }

  const cols = SCHEMA_MAPPING.woColumns;
  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*')
    .eq(cols.id, cleanId)
    .maybeSingle();

  if (error) {
    return { row: null, error: `Gagal memuat detail Work Order: ${error.message}` };
  }

  if (!data) {
    return {
      row: null,
      error: 'Work Order tidak ditemukan atau di luar cakupan akses Anda.',
    };
  }

  const mapped = mapWorkOrderRow(data as Record<string, unknown>);
  const hydrated = await hydrateWorkOrderRows([mapped]);
  return {
    row: hydrated.rows[0] ?? mapped,
    error: hydrated.error,
  };
}
