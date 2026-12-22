import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { mapWorkOrderRow } from './workOrders';
import type {
  ChatMessageItem,
  ConversationSummary,
  NotificationItem,
  UserProfile,
  WorkOrderRow,
} from '../types/app';

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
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

let cachedMessagesTable: string | null = null;

async function resolveMessagesTable(): Promise<string> {
  if (cachedMessagesTable) return cachedMessagesTable;
  if (!isSupabaseConfigured) return SCHEMA_MAPPING.detailTables.messages;
  const supabase = getSupabaseClient();
  if (!supabase) return SCHEMA_MAPPING.detailTables.messages;

  const candidates = [SCHEMA_MAPPING.detailTables.messages, 'messages'];
  for (const tbl of candidates) {
    const { error } = await supabase.from(tbl).select('id').limit(1);
    if (!error || !isMissingTableError(error)) {
      cachedMessagesTable = tbl;
      return tbl;
    }
  }
  return SCHEMA_MAPPING.detailTables.messages;
}

function mapRawMessage(
  raw: Record<string, unknown>,
  readByMap: Map<string, Set<string>>,
  currentUserId: string | null,
  idx = 0,
): ChatMessageItem {
  const id = pickStr(raw, ['id']) || `msg-${idx}`;
  const woId = pickStr(raw, ['wo_id']);
  const senderId = pickNullableStr(raw, ['sender_id', 'user_id', 'created_by']);
  const readers = Array.from(readByMap.get(id) ?? new Set<string>());
  const readByOthers = readers.some((uid) => uid !== senderId && (senderId === currentUserId || uid !== currentUserId));

  const isOwn = Boolean(currentUserId && senderId && senderId === currentUserId);
  const deliveryState: ChatMessageItem['deliveryState'] = isOwn
    ? readByOthers
      ? 'read'
      : 'sent'
    : 'sent';

  return {
    id,
    woId,
    senderId,
    senderName: pickStr(raw, ['sender_name', 'author_name', 'user_name', 'created_by_name']) || 'Pengguna',
    senderRole: pickStr(raw, ['sender_role', 'role', 'author_role']),
    body: pickStr(raw, ['body', 'message', 'content', 'text']),
    createdAt: pickNullableStr(raw, ['created_at', 'sent_at']),
    deliveryState,
    readByIds: readers,
  };
}

async function fetchMessageReadsMap(messageIds: string[]): Promise<{
  map: Map<string, Set<string>>;
  tableMissing: boolean;
}> {
  const map = new Map<string, Set<string>>();
  if (!isSupabaseConfigured || messageIds.length === 0) {
    return { map, tableMissing: false };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { map, tableMissing: false };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.messageReadsTable)
    .select('*')
    .in('message_id', messageIds);

  if (error) {
    return { map, tableMissing: isMissingTableError(error) };
  }

  for (const raw of (data ?? []) as Record<string, unknown>[]) {
    const messageId = pickStr(raw, ['message_id']);
    const userId = pickStr(raw, ['user_id', 'reader_id', 'staff_id']);
    if (!messageId || !userId) continue;
    let set = map.get(messageId);
    if (!set) {
      set = new Set();
      map.set(messageId, set);
    }
    set.add(userId);
  }
  return { map, tableMissing: false };
}

