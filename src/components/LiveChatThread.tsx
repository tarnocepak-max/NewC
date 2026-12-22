import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCheck,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { formatDateTimeWIB } from '../lib/date';
import {
  canUserSendChatMessage,
  fetchWoChatMessages,
  markWoMessagesAsRead,
  sendWoChatMessage,
  subscribeWoChatRealtime,
  type ChatRealtimeStatus,
} from '../lib/chatOps';
import { useAuth } from '../context/AuthContext';
import type { ChatMessageItem, WorkOrderRow } from '../types/app';

interface LiveChatThreadProps {
  woId: string;
  workOrder?: WorkOrderRow | null;
  compact?: boolean;
  hideHeader?: boolean;
  reloadTrigger?: number;
  onMessagesRead?: () => void;
  onMessageSent?: () => void;
  onRealtimeStatusChange?: (status: ChatRealtimeStatus) => void;
  onWorkOrderResolved?: (wo: WorkOrderRow | null) => void;
}

const MAX_TEXTAREA_HEIGHT_PX = 108;
const NEAR_BOTTOM_THRESHOLD_PX = 96;

export function LiveChatThread({
  woId,
  workOrder = null,
  compact = false,
  hideHeader = false,
  reloadTrigger = 0,
  onMessagesRead,
  onMessageSent,
  onRealtimeStatusChange,
  onWorkOrderResolved,
}: LiveChatThreadProps) {
  const { user, accessToken } = useAuth();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [failedByWoId, setFailedByWoId] = useState<Record<string, ChatMessageItem[]>>({});
  const [draftsByWoId, setDraftsByWoId] = useState<Record<string, string>>({});
  const [dataState, setDataState] = useState<
    'ready' | 'unconfigured' | 'table_missing' | 'error' | 'forbidden'
  >('ready');
  const [stateMessage, setStateMessage] = useState<string | null>(null);
  const [readsTableMissing, setReadsTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sendingWoIds, setSendingWoIds] = useState<Record<string, boolean>>({});
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef(true);
  const forceScrollOnNextUpdateRef = useRef(true);
  const activeWoIdRef = useRef(woId);
  const loadSeqRef = useRef(0);
  const prevMessageCountRef = useRef(0);

  // Keep latest callbacks without destabilizing loadMessages / triggering reloads
  const onMessagesReadRef = useRef(onMessagesRead);
  const onMessageSentRef = useRef(onMessageSent);
  const onRealtimeStatusRef = useRef(onRealtimeStatusChange);
  const onWorkOrderResolvedRef = useRef(onWorkOrderResolved);
  const userRef = useRef(user);
  const workOrderRef = useRef(workOrder);

  onMessagesReadRef.current = onMessagesRead;
  onMessageSentRef.current = onMessageSent;
  onRealtimeStatusRef.current = onRealtimeStatusChange;
  onWorkOrderResolvedRef.current = onWorkOrderResolved;
  userRef.current = user;
  workOrderRef.current = workOrder;

  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;
  const canSend = canUserSendChatMessage(user);
  const draft = draftsByWoId[woId] ?? '';
  const localMessages = failedByWoId[woId] ?? [];
  const isSending = Boolean(sendingWoIds[woId]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setHasUnseenBelow(false);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnseenBelow(false);
    }
  }, []);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!woId) return;
      const reqSeq = ++loadSeqRef.current;
      const targetWoId = woId;
      if (!silent) {
        setLoading(true);
      }

      const res = await fetchWoChatMessages(targetWoId, userId, {
        currentUser: userRef.current,
        workOrder: workOrderRef.current?.id === targetWoId ? workOrderRef.current : null,
      });

      // Ignore stale responses if user switched WO during fetch
      if (activeWoIdRef.current !== targetWoId || reqSeq !== loadSeqRef.current) {
        return;
      }

      setDataState(res.state);
      setStateMessage(res.message);
      setReadsTableMissing(res.readsTableMissing);

      if (res.workOrder && res.workOrder.id === targetWoId) {
        onWorkOrderResolvedRef.current?.(res.workOrder);
      }

      if (res.state === 'ready') {
        setMessages((prev) => {
          // Preserve stable array if nothing changed? Update directly to reflect read receipts
          if (silent && prev.length === res.items.length) {
            const changed = res.items.some((item, idx) => {
              const p = prev[idx];
              return (
                !p ||
                p.id !== item.id ||
                p.deliveryState !== item.deliveryState ||
                p.readByIds.length !== item.readByIds.length
              );
            });
            if (!changed) return prev;
          }
          return res.items;
        });

        if (userId) {
          const unreadIds = res.items
            .filter(
              (m) =>
                m.senderId !== userId &&
                !m.readByIds.includes(userId) &&
                !m.id.startsWith('tmp_'),
            )
            .map((m) => m.id);
          if (unreadIds.length > 0 && !res.readsTableMissing) {
            void markWoMessagesAsRead(targetWoId, unreadIds, userId).then(() => {
              if (activeWoIdRef.current === targetWoId) {
                onMessagesReadRef.current?.();
              }
            });
          }
        }
      } else {
        setMessages([]);
      }

      if (!silent) {
        setLoading(false);
      }
    },
    [woId, userId, userRole],
  );

  useEffect(() => {
    activeWoIdRef.current = woId;
    forceScrollOnNextUpdateRef.current = true;
    isNearBottomRef.current = true;
    prevMessageCountRef.current = 0;
    setHasUnseenBelow(false);
    setMessages([]);
    void loadMessages(false);
  }, [woId, loadMessages]);

  useEffect(() => {
    if (reloadTrigger > 0) {
      void loadMessages(false);
    }
  }, [reloadTrigger, loadMessages]);

  useEffect(() => {
    if (!woId) return;
    const unsubscribe = subscribeWoChatRealtime({
      woId,
      onMessageEvent: () => void loadMessages(true),
      onReadEvent: () => void loadMessages(true),
      onStatusChange: (status) => onRealtimeStatusRef.current?.(status),
    });
    return unsubscribe;
  }, [woId, loadMessages]);

  // Clear local drafts/failed cache when user changes account
  useEffect(() => {
    setDraftsByWoId({});
    setFailedByWoId({});
  }, [userId]);

  const combinedMessages = useMemo(() => {
    const serverIds = new Set(messages.map((m) => m.id));
    const uniqueLocal = localMessages.filter((m) => !serverIds.has(m.id));
    return [...messages, ...uniqueLocal];
  }, [messages, localMessages]);

  useEffect(() => {
    if (loading) return;
    const total = combinedMessages.length;
    const grew = total > prevMessageCountRef.current;
    prevMessageCountRef.current = total;

    if (forceScrollOnNextUpdateRef.current) {
      forceScrollOnNextUpdateRef.current = false;
      requestAnimationFrame(() => scrollToBottom('auto'));
      return;
    }

    if (grew) {
      if (isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom('smooth'));
      } else {
        setHasUnseenBelow(true);
      }
    }
  }, [combinedMessages.length, loading, scrollToBottom]);

  // Auto-grow plain-text textarea up to ~4 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX);
    el.style.height = `${Math.max(40, nextHeight)}px`;
  }, [draft, woId]);

  const setDraftForCurrentWo = (value: string) => {
    setDraftsByWoId((prev) => ({
      ...prev,
      [woId]: value,
    }));
  };

  const sendText = async (text: string, retryTempId?: string) => {
    if (!canSend) return;
    const targetWoId = woId;
    const trimmed = text.trim();
    if (!trimmed) return;

    const tempId =
      retryTempId || `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const optimistic: ChatMessageItem = {
      id: tempId,
      clientTempId: tempId,
      woId: targetWoId,
      senderId: userId,
      senderName: user?.fullName || user?.email || 'Anda',
      senderRole: user?.role || '',
      body: trimmed,
      createdAt: new Date().toISOString(),
      deliveryState: 'sending',
      readByIds: [],
      errorMessage: null,
    };

    forceScrollOnNextUpdateRef.current = true;

    setFailedByWoId((prev) => {
      const currentList = prev[targetWoId] ?? [];
      const nextList = retryTempId
        ? currentList.map((m) => (m.id === retryTempId ? optimistic : m))
        : [...currentList, optimistic];
      return { ...prev, [targetWoId]: nextList };
    });

    if (!retryTempId) {
      setDraftsByWoId((prev) => ({ ...prev, [targetWoId]: '' }));
    }

    setSendingWoIds((prev) => ({ ...prev, [targetWoId]: true }));
    const res = await sendWoChatMessage(targetWoId, trimmed, user, {
      accessToken,
    });
    setSendingWoIds((prev) => ({ ...prev, [targetWoId]: false }));

    if (!res.ok) {
      setFailedByWoId((prev) => ({
        ...prev,
        [targetWoId]: (prev[targetWoId] ?? []).map((m) =>
          m.id === tempId
            ? {
                ...m,
                deliveryState: 'failed',
                errorMessage: res.error || 'Gagal mengirim pesan.',
              }
            : m,
        ),
      }));
      return;
    }

    setFailedByWoId((prev) => ({
      ...prev,
      [targetWoId]: (prev[targetWoId] ?? []).filter((m) => m.id !== tempId),
    }));

    if (res.message && activeWoIdRef.current === targetWoId) {
      const persisted = res.message;
      setMessages((prev) => {
        if (prev.some((m) => m.id === persisted.id)) return prev;
        return [...prev, persisted];
      });
    }

    onMessageSentRef.current?.();
    if (activeWoIdRef.current === targetWoId) {
      void loadMessages(true);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSend || !draft.trim() || isSending) return;
    void sendText(draft);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      if (canSend && draft.trim() && !isSending) {
        void sendText(draft);
      }
    }
  };

  const handleDismissFailed = (tempId: string) => {
    setFailedByWoId((prev) => ({
      ...prev,
      [woId]: (prev[woId] ?? []).filter((m) => m.id !== tempId),
    }));
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border shrink-0">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink font-display">
              {compact ? 'Chat Tiket (Realtime)' : 'Percakapan Work Order'}
            </h3>
            {readsTableMissing && (
              <p className="text-[11px] text-status-pending">
                Status dibaca belum tersedia pada tabel message_reads.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void loadMessages(false)}
            aria-label="Muat ulang pesan"
            className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[8px] text-[12px] text-ink-secondary inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* Message stream container with subtle MoraJaws Light dot wallpaper */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {hideHeader && readsTableMissing && dataState === 'ready' && (
          <div className="px-3 py-1.5 bg-status-pending-bg border-b border-status-pending-border text-[11px] text-status-pending shrink-0">
            Tabel message_reads belum tersedia; status dibaca tidak disimpan.
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 min-h-[200px] overflow-y-auto px-3 sm:px-4 py-3.5 space-y-2.5 bg-[#fcfbff] [background-image:radial-gradient(#e4d8f5_1px,transparent_1px)] [background-size:18px_18px]"
        >
          {loading ? (
            <div className="space-y-3 py-4">
              <div className="flex justify-start">
                <div className="w-2/3 max-w-[260px] h-14 rounded-2xl bg-white border border-border skeleton-shimmer" />
              </div>
              <div className="flex justify-end">
                <div className="w-1/2 max-w-[220px] h-12 rounded-2xl bg-primary-soft border border-lilac-soft skeleton-shimmer" />
              </div>
              <div className="flex justify-start">
                <div className="w-3/5 max-w-[240px] h-16 rounded-2xl bg-white border border-border skeleton-shimmer" />
              </div>
            </div>
          ) : dataState === 'forbidden' ? (
            <div className="my-6 mx-auto max-w-md border border-status-cancel-border bg-status-cancel-bg rounded-[12px] px-4 py-4 text-[13px] text-status-cancel flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
              <div className="space-y-0.5">
                <p className="font-semibold">Akses percakapan dibatasi</p>
                <p className="text-[12px]">{stateMessage}</p>
              </div>
            </div>
          ) : dataState !== 'ready' ? (
            <div className="my-6 mx-auto max-w-md border border-border bg-white rounded-[12px] px-4 py-4 text-[13px] text-ink-secondary">
              <p className="font-semibold text-ink mb-1">
                {dataState === 'table_missing'
                  ? 'Tabel chat belum tersedia'
                  : 'Tidak dapat memuat chat'}
              </p>
              <p className="text-[12px] leading-relaxed">{stateMessage}</p>
            </div>
          ) : combinedMessages.length === 0 ? (
            <div className="my-8 mx-auto max-w-sm border border-border bg-white rounded-[12px] px-4 py-6 text-center space-y-1">
              <p className="text-[13px] font-medium text-ink">Belum ada pesan</p>
              <p className="text-[12px] text-ink-muted">
                {canSend
                  ? 'Kirim pesan pertama untuk memulai koordinasi pada Work Order ini.'
                  : 'Belum ada aktivitas percakapan pada Work Order ini.'}
              </p>
            </div>
          ) : (
            combinedMessages.map((msg) => {
              const isSelf =
                Boolean(userId && msg.senderId === userId) || Boolean(msg.clientTempId);
              const isFailed = msg.deliveryState === 'failed';
              const isSendingMsg = msg.deliveryState === 'sending';
              const isRead = msg.deliveryState === 'read';

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[74%] px-3.5 py-2 rounded-2xl border shadow-[0_1px_2px_rgba(22,13,41,0.04)] ${
                      isFailed
                        ? 'rounded-br-sm bg-status-cancel-bg border-status-cancel-border text-ink'
                        : isSelf
                          ? 'rounded-br-sm bg-primary border-primary text-white'
                          : 'rounded-bl-sm bg-white border-border text-ink'
                    }`}
                  >
                    {!isSelf && (
                      <div className="flex items-center gap-1.5 mb-0.5 text-[11px] min-w-0">
                        <span className="font-semibold text-primary truncate">
                          {msg.senderName}
                        </span>
                        {msg.senderRole && (
                          <>
                            <span className="text-border" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-ink-muted capitalize shrink-0">
                              {msg.senderRole}
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    <p
                      className={`text-[13px] leading-[1.45] whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                        isFailed || !isSelf ? 'text-ink' : 'text-white'
                      }`}
                    >
                      {msg.body || '—'}
                    </p>

                    <div
                      className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] tabular-nums ${
                        isFailed
                          ? 'text-status-cancel'
                          : isSelf
                            ? 'text-white/85'
                            : 'text-ink-muted'
                      }`}
                    >
                      <span>{formatDateTimeWIB(msg.createdAt)}</span>
                      {isSelf && !isFailed && (
                        <>
                          {isSendingMsg ? (
                            <span className="inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} />
                              <span>Mengirim</span>
                            </span>
                          ) : isRead ? (
                            <span
                              className="inline-flex items-center gap-0.5 text-[#e6d5ff] font-medium"
                              title="Dibaca"
                            >
                              <CheckCheck className="w-3.5 h-3.5" strokeWidth={2} />
                              <span>Dibaca</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5" title="Terkirim">
                              <Check className="w-3.5 h-3.5" strokeWidth={2} />
                              <span>Terkirim</span>
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {isFailed && (
                      <div className="mt-2 pt-1.5 border-t border-status-cancel-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-status-cancel">
                        <span className="inline-flex items-center gap-1 min-w-0 break-words">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          <span>{msg.errorMessage || 'Gagal mengirim pesan'}</span>
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void sendText(msg.body, msg.id)}
                            disabled={isSending || !canSend}
                            aria-label="Kirim ulang pesan gagal"
                            className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" strokeWidth={2} />
                            <span>Kirim Ulang</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissFailed(msg.id)}
                            aria-label="Hapus pesan gagal"
                            className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {hasUnseenBelow && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            aria-label="Lompat ke pesan terbaru"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 h-8 px-3 rounded-full bg-primary text-white text-[12px] font-medium shadow-md inline-flex items-center gap-1.5 hover:bg-primary-hover cursor-pointer transition-colors"
          >
            <ArrowDown className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Pesan baru</span>
          </button>
        )}
      </div>

      {/* Composer or Leader read-only monitoring banner */}
      {dataState === 'ready' && (
        <div className="border-t border-border bg-white px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shrink-0">
          {canSend ? (
            <form onSubmit={handleSubmit} className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraftForCurrentWo(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Tulis pesan..."
                aria-label="Tulis pesan LiveChat"
                maxLength={4000}
                className="flex-1 min-h-[40px] max-h-[108px] px-3 py-2 text-[13px] leading-[1.45] bg-canvas border border-border rounded-[10px] text-ink placeholder:text-ink-muted resize-none overflow-y-auto focus:bg-white focus:border-primary transition-colors"
              />
              <button
                type="submit"
                disabled={!draft.trim() || isSending}
                aria-label={isSending ? 'Mengirim pesan' : 'Kirim pesan'}
                className="min-h-[40px] min-w-[40px] px-3.5 bg-primary hover:bg-primary-hover disabled:bg-border disabled:text-ink-muted disabled:cursor-not-allowed text-white rounded-[10px] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                ) : (
                  <Send className="w-4 h-4" strokeWidth={1.75} />
                )}
                <span className="hidden sm:inline">{isSending ? 'Mengirim...' : 'Kirim'}</span>
              </button>
            </form>
          ) : (
            <div
              role="note"
              aria-label="Mode pantau baca saja"
              className="flex items-center gap-2.5 rounded-[10px] border border-lilac-soft/70 bg-primary-soft px-3 py-2.5 text-[12px] text-deep"
            >
              <Eye className="w-4 h-4 text-primary shrink-0" strokeWidth={1.75} />
              <span>
                <strong>Mode pantau:</strong> peran Leader hanya dapat membaca percakapan dalam cakupannya dan tidak dapat mengirim pesan.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
