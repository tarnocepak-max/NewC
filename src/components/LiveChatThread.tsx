import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, CheckCheck, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { formatDateTimeWIB } from '../lib/date';
import {
  fetchWoChatMessages,
  markWoMessagesAsRead,
  sendWoChatMessage,
  subscribeWoChatRealtime,
} from '../lib/chatOps';
import { useAuth } from '../context/AuthContext';
import type { ChatMessageItem } from '../types/app';

interface LiveChatThreadProps {
  woId: string;
  compact?: boolean;
  onMessagesRead?: () => void;
  onMessageSent?: () => void;
}

export function LiveChatThread({
  woId,
  compact = false,
  onMessagesRead,
  onMessageSent,
}: LiveChatThreadProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [failedLocal, setFailedLocal] = useState<ChatMessageItem[]>([]);
  const [dataState, setDataState] = useState<'ready' | 'unconfigured' | 'table_missing' | 'error'>('ready');
  const [stateMessage, setStateMessage] = useState<string | null>(null);
  const [readsTableMissing, setReadsTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const userId = user?.id ?? null;

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!woId) return;
      if (!silent) setLoading(true);
      const res = await fetchWoChatMessages(woId, userId);
      setDataState(res.state);
      setStateMessage(res.message);
      setReadsTableMissing(res.readsTableMissing);

      if (res.state === 'ready') {
        setMessages(res.items);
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
            void markWoMessagesAsRead(woId, unreadIds, userId).then(() => {
              onMessagesRead?.();
            });
          }
        }
      }
      if (!silent) setLoading(false);
    },
    [woId, userId, onMessagesRead],
  );

  useEffect(() => {
    setFailedLocal([]);
    setDraft('');
    void loadMessages(false);
  }, [loadMessages]);

  useEffect(() => {
    if (!woId) return;
    const unsubscribe = subscribeWoChatRealtime({
      woId,
      onMessageEvent: () => void loadMessages(true),
      onReadEvent: () => void loadMessages(true),
    });
    return unsubscribe;
  }, [woId, loadMessages]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, failedLocal.length]);

  const sendText = async (text: string, retryTempId?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const tempId = retryTempId || `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const optimistic: ChatMessageItem = {
      id: tempId,
      clientTempId: tempId,
      woId,
      senderId: userId,
      senderName: user?.fullName || user?.email || 'Anda',
      senderRole: user?.role || '',
      body: trimmed,
      createdAt: new Date().toISOString(),
      deliveryState: 'sending',
      readByIds: [],
      errorMessage: null,
    };

    if (retryTempId) {
      setFailedLocal((prev) => prev.map((m) => (m.id === retryTempId ? optimistic : m)));
    } else {
      setFailedLocal((prev) => [...prev, optimistic]);
      setDraft('');
    }

    setSending(true);
    const res = await sendWoChatMessage(woId, trimmed, user);
    setSending(false);

    if (!res.ok) {
      setFailedLocal((prev) =>
        prev.map((m) =>
          m.id === tempId
            ? {
                ...m,
                deliveryState: 'failed',
                errorMessage: res.error || 'Gagal mengirim pesan.',
              }
            : m,
        ),
      );
      return;
    }

    setFailedLocal((prev) => prev.filter((m) => m.id !== tempId));
    if (res.message) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message!.id)) return prev;
        return [...prev, res.message!];
      });
    }
    onMessageSent?.();
    void loadMessages(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    void sendText(draft);
  };

  const handleDismissFailed = (tempId: string) => {
    setFailedLocal((prev) => prev.filter((m) => m.id !== tempId));
  };

  const combinedMessages = [...messages, ...failedLocal];

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border shrink-0">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-ink">
            {compact ? 'Chat Tiket (Realtime)' : 'Percakapan Work Order'}
          </h3>
          {readsTableMissing && (
            <p className="text-[11px] text-status-pending">
              Tabel message_reads belum tersedia; status dibaca tidak disimpan.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadMessages(false)}
          className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
          <span>Muat Ulang</span>
        </button>
      </div>

      <div className="flex-1 min-h-[220px] overflow-y-auto py-3 space-y-2.5 pr-1">
        {loading ? (
          <div className="py-8 text-center text-[13px] text-ink-muted">Memuat pesan...</div>
        ) : dataState !== 'ready' ? (
          <div className="border border-border bg-secondary rounded-[6px] px-3.5 py-4 text-[13px] text-ink-secondary">
            <p className="font-semibold text-ink mb-1">
              {dataState === 'table_missing' ? 'Tabel chat belum tersedia' : 'Tidak dapat memuat chat'}
            </p>
            <p>{stateMessage}</p>
          </div>
        ) : combinedMessages.length === 0 ? (
          <div className="border border-border bg-secondary rounded-[6px] px-3.5 py-6 text-center text-[13px] text-ink-muted">
            Belum ada pesan pada tiket ini. Mulai percakapan dengan menulis pesan di bawah.
          </div>
        ) : (
          combinedMessages.map((msg) => {
            const isSelf = Boolean(userId && msg.senderId === userId) || Boolean(msg.clientTempId);
            const isFailed = msg.deliveryState === 'failed';
            const isSending = msg.deliveryState === 'sending';
            const isRead = msg.deliveryState === 'read';

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] border rounded-[6px] px-3 py-2 space-y-1 ${
                    isFailed
                      ? 'border-status-cancel-border bg-status-cancel-bg'
                      : isSelf
                        ? 'border-lilac-soft bg-secondary'
                        : 'border-border bg-secondary'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px] text-ink-muted">
                    <span className="font-medium text-ink-secondary truncate">
                      {isSelf ? 'Anda' : msg.senderName}
                      {msg.senderRole ? ` · ${msg.senderRole}` : ''}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {formatDateTimeWIB(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-[13px] text-ink whitespace-pre-wrap break-words">
                    {msg.body || '—'}
                  </p>
                  {isSelf && (
                    <div className="flex items-center justify-end gap-2 pt-0.5 text-[11px]">
                      {isFailed ? (
                        <div className="flex flex-wrap items-center justify-end gap-2 text-status-cancel">
                          <span>{msg.errorMessage || 'Gagal mengirim'}</span>
                          <button
                            type="button"
                            onClick={() => void sendText(msg.body, msg.id)}
                            className="inline-flex items-center gap-1 font-semibold underline hover:text-status-cancel cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                            <span>Kirim Ulang</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissFailed(msg.id)}
                            className="text-ink-muted hover:text-ink cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      ) : isSending ? (
                        <span className="text-ink-muted">Mengirim...</span>
                      ) : isRead ? (
                        <span className="inline-flex items-center gap-1 text-status-done font-medium">
                          <CheckCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Dibaca</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-ink-secondary">
                          <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Terkirim</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {dataState === 'ready' && (
        <form
          onSubmit={handleSubmit}
          className="pt-2.5 border-t border-border space-y-2 shrink-0"
        >
          <textarea
            rows={compact ? 2 : 2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (draft.trim() && !sending) void sendText(draft);
              }
            }}
            placeholder="Tulis pesan untuk tiket ini... (Ctrl+Enter kirim)"
            className="w-full px-2.5 py-2 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted resize-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-ink-muted">
              Tekan Ctrl+Enter untuk kirim cepat
            </span>
            <button
              type="submit"
              disabled={!draft.trim()}
              className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kirim</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