export async function fetchConversations(currentUser: UserProfile | null): Promise<{
  conversations: ConversationSummary[];
  messagesTableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { conversations: [], messagesTableMissing: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { conversations: [], messagesTableMissing: false, error: 'Klien Supabase belum siap.' };
  }

  const msgTable = await resolveMessagesTable();
  const { data: msgData, error: msgError } = await supabase
    .from(msgTable)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);

  if (msgError) {
    if (isMissingTableError(msgError)) {
      return {
        conversations: [],
        messagesTableMissing: true,
        error: `Tabel percakapan "${msgTable}" belum tersedia di Supabase.`,
      };
    }
    return { conversations: [], messagesTableMissing: false, error: msgError.message };
  }

  const rawMessages = (msgData ?? []) as Record<string, unknown>[];
  const messageIds = rawMessages.map((m) => pickStr(m, ['id'])).filter(Boolean);
  const woIds = Array.from(new Set(rawMessages.map((m) => pickStr(m, ['wo_id'])).filter(Boolean)));

  const [readsRes, woRes] = await Promise.all([
    fetchMessageReadsMap(messageIds),
    woIds.length > 0
      ? supabase.from(SCHEMA_MAPPING.workOrdersTable).select('*').in('id', woIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const woMap = new Map<string, WorkOrderRow>();
  if (!woRes.error && woRes.data) {
    for (const rawWo of woRes.data as Record<string, unknown>[]) {
      const mapped = mapWorkOrderRow(rawWo);
      if (mapped.id) woMap.set(mapped.id, mapped);
    }
  }

  const currentUserId = currentUser?.id ?? null;
  const groupMap = new Map<string, ConversationSummary>();

  for (const raw of rawMessages) {
    const woId = pickStr(raw, ['wo_id']);
    if (!woId) continue;
    const msgId = pickStr(raw, ['id']);
    const senderId = pickNullableStr(raw, ['sender_id', 'user_id', 'created_by']);
    const body = pickStr(raw, ['body', 'message', 'content', 'text']);
    const createdAt = pickNullableStr(raw, ['created_at', 'sent_at']);
    const senderName = pickStr(raw, ['sender_name', 'author_name', 'user_name', 'created_by_name']) || 'Pengguna';

    const readSet = readsRes.map.get(msgId);
    const isUnread =
      Boolean(currentUserId) &&
      senderId !== currentUserId &&
      !(readSet && currentUserId && readSet.has(currentUserId));

    const existing = groupMap.get(woId);
    if (!existing) {
      const wo = woMap.get(woId) ?? null;
      groupMap.set(woId, {
        woId,
        woNumber: wo?.ticketCode || pickStr(raw, ['wo_number']) || woId.slice(0, 8),
        customerName: wo?.customerName || '—',
        status: wo?.status || '',
        contractor: wo?.contractor || '',
        area: wo?.area || '',
        installerName: wo?.installer || '',
        lastMessageId: msgId,
        lastMessageBody: body || '—',
        lastMessageAt: createdAt,
        lastSenderName: senderName,
        lastSenderId: senderId,
        unreadCount: isUnread ? 1 : 0,
        workOrder: wo,
      });
    } else if (isUnread) {
      existing.unreadCount += 1;
    }
  }

  const conversations = Array.from(groupMap.values()).sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });

  return { conversations, messagesTableMissing: false, error: null };
}

