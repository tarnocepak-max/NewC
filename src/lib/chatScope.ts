import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { mapWorkOrderRow } from './workOrders';
import { hydrateWorkOrderRows } from './woRelations';
import { normalizeContractorName } from './leaderOps';
import type { UserProfile, WorkOrderRow } from '../types/app';

export const UNKNOWN_SENDER_LABEL = 'Pengguna tidak dikenal';
export const MAX_CHAT_MESSAGE_LENGTH = 4000;

export interface SenderProfileSummary {
  fullName: string | null;
  role: string;
}

export function canUserSendChatMessage(user: UserProfile | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'superadmin' || user.role === 'dispatch' || user.role === 'installer';
}

export function isWorkOrderInChatScope(
  order: WorkOrderRow | null | undefined,
  user: UserProfile | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role === 'superadmin' || user.role === 'dispatch') return true;
  if (!order) return false;

  if (user.role === 'leader') {
    const scopes = user.leaderScopes ?? [];
    if (scopes.length === 0) return false;
    const orderContractorId = (order.contractorId ?? '').trim().toLowerCase();
    const orderContractor = normalizeContractorName(order.contractor);
    const orderArea = order.area.trim().toLowerCase();
    if (!orderContractorId && !orderContractor) return false;

    return scopes.some((scope) => {
      const scopeContractorId = scope.contractorId.trim().toLowerCase();
      const scopeContractorName = normalizeContractorName(scope.contractorName);
      const contractorOk =
        (Boolean(orderContractorId) && orderContractorId === scopeContractorId) ||
        (Boolean(orderContractor) && orderContractor === scopeContractorId) ||
        Boolean(scopeContractorName && orderContractor && orderContractor === scopeContractorName);
      const scopeArea = scope.area.trim().toLowerCase();
      const areaOk = !scopeArea || scopeArea === '*' || (Boolean(orderArea) && orderArea === scopeArea);
      return contractorOk && areaOk;
    });
  }

  if (user.role === 'installer') {
    const installerId = order.installerId?.trim();
    if (installerId) {
      return installerId === user.id;
    }
    const installerText = order.installer.trim().toLowerCase();
    if (!installerText) return false;
    if (installerText === user.id.toLowerCase()) return true;
    if (user.email && installerText === user.email.trim().toLowerCase()) return true;
    if (user.fullName && installerText === user.fullName.trim().toLowerCase()) return true;
    return false;
  }

  return false;
}

export async function fetchWorkOrderForChat(
  woId: string,
  currentUser: UserProfile | null,
): Promise<{ workOrder: WorkOrderRow | null; allowed: boolean; error: string | null }> {
  if (!woId) return { workOrder: null, allowed: false, error: 'ID Work Order tidak valid.' };
  if (!isSupabaseConfigured) {
    return { workOrder: null, allowed: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { workOrder: null, allowed: false, error: 'Klien Supabase belum siap.' };
  }

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select('*')
    .eq('id', woId)
    .maybeSingle();

  if (error) return { workOrder: null, allowed: false, error: error.message };

  if (!data) {
    return {
      workOrder: null,
      allowed: currentUser?.role === 'superadmin' || currentUser?.role === 'dispatch',
      error: null,
    };
  }

  const hydrated = await hydrateWorkOrderRows([mapWorkOrderRow(data as Record<string, unknown>)]);
  const mapped = hydrated.rows[0];
  if (!isWorkOrderInChatScope(mapped, currentUser)) {
    return {
      workOrder: null,
      allowed: false,
      error: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
    };
  }

  return { workOrder: mapped, allowed: true, error: null };
}

export function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
  columnName?: string,
): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  const col = columnName?.toLowerCase();
  if (code === '42703' || code === 'PGRST204') {
    return col ? msg.includes(col) : true;
  }
  return (
    msg.includes('column') &&
    (!col || msg.includes(col)) &&
    (msg.includes('does not exist') || msg.includes('could not find'))
  );
}

export function pickStr(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = raw[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export function pickNullableStr(raw: Record<string, unknown>, keys: string[]): string | null {
  const val = pickStr(raw, keys);
  return val || null;
}

export async function fetchSenderProfilesMap(
  senderIds: Array<string | null | undefined>,
): Promise<Map<string, SenderProfileSummary>> {
  const map = new Map<string, SenderProfileSummary>();
  if (!isSupabaseConfigured) return map;

  const uniqueIds = Array.from(
    new Set(senderIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean)),
  );
  if (uniqueIds.length === 0) return map;

  const supabase = getSupabaseClient();
  if (!supabase) return map;

  try {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select('id, full_name, role')
      .in('id', uniqueIds);

    if (error || !data) return map;

    for (const raw of data as Record<string, unknown>[]) {
      const id = pickStr(raw, ['id']);
      if (!id) continue;
      map.set(id, {
        fullName: pickNullableStr(raw, ['full_name']),
        role: pickStr(raw, ['role']).toLowerCase(),
      });
    }
  } catch {
    // Fallback aman bila profil tidak dapat diakses tanpa menggagalkan pemuatan pesan
  }

  return map;
}
