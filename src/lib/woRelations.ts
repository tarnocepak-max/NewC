import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import type { WorkOrderRow } from '../types/app';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_CHUNK_SIZE = 200;
const CACHE_TTL_MS = 60_000;

interface TimedCache<T> {
  value: T;
  expiresAt: number;
}

export interface WoRelationLookupMaps {
  contractorNames: Map<string, string>;
  profileNames: Map<string, string>;
}

export interface RelationFilterResolution {
  ids: string[];
  unmatched: boolean;
  error: string | null;
}

export interface SearchRelationMatches {
  contractorIds: string[];
  installerIds: string[];
  error: string | null;
}

let contractorAllCache: TimedCache<Array<{ id: string; name: string }>> | null = null;
let installerAllCache: TimedCache<Array<{ id: string; fullName: string; email: string }>> | null = null;

export function clearWoRelationsCache(): void {
  contractorAllCache = null;
  installerAllCache = null;
}

export function isUuidLike(value: string | null | undefined): boolean {
  if (!value) return false;
  return UUID_RE.test(value.trim());
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function extractEmbeddedName(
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

export function applyWoRelationNames(
  rows: WorkOrderRow[],
  lookups: WoRelationLookupMaps,
): WorkOrderRow[] {
  if (rows.length === 0) return rows;
  return rows.map((row) => {
    const contractorId = row.contractorId?.trim() || null;
    const installerId = row.installerId?.trim() || null;

    const resolvedContractor =
      (contractorId ? lookups.contractorNames.get(contractorId) : undefined) ||
      (row.raw ? extractEmbeddedName(row.raw, 'contractors', ['name']) : '') ||
      (row.raw ? extractEmbeddedName(row.raw, 'contractor_rel', ['name']) : '') ||
      row.contractor.trim() ||
      '';

    const resolvedInstaller =
      (installerId ? lookups.profileNames.get(installerId) : undefined) ||
      (row.raw ? extractEmbeddedName(row.raw, 'profiles', ['full_name', 'email']) : '') ||
      (row.raw ? extractEmbeddedName(row.raw, 'installer_profile', ['full_name', 'email']) : '') ||
      row.installer.trim() ||
      '';

    return {
      ...row,
      contractorId,
      contractor: resolvedContractor,
      installerId,
      installer: resolvedInstaller,
    };
  });
}

export async function fetchAllContractorsDirectory(): Promise<{
  items: Array<{ id: string; name: string }>;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], error: 'Supabase belum dikonfigurasi.' };
  }
  if (contractorAllCache && Date.now() < contractorAllCache.expiresAt) {
    return { items: contractorAllCache.value, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], error: 'Klien Supabase belum siap.' };
  }

  const pageSize = 1000;
  let offset = 0;
  const collected: Array<{ id: string; name: string }> = [];

  while (true) {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.contractorsTable)
      .select('id, name')
      .order('name', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      return { items: [], error: `Gagal memuat daftar kontraktor: ${error.message}` };
    }

    const batch = (data ?? []) as Array<{ id?: unknown; name?: unknown }>;
    for (const row of batch) {
      const id = typeof row.id === 'string' ? row.id.trim() : row.id ? String(row.id).trim() : '';
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      if (id) collected.push({ id, name: name || id });
    }
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  contractorAllCache = { value: collected, expiresAt: Date.now() + CACHE_TTL_MS };
  return { items: collected, error: null };
}

