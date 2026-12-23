import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchWoChatMessages,
  fetchWoMessageReadsWithProfiles,
  markWoMessagesAsRead,
  subscribeWoChatRealtime,
  type ChatRealtimeStatus,
  type SenderProfileSummary,
} from '../../lib/chatOps';
import {
  CHAT_PAGE_SIZE,
  getOldestMessageCursor,
  mergeChatMessages,
  recomputeMessagesReadState,
  type ChatMessageCursor,
} from '../../lib/chatPagination';
import {
  getLatestMessageCreatedAt,
  getNewerTimestamp,
  shouldAdvanceLastReadAt,
  type MessageReadRow,
} from '../../lib/messageReads';
import type { ChatMessageItem, UserProfile, WorkOrderRow } from '../../types/app';
import type { ChatDataState } from './ChatThreadStates';

interface UseChatThreadSyncParams {
  woId: string;
  user: UserProfile | null;
  workOrder: WorkOrderRow | null;
  reloadTrigger: number;
  isVisible: boolean;
  getIsNearBottom: () => boolean;
  capturePrependAnchor: () => void;
  clearPrependAnchor: () => void;
  resetForThread: () => void;
  onMessagesRead?: () => void;
  onRealtimeStatusChange?: (status: ChatRealtimeStatus) => void;
  onWorkOrderResolved?: (wo: WorkOrderRow | null) => void;
}

