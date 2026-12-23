import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { normalizeAttachmentsList } from './chatAttachments';
import { normalizeChatCategory } from './chatCategories';
import {
  buildOlderCursorFilter,
  CHAT_PAGE_SIZE,
  getOldestMessageCursor,
  type ChatMessageCursor,
} from './chatPagination';
import {
  computeMessageReadByIds,
  isMissingTableError,
  type MessageReadRow,
} from './messageReads';
import {
  fetchSenderProfilesMap,
  fetchWorkOrderForChat,
  isWorkOrderInChatScope,
  pickNullableStr,
  pickStr,
  UNKNOWN_SENDER_LABEL,
  type SenderProfileSummary,
} from './chatScope';
import { fetchMessageReadsByWoIds } from './chatReadsClient';
import { selectMessagesWithFallback } from './chatConversationsApi';
import type { ChatMessageItem, UserProfile, WorkOrderRow } from '../types/app';

function mapRawMessage(
  raw: Record<string, unknown>,
  woReads: MessageReadRow[],
  profilesMap: Map<string, SenderProfileSummary>,
  currentUserId: string | null,
  idx = 0,
): ChatMessageItem {
  const id = pickStr(raw, ['id']) || `msg-${idx}`;
  const woId = pickStr(raw, ['wo_id']);
  const senderId = pickNullableStr(raw, ['sender_id']);
  const createdAt = pickNullableStr(raw, ['created_at']);
  const profile = senderId ? profilesMap.get(senderId) : undefined;
  const readers = computeMessageReadByIds({ senderId, createdAt }, woReads, profilesMap);
  const isOwn = Boolean(currentUserId && senderId && senderId === currentUserId);
  const deliveryState: ChatMessageItem['deliveryState'] = isOwn
    ? readers.length > 0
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
    attachments: normalizeAttachmentsList(raw.attachments),
    category: normalizeChatCategory(raw.category),
    createdAt,
    deliveryState,
    readByIds: readers,
  };
}

export interface FetchWoChatMessagesResult {
  items: ChatMessageItem[];
  hasMore: boolean;
  oldestCursor: ChatMessageCursor | null;
  woReads: MessageReadRow[];
  profilesMap: Map<string, SenderProfileSummary>;
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error' | 'forbidden';
  message: string | null;
  readsTableMissing: boolean;
  readsLoadFailed: boolean;
  myLastReadAt: string | null;
  workOrder?: WorkOrderRow | null;
}

export async function fetchWoChatMessages(
  woId: string,
  currentUserId: string | null,
  options?: {
    currentUser?: UserProfile | null;
    workOrder?: WorkOrderRow | null;
    limit?: number;
    beforeCursor?: ChatMessageCursor | null;
  },
): Promise<FetchWoChatMessagesResult> {
  const emptyBase = {
    items: [],
    hasMore: false,
    oldestCursor: null,
    woReads: [],
    profilesMap: new Map<string, SenderProfileSummary>(),
    readsTableMissing: false,
    readsLoadFailed: false,
    myLastReadAt: null,
  };
  if (!isSupabaseConfigured) {
    return { ...emptyBase, state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ...emptyBase, state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  let resolvedWorkOrder: WorkOrderRow | null = options?.workOrder ?? null;
  const user = options?.currentUser ?? null;

  if (user && (user.role === 'leader' || user.role === 'installer')) {
    if (resolvedWorkOrder && resolvedWorkOrder.id === woId) {
      if (!isWorkOrderInChatScope(resolvedWorkOrder, user)) {
        return {
          ...emptyBase,
          state: 'forbidden',
          message: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
          workOrder: null,
        };
      }
    } else {
      const woCheck = await fetchWorkOrderForChat(woId, user);
      if (woCheck.error && !woCheck.workOrder) {
        return {
          ...emptyBase,
          state: woCheck.error.includes('akses') ? 'forbidden' : 'error',
          message: woCheck.error,
          workOrder: null,
        };
      }
      if (!woCheck.allowed) {
        return {
          ...emptyBase,
          state: 'forbidden',
          message: 'Anda tidak memiliki akses ke percakapan Work Order ini.',
          workOrder: null,
        };
      }
      resolvedWorkOrder = woCheck.workOrder;
    }
  }

  const pageSize = Math.max(1, Math.min(options?.limit ?? CHAT_PAGE_SIZE, 100));
  const msgTable = SCHEMA_MAPPING.detailTables.messages;
  const { data, error } = await selectMessagesWithFallback((cols) => {
    let q = supabase
      .from(msgTable)
      .select(cols)
      .eq('wo_id', woId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(pageSize + 1);
    if (options?.beforeCursor) {
      q = q.or(buildOlderCursorFilter(options.beforeCursor));
    }
    return q;
  });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        ...emptyBase,
        state: 'table_missing',
        message: `Tabel pesan "${msgTable}" belum tersedia di Supabase.`,
        workOrder: resolvedWorkOrder,
      };
    }
    return {
      ...emptyBase,
      state: 'error',
      message: `Gagal memuat pesan: ${error.message ?? 'Unknown error'}`,
      workOrder: resolvedWorkOrder,
    };
  }

  const fetchedDesc = data ?? [];
  const hasMore = fetchedDesc.length > pageSize;
  const pageRowsAsc = (hasMore ? fetchedDesc.slice(0, pageSize) : fetchedDesc).reverse();

  const senderIds = pageRowsAsc.map((m) => pickNullableStr(m, ['sender_id']));
  const [readsRes, profilesMap] = await Promise.all([
    fetchMessageReadsByWoIds([woId]),
    fetchSenderProfilesMap(senderIds),
  ]);

  const woReads = readsRes.byWoId.get(woId) ?? [];
  const missingReaderIds = woReads.map((r) => r.userId).filter((uid) => uid && !profilesMap.has(uid));
  if (missingReaderIds.length > 0) {
    const readerProfiles = await fetchSenderProfilesMap(missingReaderIds);
    for (const [id, profile] of readerProfiles.entries()) profilesMap.set(id, profile);
  }

  const items = pageRowsAsc.map((raw, idx) => mapRawMessage(raw, woReads, profilesMap, currentUserId, idx));
  const myLastReadAt = currentUserId
    ? (woReads.find((r) => r.userId === currentUserId)?.lastReadAt ?? null)
    : null;

  return {
    items,
    hasMore,
    oldestCursor: getOldestMessageCursor(items),
    woReads,
    profilesMap,
    state: 'ready',
    message: null,
    readsTableMissing: readsRes.tableMissing,
    readsLoadFailed: readsRes.loadFailed,
    myLastReadAt,
    workOrder: resolvedWorkOrder,
  };
}

export async function fetchWoMessageReadsWithProfiles(
  woId: string,
  existingProfiles: Map<string, SenderProfileSummary>,
): Promise<{
  woReads: MessageReadRow[];
  profilesMap: Map<string, SenderProfileSummary>;
  readsTableMissing: boolean;
  readsLoadFailed: boolean;
}> {
  const readsRes = await fetchMessageReadsByWoIds([woId]);
  const woReads = readsRes.byWoId.get(woId) ?? [];
  const profilesMap = new Map(existingProfiles);
  const missingIds = woReads.map((r) => r.userId).filter((uid) => uid && !profilesMap.has(uid));
  if (missingIds.length > 0) {
    const fetched = await fetchSenderProfilesMap(missingIds);
    for (const [id, profile] of fetched.entries()) profilesMap.set(id, profile);
  }
  return {
    woReads,
    profilesMap,
    readsTableMissing: readsRes.tableMissing,
    readsLoadFailed: readsRes.loadFailed,
  };
}