export async function fetchAllInstallerProfilesDirectory(): Promise<{
  items: Array<{ id: string; fullName: string; email: string }>;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], error: 'Supabase belum dikonfigurasi.' };
  }
  if (installerAllCache && Date.now() < installerAllCache.expiresAt) {
    return { items: installerAllCache.value, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], error: 'Klien Supabase belum siap.' };
  }

  const pageSize = 1000;
  let offset = 0;
  const collected: Array<{ id: string; fullName: string; email: string }> = [];

  while (true) {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(
        `${SCHEMA_MAPPING.profileIdColumn}, ${SCHEMA_MAPPING.profileNameColumn}, ${SCHEMA_MAPPING.profileEmailColumn}`,
      )
      .eq(SCHEMA_MAPPING.profileRoleColumn, 'installer')
      .order(SCHEMA_MAPPING.profileNameColumn, { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      return { items: [], error: `Gagal memuat daftar installer: ${error.message}` };
    }

    const batch = ((data ?? []) as unknown) as Array<Record<string, unknown>>;
    for (const row of batch) {
      const id = String(row[SCHEMA_MAPPING.profileIdColumn] ?? '').trim();
      const fullName = String(row[SCHEMA_MAPPING.profileNameColumn] ?? '').trim();
      const email = String(row[SCHEMA_MAPPING.profileEmailColumn] ?? '').trim();
      if (id) collected.push({ id, fullName, email });
    }
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  installerAllCache = { value: collected, expiresAt: Date.now() + CACHE_TTL_MS };
  return { items: collected, error: null };
}

export async function fetchContractorNameMapByIds(
  ids: Array<string | null | undefined>,
): Promise<{ map: Map<string, string>; error: string | null }> {
  const map = new Map<string, string>();
  const uniqueIds = uniqueNonEmpty(ids);
  if (uniqueIds.length === 0 || !isSupabaseConfigured) {
    return { map, error: null };
  }

  if (contractorAllCache && Date.now() < contractorAllCache.expiresAt) {
    for (const item of contractorAllCache.value) {
      map.set(item.id, item.name);
    }
  }

  const missing = uniqueIds.filter((id) => !map.has(id));
  if (missing.length === 0) return { map, error: null };

  const supabase = getSupabaseClient();
  if (!supabase) return { map, error: 'Klien Supabase belum siap.' };

  for (let i = 0; i < missing.length; i += ID_CHUNK_SIZE) {
    const chunk = missing.slice(i, i + ID_CHUNK_SIZE);
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.contractorsTable)
      .select('id, name')
      .in('id', chunk);

    if (error) {
      return { map, error: `Gagal memuat relasi kontraktor: ${error.message}` };
    }

    for (const row of (data ?? []) as Array<{ id?: unknown; name?: unknown }>) {
      const id = row.id ? String(row.id).trim() : '';
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      if (id && name) map.set(id, name);
    }
  }

  return { map, error: null };
}

export async function fetchProfileDisplayNameMapByIds(
  ids: Array<string | null | undefined>,
): Promise<{ map: Map<string, string>; error: string | null }> {
  const map = new Map<string, string>();
  const uniqueIds = uniqueNonEmpty(ids);
  if (uniqueIds.length === 0 || !isSupabaseConfigured) {
    return { map, error: null };
  }

  if (installerAllCache && Date.now() < installerAllCache.expiresAt) {
    for (const item of installerAllCache.value) {
      const display = item.fullName || item.email;
      if (display) map.set(item.id, display);
    }
  }

  const missing = uniqueIds.filter((id) => !map.has(id));
  if (missing.length === 0) return { map, error: null };

  const supabase = getSupabaseClient();
  if (!supabase) return { map, error: 'Klien Supabase belum siap.' };

  for (let i = 0; i < missing.length; i += ID_CHUNK_SIZE) {
    const chunk = missing.slice(i, i + ID_CHUNK_SIZE);
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(
        `${SCHEMA_MAPPING.profileIdColumn}, ${SCHEMA_MAPPING.profileNameColumn}, ${SCHEMA_MAPPING.profileEmailColumn}`,
      )
      .in(SCHEMA_MAPPING.profileIdColumn, chunk);

    if (error) {
      return { map, error: `Gagal memuat relasi installer: ${error.message}` };
    }

    for (const row of ((data ?? []) as unknown) as Array<Record<string, unknown>>) {
      const id = String(row[SCHEMA_MAPPING.profileIdColumn] ?? '').trim();
      const fullName = String(row[SCHEMA_MAPPING.profileNameColumn] ?? '').trim();
      const email = String(row[SCHEMA_MAPPING.profileEmailColumn] ?? '').trim();
      const display = fullName || email;
      if (id && display) map.set(id, display);
    }
  }

  return { map, error: null };
}

export async function hydrateWorkOrderRows(
  rows: WorkOrderRow[],
): Promise<{ rows: WorkOrderRow[]; error: string | null }> {
  if (rows.length === 0) return { rows, error: null };

  const contractorIds = uniqueNonEmpty(rows.map((r) => r.contractorId));
  const installerIds = uniqueNonEmpty(rows.map((r) => r.installerId));

  const [ctRes, pfRes] = await Promise.all([
    fetchContractorNameMapByIds(contractorIds),
    fetchProfileDisplayNameMapByIds(installerIds),
  ]);

  const error = ctRes.error || pfRes.error || null;
  return {
    rows: applyWoRelationNames(rows, {
      contractorNames: ctRes.map,
      profileNames: pfRes.map,
    }),
    error,
  };
}

export async function resolveContractorFilterIds(
  rawValue: string | null | undefined,
): Promise<RelationFilterResolution> {
  const value = (rawValue ?? '').trim();
  if (!value) return { ids: [], unmatched: false, error: null };
  if (isUuidLike(value)) return { ids: [value], unmatched: false, error: null };

  const dirRes = await fetchAllContractorsDirectory();
  if (dirRes.error) {
    return { ids: [], unmatched: false, error: dirRes.error };
  }

  const target = normalizeText(value);
  const matched = dirRes.items
    .filter((item) => item.id === value || normalizeText(item.name) === target)
    .map((item) => item.id);

  return {
    ids: uniqueNonEmpty(matched),
    unmatched: matched.length === 0,
    error: null,
  };
}

