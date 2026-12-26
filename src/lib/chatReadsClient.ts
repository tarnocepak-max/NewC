import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import {
  getNewerTimestamp,
  isMissingTableError,
  shouldAdvanceLastReadAt,
  type MessageReadRow,
} from './messageReads';
import { pickStr } from './chatScope';

const chatUnreadListeners = new Set<() => void>();

export function subscribeChatUnreadRefresh(listener: () => void): () => void {
  chatUnreadListeners.add(listener);
  return () => {
    chatUnreadListeners.delete(listener);
  };
}

export function notifyChatUnreadRefresh(): void {
  chatUnreadListeners.forEach((listener) => {
    listener();
  });
}

export interface MessageReadsFetchResult {
  byWoId: Map<string, MessageReadRow[]>;
  tableMissing: boolean;
  loadFailed: boolean;
  error: { code?: string; message: string } | null;
}

export async function fetchMessageReadsByWoIds(
  woIds: string[],
  options?: { userId?: string | null },
): Promise<MessageReadsFetchResult> {
  const byWoId = new Map<string, MessageReadRow[]>();
  const uniqueWoIds = Array.from(new Set(woIds.map((id) => id.trim()).filter(Boolean)));
  if (!isSupabaseConfigured || uniqueWoIds.length === 0) {
    return { byWoId, tableMissing: false, loadFailed: false, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { byWoId, tableMissing: false, loadFailed: false, error: null };
  }

  let query = supabase
    .from(SCHEMA_MAPPING.messageReadsTable)
    .select('wo_id, user_id, last_read_at')
    .in('wo_id', uniqueWoIds);

  if (options?.userId) {
    query = query.eq('user_id', options.userId);
  }

  const { data, error } = await query;

  if (error) {
    const errInfo = { code: error.code, message: error.message };
    console.error('[message_reads] fetch failed', errInfo);
    return {
      byWoId,
      tableMissing: isMissingTableError(error),
      loadFailed: true,
      error: errInfo,
    };
  }

  for (const raw of (data ?? []) as Record<string, unknown>[]) {
    const woId = pickStr(raw, ['wo_id']);
    const userId = pickStr(raw, ['user_id']);
    const lastReadAt = pickStr(raw, ['last_read_at']);
    if (!woId || !userId || !lastReadAt) continue;
    let list = byWoId.get(woId);
    if (!list) {
      list = [];
      byWoId.set(woId, list);
    }
    list.push({ woId, userId, lastReadAt });
  }

  return { byWoId, tableMissing: false, loadFailed: false, error: null };
}

export interface MarkWoReadResult {
  ok: boolean;
  advanced: boolean;
  lastReadAt: string | null;
  error: { code?: string; message: string } | null;
}

export async function markWoMessagesAsRead(
  woId: string,
  userId: string | null,
  latestCreatedAt: string | null,
  options?: { knownLastReadAt?: string | null },
): Promise<MarkWoReadResult> {
  const knownLastReadAt = options?.knownLastReadAt ?? null;
  if (!isSupabaseConfigured || !woId || !userId || !latestCreatedAt) {
    return { ok: true, advanced: false, lastReadAt: knownLastReadAt, error: null };
  }
  if (!shouldAdvanceLastReadAt(knownLastReadAt, latestCreatedAt)) {
    return { ok: true, advanced: false, lastReadAt: knownLastReadAt, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      advanced: false,
      lastReadAt: knownLastReadAt,
      error: { message: 'Klien Supabase belum siap.' },
    };
  }

  const { data: existingRow, error: readErr } = await supabase
    .from(SCHEMA_MAPPING.messageReadsTable)
    .select('last_read_at')
    .eq('wo_id', woId)
    .eq('user_id', userId)
    .maybeSingle();

  if (readErr) {
    const errInfo = { code: readErr.code, message: readErr.message };
    console.error('[message_reads] read check failed', errInfo);
    return { ok: false, advanced: false, lastReadAt: knownLastReadAt, error: errInfo };
  }

  const serverLastReadAt =
    existingRow && typeof (existingRow as Record<string, unknown>).last_read_at === 'string'
      ? ((existingRow as Record<string, unknown>).last_read_at as string)
      : null;

  if (serverLastReadAt && !shouldAdvanceLastReadAt(serverLastReadAt, latestCreatedAt)) {
    return { ok: true, advanced: false, lastReadAt: serverLastReadAt, error: null };
  }

  const baseline = getNewerTimestamp(knownLastReadAt, serverLastReadAt);

  const { error } = await supabase
    .from(SCHEMA_MAPPING.messageReadsTable)
    .upsert(
      {
        wo_id: woId,
        user_id: userId,
        last_read_at: latestCreatedAt,
      },
      { onConflict: 'wo_id,user_id' },
    );

  if (error) {
    const errInfo = { code: error.code, message: error.message };
    console.error('[message_reads] upsert failed', errInfo);
    return { ok: false, advanced: false, lastReadAt: baseline, error: errInfo };
  }

  notifyChatUnreadRefresh();
  return { ok: true, advanced: true, lastReadAt: latestCreatedAt, error: null };
}