export async function fetchWoChatMessages(
  woId: string,
  currentUserId: string | null,
): Promise<{
  items: ChatMessageItem[];
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error';
  message: string | null;
  readsTableMissing: boolean;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.', readsTableMissing: false };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.', readsTableMissing: false };
  }

  const msgTable = await resolveMessagesTable();
  const { data, error } = await supabase
    .from(msgTable)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel pesan "${msgTable}" belum tersedia di Supabase.`,
        readsTableMissing: false,
      };
    }
    return { items: [], state: 'error', message: `Gagal memuat pesan: ${error.message}`, readsTableMissing: false };
  }

  const rawMessages = (data ?? []) as Record<string, unknown>[];
  const ids = rawMessages.map((m) => pickStr(m, ['id'])).filter(Boolean);
  const readsRes = await fetchMessageReadsMap(ids);

  const items = rawMessages.map((raw, idx) =>
    mapRawMessage(raw, readsRes.map, currentUserId, idx),
  );

  return { items, state: 'ready', message: null, readsTableMissing: readsRes.tableMissing };
}

export async function sendWoChatMessage(
  woId: string,
  body: string,
  user: UserProfile | null,
): Promise<{ ok: boolean; message: ChatMessageItem | null; error: string | null }> {
  const trimmed = body.trim();
  if (!trimmed) {
    return { ok: false, message: null, error: 'Pesan tidak boleh kosong.' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, message: null, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, message: null, error: 'Klien Supabase belum siap.' };
  }

  const msgTable = await resolveMessagesTable();
  const payload: Record<string, unknown> = {
    wo_id: woId,
    body: trimmed,
  };
  if (user?.id) payload.sender_id = user.id;
  if (user?.fullName || user?.email) payload.sender_name = user.fullName || user.email;
  if (user?.role) payload.sender_role = user.role;

  let res = await supabase.from(msgTable).insert(payload).select('*').maybeSingle();
  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    // Fallback kolom minimal jika skema hanya memakai wo_id + message
    res = await supabase
      .from(msgTable)
      .insert({ wo_id: woId, message: trimmed })
      .select('*')
      .maybeSingle();
  }

  if (res.error) {
    return { ok: false, message: null, error: res.error.message };
  }

  const raw = (res.data ?? {}) as Record<string, unknown>;
  const created: ChatMessageItem = {
    id: pickStr(raw, ['id']) || `sent-${Date.now()}`,
    woId,
    senderId: user?.id ?? pickNullableStr(raw, ['sender_id', 'user_id']),
    senderName: user?.fullName || user?.email || pickStr(raw, ['sender_name']) || 'Anda',
    senderRole: user?.role || pickStr(raw, ['sender_role']) || '',
    body: pickStr(raw, ['body', 'message', 'content', 'text']) || trimmed,
    createdAt: pickNullableStr(raw, ['created_at', 'sent_at']) || new Date().toISOString(),
    deliveryState: 'sent',
    readByIds: [],
  };

  return { ok: true, message: created, error: null };
}

export async function markWoMessagesAsRead(
  woId: string,
  messageIds: string[],
  userId: string | null,
): Promise<void> {
  if (!isSupabaseConfigured || !userId || messageIds.length === 0) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const nowIso = new Date().toISOString();
  const rows = messageIds.map((messageId) => ({
    message_id: messageId,
    wo_id: woId,
    user_id: userId,
    read_at: nowIso,
  }));

  const { error } = await supabase
    .from(SCHEMA_MAPPING.messageReadsTable)
    .upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });

  if (error && /column .* does not exist/i.test(error.message)) {
    const minimalRows = messageIds.map((messageId) => ({
      message_id: messageId,
      user_id: userId,
      read_at: nowIso,
    }));
    await supabase
      .from(SCHEMA_MAPPING.messageReadsTable)
      .upsert(minimalRows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
  }
}

export function subscribeWoChatRealtime(params: {
  woId?: string | null;
  onMessageEvent: () => void;
  onReadEvent: () => void;
}): () => void {
  if (!isSupabaseConfigured) return () => {};
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const table = cachedMessagesTable || SCHEMA_MAPPING.detailTables.messages;
  const channelName = params.woId ? `morajaws-chat-${params.woId}` : 'morajaws-chat-inbox';
  const channel: RealtimeChannel = supabase.channel(channelName);

  if (params.woId) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `wo_id=eq.${params.woId}` },
      () => params.onMessageEvent(),
    );
  } else {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => params.onMessageEvent(),
    );
  }

  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: SCHEMA_MAPPING.messageReadsTable },
    () => params.onReadEvent(),
  );

  channel.subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

// ---------- Notifications (notifications table) ----------

export async function fetchNotifications(userId: string | null): Promise<{
  items: NotificationItem[];
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured || !userId) {
    return { items: [], tableMissing: false, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { items: [], tableMissing: false, error: null };

  let query = supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);

  let { data, error } = await query;
  if (error && /column .* does not exist/i.test(error.message)) {
    const retry = await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isMissingTableError(error)) {
      return { items: [], tableMissing: true, error: null };
    }
    return { items: [], tableMissing: false, error: error.message };
  }

  const items: NotificationItem[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => {
    const readVal = raw.is_read ?? raw.read ?? raw.read_at;
    const isRead = typeof readVal === 'boolean' ? readVal : Boolean(readVal);
    const meta = raw.meta && typeof raw.meta === 'object' ? (raw.meta as Record<string, unknown>) : raw;
    return {
      id: pickStr(raw, ['id']) || `notif-${idx}`,
      userId: pickNullableStr(raw, ['user_id', 'recipient_id']),
      title: pickStr(raw, ['title', 'subject', 'type']) || 'Notifikasi',
      body: pickStr(raw, ['body', 'message', 'content', 'description']),
      type: pickStr(raw, ['type', 'kind', 'category']) || 'info',
      woId: pickNullableStr(meta, ['wo_id']) || pickNullableStr(raw, ['wo_id']),
      woNumber: pickNullableStr(meta, ['wo_number']) || pickNullableStr(raw, ['wo_number']),
      isRead,
      createdAt: pickNullableStr(raw, ['created_at']),
    };
  });

  return { items, tableMissing: false, error: null };
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (!isSupabaseConfigured || !notificationId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .update({ is_read: true })
    .eq('id', notificationId);

  if (error && /column .* does not exist/i.test(error.message)) {
    await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId);
  }
}

export async function markAllNotificationsRead(userId: string | null): Promise<void> {
  if (!isSupabaseConfigured || !userId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error && /column .* does not exist/i.test(error.message)) {
    await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
  }
}

export function subscribeNotificationsRealtime(
  userId: string | null,
  onChange: () => void,
): () => void {
  if (!isSupabaseConfigured || !userId) return () => {};
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`morajaws-notif-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SCHEMA_MAPPING.notificationsTable },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
