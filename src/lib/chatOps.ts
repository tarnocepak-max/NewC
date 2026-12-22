import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { mapWorkOrderRow } from './workOrders';
import { normalizeContractorName } from './leaderOps';
import type {
  ChatMessageItem,
  ConversationSummary,
  NotificationItem,
  UserProfile,
  WorkOrderRow,
} from '../types/app';

export type ChatRealtimeStatus = 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR';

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
    const orderContractor = normalizeContractorName(order.contractor);
    const orderArea = order.area.trim().toLowerCase();
    if (!orderContractor) return false;

    return scopes.some((scope) => {
      const scopeContractorId = scope.contractorId.trim().toLowerCase();
      const scopeContractorName = normalizeContractorName(scope.contractorName);
      const contractorOk =
        orderContractor === scopeContractorId ||
        Boolean(scopeContractorName && orderContractor === scopeContractorName);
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

  if (error) {
    return { workOrder: null, allowed: false, error: error.message };
  }

  if (!data) {
    return {
      workOrder: null,
      allowed: currentUser?.role === 'superadmin' || currentUser?.role === 'dispatch',
      error: null,
    };
  }

  const mapped = mapWorkOrderRow(data as Record<string, unknown>);
  if (!isWorkOrderInChatScope(mapped, currentUser)) {
    return {
      workOrder: null,
      allowed: false,
      error: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
    };
  }

  return { workOrder: mapped, allowed: true, error: null };
}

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

export const UNKNOWN_SENDER_LABEL = 'Pengguna tidak dikenal';
export const MAX_CHAT_MESSAGE_LENGTH = 4000;

export interface SenderProfileSummary {
  fullName: string | null;
  role: string;
}

export async function fetchSenderProfilesMap(
  senderIds: Array<string | null | undefined>,
): Promise<Map<string, SenderProfileSummary>> {
  const map = new Map<string, SenderProfileSummary>();
  if (!isSupabaseConfigured) return map;

  const uniqueIds = Array.from(
    new Set(
      senderIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean),
    ),
  );
  if (uniqueIds.length === 0) return map;

  const supabase = getSupabaseClient();
  if (!supabase) return map;

  try {
    // Hanya mengambil id, full_name, dan role (tidak mengambil email, telepon, atau data sensitif lain)
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select('id, full_name, role')
      .in('id', uniqueIds);

    if (error || !data) return map;

    for (const raw of data as Record<string, unknown>[]) {
      const id = pickStr(raw, ['id']);
      if (!id) continue;
      const fullName = pickNullableStr(raw, ['full_name']);
      const role = pickStr(raw, ['role']).toLowerCase();
      map.set(id, { fullName, role });
    }
  } catch {
    // Fallback aman bila profil tidak dapat diakses tanpa menggagalkan pemuatan pesan
  }

  return map;
}