export async function resolveInstallerFilterIds(
  rawValue: string | null | undefined,
): Promise<RelationFilterResolution> {
  const value = (rawValue ?? '').trim();
  if (!value || value === '__EMPTY__') {
    return { ids: [], unmatched: false, error: null };
  }
  if (isUuidLike(value)) return { ids: [value], unmatched: false, error: null };

  const dirRes = await fetchAllInstallerProfilesDirectory();
  if (dirRes.error) {
    return { ids: [], unmatched: false, error: dirRes.error };
  }

  const target = normalizeText(value);
  const matched = dirRes.items
    .filter(
      (item) =>
        item.id === value ||
        normalizeText(item.fullName) === target ||
        normalizeText(item.email) === target,
    )
    .map((item) => item.id);

  return {
    ids: uniqueNonEmpty(matched),
    unmatched: matched.length === 0,
    error: null,
  };
}

export async function findRelationIdsForSearch(
  rawTerm: string | null | undefined,
): Promise<SearchRelationMatches> {
  const clean = (rawTerm ?? '').trim().replace(/[,%()*\\]/g, '');
  if (!clean || !isSupabaseConfigured) {
    return { contractorIds: [], installerIds: [], error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { contractorIds: [], installerIds: [], error: 'Klien Supabase belum siap.' };
  }

  const pageSize = 500;
  const maxMatches = 2000;

  const fetchMatchingContractors = async (): Promise<{ ids: string[]; error: string | null }> => {
    const collected: string[] = [];
    let offset = 0;
    while (collected.length < maxMatches) {
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.contractorsTable)
        .select('id')
        .ilike('name', `%${clean}%`)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        return { ids: [], error: `Gagal mencari relasi kontraktor: ${error.message}` };
      }

      const batch = (data ?? []) as Array<{ id?: unknown }>;
      for (const r of batch) {
        if (r.id) collected.push(String(r.id));
      }
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
    return { ids: uniqueNonEmpty(collected), error: null };
  };

  const fetchMatchingProfiles = async (): Promise<{ ids: string[]; error: string | null }> => {
    const collected: string[] = [];
    let offset = 0;
    while (collected.length < maxMatches) {
      const { data, error } = await supabase
        .from(SCHEMA_MAPPING.profilesTable)
        .select(SCHEMA_MAPPING.profileIdColumn)
        .or(
          `${SCHEMA_MAPPING.profileNameColumn}.ilike.%${clean}%,${SCHEMA_MAPPING.profileEmailColumn}.ilike.%${clean}%`,
        )
        .order(SCHEMA_MAPPING.profileIdColumn, { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        return { ids: [], error: `Gagal mencari relasi installer: ${error.message}` };
      }

      const batch = ((data ?? []) as unknown) as Array<Record<string, unknown>>;
      for (const r of batch) {
        collected.push(String(r[SCHEMA_MAPPING.profileIdColumn] ?? ''));
      }
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
    return { ids: uniqueNonEmpty(collected), error: null };
  };

  const [ctRes, pfRes] = await Promise.all([
    fetchMatchingContractors(),
    fetchMatchingProfiles(),
  ]);

  return {
    contractorIds: ctRes.ids,
    installerIds: pfRes.ids,
    error: ctRes.error || pfRes.error || null,
  };
}

export async function fetchWorkOrderRawRowsByIdsChunked(
  ids: Array<string | null | undefined>,
  selectCols = '*',
): Promise<{ rows: Record<string, unknown>[]; error: string | null }> {
  const uniqueIds = uniqueNonEmpty(ids);
  if (uniqueIds.length === 0 || !isSupabaseConfigured) {
    return { rows: [], error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { rows: [], error: 'Klien Supabase belum siap.' };
  }

  const collected: Record<string, unknown>[] = [];
  for (let i = 0; i < uniqueIds.length; i += ID_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + ID_CHUNK_SIZE);
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.workOrdersTable)
      .select(selectCols)
      .in(SCHEMA_MAPPING.woColumns.id, chunk);

    if (error) {
      return {
        rows: [],
        error: `Gagal memuat relasi Work Order: ${error.message}`,
      };
    }

    for (const row of ((data ?? []) as unknown) as Record<string, unknown>[]) {
      collected.push(row);
    }
  }

  return { rows: collected, error: null };
}

export function applyIdListFilter<
  T extends {
    eq: (col: string, val: string) => T;
    in: (col: string, vals: readonly string[]) => T;
  },
>(query: T, column: string, ids: string[]): T {
  if (ids.length === 1) return query.eq(column, ids[0]);
  if (ids.length > 1) return query.in(column, ids);
  return query;
}
