import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { mapWorkOrderRow } from './workOrders';
import { fetchWorkOrderRawRowsByIdsChunked, hydrateWorkOrderRows } from './woRelations';
import { formatAttachmentSummary, normalizeAttachmentsList } from './chatAttachments';
import { countUnreadMessagesForWo, isMissingTableError } from './messageReads';
import {
  fetchSenderProfilesMap,
  isMissingColumnError,
  isWorkOrderInChatScope,
  pickNullableStr,
  pickStr,
  UNKNOWN_SENDER_LABEL,
} from './chatScope';
import { fetchMessageReadsByWoIds } from './chatReadsClient';
import type { ConversationSummary, UserProfile, WorkOrderRow } from '../types/app';

export const MSG_SELECT_CANDIDATES = [
  'id, wo_id, sender_id, body, attachments, category, created_at',
  'id, wo_id, sender_id, body, attachments, created_at',
  'id, wo_id, sender_id, body, category, created_at',
  'id, wo_id, sender_id, body, created_at',
];

export async function selectMessagesWithFallback(
  runQuery: (selectCols: string) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>,
): Promise<{ data: Record<string, unknown>[] | null; error: { code?: string; message?: string } | null }> {
  let lastError: { code?: string; message?: string } | null = null;
  for (const cols of MSG_SELECT_CANDIDATES) {
    const res = await runQuery(cols);
    if (!res.error) {
      return { data: (res.data ?? []) as Record<string, unknown>[], error: null };
    }
    lastError = res.error;
    const missingOptional =
      isMissingColumnError(res.error, 'attachments') || isMissingColumnError(res.error, 'category');
    if (!missingOptional) break;
  }
  return { data: null, error: lastError };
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
  const { data: msgData, error: msgError } = await selectMessagesWithFallback((cols) =>
    supabase.from(msgTable).select(cols).order('created_at', { ascending: false }).limit(500),
  );

  if (msgError) {
    if (isMissingTableError(msgError)) {
      return {
        conversations: [],
        messagesTableMissing: true,
        error: `Tabel percakapan "${msgTable}" belum tersedia di Supabase.`,
      };
    }
    return {
      conversations: [],
      messagesTableMissing: false,
      error: msgError.message ?? 'Gagal memuat percakapan.',
    };
  }

  const rawMessages = msgData ?? [];
  const senderIds = rawMessages.map((m) => pickNullableStr(m, ['sender_id']));
  const woIds = Array.from(new Set(rawMessages.map((m) => pickStr(m, ['wo_id'])).filter(Boolean)));
  const currentUserId = currentUser?.id ?? null;

  const [readsRes, profilesMap, woRes] = await Promise.all([
    fetchMessageReadsByWoIds(woIds, currentUserId ? { userId: currentUserId } : undefined),
    fetchSenderProfilesMap(senderIds),
    fetchWorkOrderRawRowsByIdsChunked(woIds, '*'),
  ]);

  if (woRes.error) {
    return {
      conversations: [],
      messagesTableMissing: false,
      error: woRes.error,
    };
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

  const groupMap = new Map<string, ConversationSummary>();
  const messagesByWo = new Map<string, Array<{ senderId: string | null; createdAt: string | null }>>();

  for (const raw of rawMessages) {
    const woId = pickStr(raw, ['wo_id']);
    if (!woId) continue;
    const senderId = pickNullableStr(raw, ['sender_id']);
    const body = pickStr(raw, ['body']);
    const attachments = normalizeAttachmentsList(raw.attachments);
    const createdAt = pickNullableStr(raw, ['created_at']);

    let woMsgList = messagesByWo.get(woId);
    if (!woMsgList) {
      woMsgList = [];
      messagesByWo.set(woId, woMsgList);
    }
    woMsgList.push({ senderId, createdAt });

    if (!groupMap.has(woId)) {
      const wo = woMap.get(woId) ?? null;
      groupMap.set(woId, {
        woId,
        woNumber: wo?.ticketCode || pickStr(raw, ['wo_number']) || woId.slice(0, 8),
        customerName: wo?.customerName || '—',
        status: wo?.status || '',
        contractor: wo?.contractor || '',
        area: wo?.area || '',
        installerName: wo?.installer || '',
        lastMessageId: pickStr(raw, ['id']),
        lastMessageBody: body || formatAttachmentSummary(attachments.length) || '—',
        lastMessageAt: createdAt,
        lastSenderName: (senderId ? profilesMap.get(senderId)?.fullName : null) || UNKNOWN_SENDER_LABEL,
        lastSenderId: senderId,
        unreadCount: 0,
        workOrder: wo,
      });
    }
  }

  for (const [woId, conv] of groupMap.entries()) {
    const myReadRow = currentUserId
      ? (readsRes.byWoId.get(woId) ?? []).find((r) => r.userId === currentUserId)
      : undefined;
    conv.unreadCount = countUnreadMessagesForWo(
      messagesByWo.get(woId) ?? [],
      currentUserId,
      myReadRow?.lastReadAt ?? null,
    );
  }

  const conversations = Array.from(groupMap.values())
    .filter((conv) => !currentUser || isWorkOrderInChatScope(conv.workOrder, currentUser))
    .sort((a, b) => (b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0) - (a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0));

  return { conversations, messagesTableMissing: false, error: relationError };
}

export function sumConversationUnread(conversations: ConversationSummary[]): number {
  return conversations.reduce((acc, conv) => acc + conv.unreadCount, 0);
}

/**
 * Single source of truth for total unread chat messages across ALL conversations
 * (no today-only filter), respecting RLS and role scope and excluding own messages.
 * Reuses `fetchConversations` so the sidebar/bottom-nav badge always matches the
 * exact sum of unread counters displayed on the LiveChat page.
 */
export async function fetchUnreadChatTotal(currentUser: UserProfile | null): Promise<number> {
  if (!currentUser) return 0;
  const res = await fetchConversations(currentUser);
  if (res.error && res.conversations.length === 0) {
    return 0;
  }
  return sumConversationUnread(res.conversations);
}