export function useChatThreadSync(p: UseChatThreadSyncParams) {
  const { woId, user, workOrder, reloadTrigger, isVisible, getIsNearBottom } = p;
  const { capturePrependAnchor, clearPrependAnchor, resetForThread } = p;
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [resolvedWo, setResolvedWo] = useState<WorkOrderRow | null>(workOrder);
  const [dataState, setDataState] = useState<ChatDataState>('ready');
  const [stateMessage, setStateMessage] = useState<string | null>(null);
  const [readsTableMissing, setReadsTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);

  const activeWoIdRef = useRef(woId);
  const loadSeqRef = useRef(0);
  const messagesRef = useRef<ChatMessageItem[]>([]);
  const loadingRef = useRef(true);
  const loadingOlderRef = useRef(false);
  const oldestCursorRef = useRef<ChatMessageCursor | null>(null);
  const profilesMapRef = useRef<Map<string, SenderProfileSummary>>(new Map());
  const woReadsRef = useRef<MessageReadRow[]>([]);
  const dataStateRef = useRef<ChatDataState>('ready');
  const readsLoadFailedRef = useRef(false);
  const myLastReadAtRef = useRef<string | null>(null);
  const markingReadWoIdRef = useRef<string | null>(null);
  const isVisibleRef = useRef(isVisible);
  const prevVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;

  const refs = useRef({ onMessagesRead: p.onMessagesRead, onRealtimeStatusChange: p.onRealtimeStatusChange, onWorkOrderResolved: p.onWorkOrderResolved, user, workOrder });
  refs.current = { onMessagesRead: p.onMessagesRead, onRealtimeStatusChange: p.onRealtimeStatusChange, onWorkOrderResolved: p.onWorkOrderResolved, user, workOrder };
  const userId = user?.id ?? null;

  useEffect(() => { setResolvedWo(workOrder?.id === woId ? workOrder : null); }, [woId, workOrder]);

  const applyProfilesAndReads = useCallback((woReads: MessageReadRow[], incoming: Map<string, SenderProfileSummary>) => {
    woReadsRef.current = woReads;
    const merged = new Map(profilesMapRef.current);
    for (const [id, profile] of incoming.entries()) merged.set(id, profile);
    profilesMapRef.current = merged;
    return merged;
  }, []);

  const commitMessages = useCallback(
    (mergeFn: (prev: ChatMessageItem[]) => ChatMessageItem[], reads: MessageReadRow[], profiles: Map<string, SenderProfileSummary>, skipRecompute: boolean) => {
      setMessages((prev) => {
        const merged = mergeFn(prev);
        const next = skipRecompute ? merged : recomputeMessagesReadState(merged, reads, profiles, userId);
        messagesRef.current = next;
        oldestCursorRef.current = getOldestMessageCursor(next);
        return next;
      });
    },
    [userId],
  );

  const tryMarkVisibleMessagesAsRead = useCallback(() => {
    const targetWoId = activeWoIdRef.current;
    if (!targetWoId || !userId || !isVisibleRef.current) return;
    if (loadingRef.current || dataStateRef.current !== 'ready' || readsLoadFailedRef.current) return;
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (!getIsNearBottom() || markingReadWoIdRef.current === targetWoId) return;
    const latestCreatedAt = getLatestMessageCreatedAt(messagesRef.current);
    const knownLastReadAt = myLastReadAtRef.current;
    if (!latestCreatedAt || !shouldAdvanceLastReadAt(knownLastReadAt, latestCreatedAt)) return;

    markingReadWoIdRef.current = targetWoId;
    void markWoMessagesAsRead(targetWoId, userId, latestCreatedAt, { knownLastReadAt })
      .then((res) => {
        if (activeWoIdRef.current !== targetWoId || !res.ok) return;
        myLastReadAtRef.current = getNewerTimestamp(myLastReadAtRef.current, res.lastReadAt);
        if (res.advanced) refs.current.onMessagesRead?.();
      })
      .finally(() => { if (markingReadWoIdRef.current === targetWoId) markingReadWoIdRef.current = null; });
  }, [getIsNearBottom, userId]);

  const loadMessages = useCallback(
    async (silent = false, options?: { checkMarkRead?: boolean }) => {
      if (!woId) return;
      const reqSeq = ++loadSeqRef.current;
      const targetWoId = woId;
      if (!silent) { loadingRef.current = true; setLoading(true); setOlderError(null); }

      const res = await fetchWoChatMessages(targetWoId, userId, {
        currentUser: refs.current.user,
        workOrder: refs.current.workOrder?.id === targetWoId ? refs.current.workOrder : null,
        limit: CHAT_PAGE_SIZE,
      });
      if (activeWoIdRef.current !== targetWoId || reqSeq !== loadSeqRef.current) return;

      dataStateRef.current = res.state;
      readsLoadFailedRef.current = res.readsLoadFailed;
      setDataState(res.state); setStateMessage(res.message); setReadsTableMissing(res.readsTableMissing);
      if (res.workOrder?.id === targetWoId) {
        setResolvedWo(res.workOrder);
        refs.current.onWorkOrderResolved?.(res.workOrder);
      }

      if (res.state === 'ready') {
        if (!res.readsLoadFailed) myLastReadAtRef.current = getNewerTimestamp(myLastReadAtRef.current, res.myLastReadAt);
        const mergedProfiles = applyProfilesAndReads(res.woReads, res.profilesMap);
        commitMessages((prev) => (silent ? mergeChatMessages(prev, res.items) : res.items), res.woReads, mergedProfiles, res.readsLoadFailed);
        if (!silent) setHasMoreOlder(res.hasMore);
      } else if (!silent) {
        messagesRef.current = []; oldestCursorRef.current = null; setHasMoreOlder(false); setMessages([]);
      }
      if (!silent) { loadingRef.current = false; setLoading(false); }
      if ((options?.checkMarkRead ?? true) && res.state === 'ready' && !res.readsLoadFailed) tryMarkVisibleMessagesAsRead();
    },
    [woId, userId, applyProfilesAndReads, commitMessages, tryMarkVisibleMessagesAsRead],
  );

  const refreshReadsOnly = useCallback(async () => {
    const targetWoId = activeWoIdRef.current;
    if (!targetWoId || loadingRef.current || dataStateRef.current !== 'ready') return;
    const res = await fetchWoMessageReadsWithProfiles(targetWoId, profilesMapRef.current);
    if (activeWoIdRef.current !== targetWoId) return;
    readsLoadFailedRef.current = res.readsLoadFailed;
    setReadsTableMissing(res.readsTableMissing);
    if (res.readsLoadFailed) return;
    const mergedProfiles = applyProfilesAndReads(res.woReads, res.profilesMap);
    const myRow = userId ? res.woReads.find((r) => r.userId === userId) : undefined;
    if (myRow) myLastReadAtRef.current = getNewerTimestamp(myLastReadAtRef.current, myRow.lastReadAt);
    commitMessages((prev) => prev, res.woReads, mergedProfiles, false);
  }, [applyProfilesAndReads, commitMessages, userId]);

  const loadOlderMessages = useCallback(async () => {
    const targetWoId = activeWoIdRef.current;
    const cursor = oldestCursorRef.current;
    if (!targetWoId || !cursor || loadingOlderRef.current || loadingRef.current) return;
    loadingOlderRef.current = true; setLoadingOlder(true); setOlderError(null);
    capturePrependAnchor();

    const res = await fetchWoChatMessages(targetWoId, userId, {
      currentUser: refs.current.user,
      workOrder: refs.current.workOrder?.id === targetWoId ? refs.current.workOrder : null,
      limit: CHAT_PAGE_SIZE,
      beforeCursor: cursor,
    });
    if (activeWoIdRef.current !== targetWoId) { loadingOlderRef.current = false; setLoadingOlder(false); return; }
    if (res.state !== 'ready') {
      clearPrependAnchor(); setOlderError(res.message || 'Gagal memuat pesan sebelumnya.');
      loadingOlderRef.current = false; setLoadingOlder(false); return;
    }

    const mergedProfiles = applyProfilesAndReads(res.woReads.length > 0 ? res.woReads : woReadsRef.current, res.profilesMap);
    setHasMoreOlder(res.hasMore);
    commitMessages((prev) => mergeChatMessages(prev, res.items), woReadsRef.current, mergedProfiles, res.readsLoadFailed);
    loadingOlderRef.current = false; setLoadingOlder(false);
  }, [userId, applyProfilesAndReads, commitMessages, capturePrependAnchor, clearPrependAnchor]);

  useEffect(() => {
    activeWoIdRef.current = woId; resetForThread();
    messagesRef.current = []; loadingRef.current = true; loadingOlderRef.current = false;
    oldestCursorRef.current = null; profilesMapRef.current = new Map(); woReadsRef.current = [];
    dataStateRef.current = 'ready'; readsLoadFailedRef.current = false;
    myLastReadAtRef.current = null; markingReadWoIdRef.current = null;
    setHasMoreOlder(false); setLoadingOlder(false); setOlderError(null); setMessages([]);
    void loadMessages(false, { checkMarkRead: true });
  }, [woId, loadMessages, resetForThread]);

  useEffect(() => { if (reloadTrigger > 0) void loadMessages(false, { checkMarkRead: true }); }, [reloadTrigger, loadMessages]);
  useEffect(() => {
    if (!woId) return;
    return subscribeWoChatRealtime({
      woId,
      onMessageEvent: () => void loadMessages(true, { checkMarkRead: true }),
      onReadEvent: () => void refreshReadsOnly(),
      onStatusChange: (status) => refs.current.onRealtimeStatusChange?.(status),
    });
  }, [woId, loadMessages, refreshReadsOnly]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') tryMarkVisibleMessagesAsRead(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [tryMarkVisibleMessagesAsRead]);

  useEffect(() => {
    if (!prevVisibleRef.current && isVisible) tryMarkVisibleMessagesAsRead();
    prevVisibleRef.current = isVisible;
  }, [isVisible, tryMarkVisibleMessagesAsRead]);

  return {
    messages, setMessages, resolvedWo, dataState, stateMessage, readsTableMissing,
    loading, loadingOlder, hasMoreOlder, olderError, activeWoIdRef, messagesRef,
    oldestCursorRef, loadMessages, loadOlderMessages, tryMarkVisibleMessagesAsRead,
  };
}