function mapRawMessage(
  raw: Record<string, unknown>,
  readByMap: Map<string, Set<string>>,
  profilesMap: Map<string, SenderProfileSummary>,
  currentUserId: string | null,
  idx = 0,
): ChatMessageItem {
  const id = pickStr(raw, ['id']) || `msg-${idx}`;
  const woId = pickStr(raw, ['wo_id']);
  const senderId = pickNullableStr(raw, ['sender_id']);
  const profile = senderId ? profilesMap.get(senderId) : undefined;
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
    senderName: profile?.fullName || UNKNOWN_SENDER_LABEL,
    senderRole: profile?.role || '',
    body: pickStr(raw, ['body']),
    createdAt: pickNullableStr(raw, ['created_at']),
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

  const msgTable = SCHEMA_MAPPING.detailTables.messages;
  const { data: msgData, error: msgError } = await supabase
    .from(msgTable)
    .select('id, wo_id, sender_id, body, created_at')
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
  const senderIds = rawMessages.map((m) => pickNullableStr(m, ['sender_id']));
  const woIds = Array.from(new Set(rawMessages.map((m) => pickStr(m, ['wo_id'])).filter(Boolean)));

  const [readsRes, profilesMap, woRes] = await Promise.all([
    fetchMessageReadsMap(messageIds),
    fetchSenderProfilesMap(senderIds),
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
    const senderId = pickNullableStr(raw, ['sender_id']);
    const body = pickStr(raw, ['body']);
    const createdAt = pickNullableStr(raw, ['created_at']);
    const senderName = (senderId ? profilesMap.get(senderId)?.fullName : null) || UNKNOWN_SENDER_LABEL;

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

  const conversations = Array.from(groupMap.values())
    .filter((conv) => !currentUser || isWorkOrderInChatScope(conv.workOrder, currentUser))
    .sort((a, b) => {
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return tb - ta;
    });

  return { conversations, messagesTableMissing: false, error: null };
}

export async function fetchWoChatMessages(
  woId: string,
  currentUserId: string | null,
  options?: {
    currentUser?: UserProfile | null;
    workOrder?: WorkOrderRow | null;
  },
): Promise<{
  items: ChatMessageItem[];
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error' | 'forbidden';
  message: string | null;
  readsTableMissing: boolean;
  workOrder?: WorkOrderRow | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.', readsTableMissing: false };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.', readsTableMissing: false };
  }

  let resolvedWorkOrder: WorkOrderRow | null = options?.workOrder ?? null;
  const user = options?.currentUser ?? null;

  if (user && (user.role === 'leader' || user.role === 'installer')) {
    if (resolvedWorkOrder && resolvedWorkOrder.id === woId) {
      if (!isWorkOrderInChatScope(resolvedWorkOrder, user)) {
        return {
          items: [],
          state: 'forbidden',
          message: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
          readsTableMissing: false,
          workOrder: null,
        };
      }
    } else {
      const woCheck = await fetchWorkOrderForChat(woId, user);
      if (woCheck.error && !woCheck.workOrder) {
        return {
          items: [],
          state: woCheck.error.includes('akses') ? 'forbidden' : 'error',
          message: woCheck.error,
          readsTableMissing: false,
          workOrder: null,
        };
      }
      if (!woCheck.allowed) {
        return {
          items: [],
          state: 'forbidden',
          message: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
          readsTableMissing: false,
          workOrder: null,
        };
      }
      resolvedWorkOrder = woCheck.workOrder;
    }
  }

  const msgTable = SCHEMA_MAPPING.detailTables.messages;
  const { data, error } = await supabase
    .from(msgTable)
    .select('id, wo_id, sender_id, body, created_at')
    .eq('wo_id', woId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel pesan "${msgTable}" belum tersedia di Supabase.`,
        readsTableMissing: false,
        workOrder: resolvedWorkOrder,
      };
    }
    return {
      items: [],
      state: 'error',
      message: `Gagal memuat pesan: ${error.message}`,
      readsTableMissing: false,
      workOrder: resolvedWorkOrder,
    };
  }

  const rawMessages = (data ?? []) as Record<string, unknown>[];
  const ids = rawMessages.map((m) => pickStr(m, ['id'])).filter(Boolean);
  const senderIds = rawMessages.map((m) => pickNullableStr(m, ['sender_id']));
  const [readsRes, profilesMap] = await Promise.all([
    fetchMessageReadsMap(ids),
    fetchSenderProfilesMap(senderIds),
  ]);

  const items = rawMessages.map((raw, idx) =>
    mapRawMessage(raw, readsRes.map, profilesMap, currentUserId, idx),
  );

  return {
    items,
    state: 'ready',
    message: null,
    readsTableMissing: readsRes.tableMissing,
    workOrder: resolvedWorkOrder,
  };
}

export async function sendWoChatMessage(
  woId: string,
  body: string,
  user: UserProfile | null,
  options?: { accessToken?: string | null },
): Promise<{ ok: boolean; message: ChatMessageItem | null; error: string | null }> {
  const trimmed = body.trim();
  if (!trimmed) {
    return { ok: false, message: null, error: 'Pesan tidak boleh kosong.' };
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      ok: false,
      message: null,
      error: `Pesan melebihi batas maksimal ${MAX_CHAT_MESSAGE_LENGTH} karakter.`,
    };
  }
  if (!canUserSendChatMessage(user)) {
    return {
      ok: false,
      message: null,
      error:
        user?.role === 'leader'
          ? 'Peran Leader hanya memiliki akses baca (mode pantau) dan tidak dapat mengirim pesan.'
          : 'Anda tidak memiliki izin untuk mengirim pesan.',
    };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, message: null, error: 'Supabase belum dikonfigurasi.' };
  }

  let token = options?.accessToken?.trim() || '';
  if (!token) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token?.trim() || '';
    }
  }

  if (!token) {
    return {
      ok: false,
      message: null,
      error: 'Sesi autentikasi tidak ditemukan. Silakan masuk kembali.',
    };
  }

  try {
    const response = await fetch('/api/chat-messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        woId,
        body: trimmed,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: ChatMessageItem;
      error?: string;
    };

    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        message: null,
        error: payload.error || `Gagal mengirim pesan (HTTP ${response.status}).`,
      };
    }

    return {
      ok: true,
      message: payload.message ?? null,
      error: null,
    };
  } catch {
    return {
      ok: false,
      message: null,
      error: 'Tidak dapat terhubung ke endpoint pengiriman pesan (/api/chat-messages).',
    };
  }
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
  onStatusChange?: (status: ChatRealtimeStatus) => void;
}): () => void {
  if (!isSupabaseConfigured) return () => {};
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const table = SCHEMA_MAPPING.detailTables.messages;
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

  channel.subscribe((status) => {
    params.onStatusChange?.(status as ChatRealtimeStatus);
  });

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
