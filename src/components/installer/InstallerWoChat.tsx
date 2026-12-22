import { useCallback, useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatDateTimeWIB } from '../../lib/date';
import { canUserSendChatMessage } from '../../lib/chatOps';
import { fetchWoMessages, sendWoMessage } from '../../lib/workOrderDetails';
import type { WoMessageRecord } from '../../types/app';

interface InstallerWoChatProps {
  woId: string;
}

export function InstallerWoChat({ woId }: InstallerWoChatProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<WoMessageRecord[]>([]);
  const [state, setState] = useState<'ready' | 'unconfigured' | 'table_missing' | 'error'>('ready');
  const [messageError, setMessageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchWoMessages(woId);
    setMessages(res.items);
    setState(res.state);
    setMessageError(res.message);
    setLoading(false);
  }, [woId]);

  useEffect(() => {
    void load();
  }, [load]);

  const canSend = canUserSendChatMessage(user);

  const handleSend = async () => {
    if (!canSend) return;
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const res = await sendWoMessage(woId, text, user);
    setSending(false);
    if (res.ok) {
      setDraft('');
      await load();
    } else {
      setMessageError(res.error);
    }
  };

  return (
    <div className="bg-white border border-border rounded-[6px] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">Chat WO</h3>
        <button
          type="button"
          onClick={() => void load()}
          className="text-[12px] text-primary hover:underline cursor-pointer"
        >
          Muat ulang
        </button>
      </div>

      {loading ? (
        <p className="text-[12px] text-ink-muted">Memuat pesan...</p>
      ) : state !== 'ready' ? (
        <p className="text-[12px] text-status-pending">{messageError || 'Chat belum tersedia.'}</p>
      ) : messages.length === 0 ? (
        <p className="text-[12px] text-ink-muted">Belum ada pesan pada WO ini.</p>
      ) : (
        <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {messages.map((msg) => {
            const mine = Boolean(user?.id && msg.senderId === user.id);
            return (
              <li
                key={msg.id}
                className={`rounded-[10px] px-3 py-2 text-[13px] border ${
                  mine
                    ? 'bg-primary-soft border-lilac-soft text-deep ml-6'
                    : 'bg-white border-border text-ink mr-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted mb-0.5">
                  <span className="font-medium text-ink-secondary truncate">
                    {msg.senderName}
                    {msg.senderRole ? ` · ${msg.senderRole}` : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {msg.createdAt ? formatDateTimeWIB(msg.createdAt) : ''}
                  </span>
                </div>
                <p className="whitespace-pre-wrap break-words">{msg.body}</p>
              </li>
            );
          })}
        </ul>
      )}

      {messageError && state === 'ready' && (
        <p className="text-[12px] text-status-cancel">{messageError}</p>
      )}

      {canSend ? (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Tulis pesan untuk leader / dispatch..."
            className="flex-1 min-h-[42px] px-3 rounded-[8px] border border-border bg-white text-[13px] text-ink placeholder:text-ink-muted"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !draft.trim()}
            aria-label="Kirim pesan"
            className="min-h-[42px] px-3.5 rounded-[8px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <Send className="w-4 h-4" strokeWidth={1.75} />
            <span>Kirim</span>
          </button>
        </div>
      ) : (
        <div className="rounded-[8px] border border-border bg-primary-soft/60 px-3 py-2 text-[12px] text-ink-secondary">
          Mode pantau: peran Leader hanya dapat membaca percakapan.
        </div>
      )}
    </div>
  );
}
