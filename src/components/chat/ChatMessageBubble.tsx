import { AlertCircle, Check, CheckCheck, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import type { ChatMessageAttachment, ChatMessageItem } from '../../types/app';
import { ChatAttachmentGrid } from './ChatAttachmentGrid';
import { ChatCategoryBadge } from './ChatCategoryBadge';
import { formatMessageTimeWIB, formatRoleLabel, getInitials } from './chatUtils';

interface ChatMessageBubbleProps {
  msg: ChatMessageItem;
  grouped: boolean;
  isFirst: boolean;
  currentUserId: string | null;
  canSend: boolean;
  isSending: boolean;
  onRetrySend: (msg: ChatMessageItem) => void;
  onDismissFailed: (tempId: string) => void;
  onPreviewAttachment: (
    attachments: ChatMessageAttachment[],
    index: number,
    resolvedUrl?: string,
  ) => void;
}

export function ChatMessageBubble({
  msg,
  grouped,
  isFirst,
  currentUserId,
  canSend,
  isSending,
  onRetrySend,
  onDismissFailed,
  onPreviewAttachment,
}: ChatMessageBubbleProps) {
  const isSelf = Boolean(currentUserId && msg.senderId === currentUserId) || Boolean(msg.clientTempId);
  const isFailed = msg.deliveryState === 'failed';
  const isSendingMsg = msg.deliveryState === 'sending';
  const isRead = msg.deliveryState === 'read';
  const roleLabel = formatRoleLabel(msg.senderRole);
  const attachments = msg.attachments ?? [];
  const hasAttachments = attachments.length > 0;
  const hasBody = Boolean(msg.body && msg.body.trim().length > 0);

  return (
    <div
      className={`flex items-start gap-2 ${isSelf ? 'justify-end' : 'justify-start'} ${
        grouped ? 'mt-1' : isFirst ? 'mt-0' : 'mt-3'
      }`}
    >
      {!isSelf &&
        (grouped ? (
          <div className="w-7 shrink-0" aria-hidden="true" />
        ) : (
          <div
            aria-hidden="true"
            className="w-7 h-7 rounded-full bg-[#1E3A5F] border border-[#26395E] text-[#E2E8F0] inline-flex items-center justify-center text-[10px] font-semibold font-display shrink-0 mt-0.5"
          >
            {getInitials(msg.senderName)}
          </div>
        ))}

      <div
        className={`max-w-[85%] sm:max-w-[74%] px-3.5 py-2 rounded-2xl shadow-sm ${
          isFailed
            ? 'rounded-tr-[4px] bg-rose-950/90 border border-rose-400/50 text-rose-50'
            : isSelf
              ? 'rounded-tr-[4px] bg-gradient-to-br from-[#2563EB] to-[#4338CA] text-white'
              : 'rounded-tl-[4px] bg-[#15233E] border border-[#26395E] text-[#F1F5F9]'
        }`}
      >
        {!isSelf && !grouped && (
          <div className="flex items-center gap-1.5 mb-1 text-[11px] min-w-0">
            <span className="font-semibold text-sky-300 truncate">{msg.senderName}</span>
            {roleLabel && (
              <span className="text-[10.5px] font-medium text-slate-300 leading-none shrink-0">
                · {roleLabel}
              </span>
            )}
          </div>
        )}

        <ChatCategoryBadge category={msg.category} isSelf={isSelf} />

        {hasAttachments && (
          <ChatAttachmentGrid
            attachments={attachments}
            hasBody={hasBody}
            onPreview={onPreviewAttachment}
          />
        )}

        {(hasBody || !hasAttachments) && (
          <p className="text-[13px] leading-[1.45] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {hasBody ? msg.body : '—'}
          </p>
        )}

        <div
          className={`mt-1 flex items-center justify-end gap-1.5 text-[10.5px] tabular-nums ${
            isFailed ? 'text-rose-200' : isSelf ? 'text-white/80' : 'text-slate-400'
          }`}
        >
          <span>{formatMessageTimeWIB(msg.createdAt)}</span>
          {isSelf && !isFailed && (
            <>
              {isSendingMsg ? (
                <span className="inline-flex items-center gap-0.5" title="Mengirim">
                  <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} />
                  <span>{hasAttachments ? 'Mengunggah' : 'Mengirim'}</span>
                </span>
              ) : isRead ? (
                <span
                  className="inline-flex items-center gap-0.5 text-sky-200 font-medium"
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
          <div className="mt-2 pt-1.5 border-t border-rose-400/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-100">
            <span className="inline-flex items-center gap-1 min-w-0 break-words">
              <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" strokeWidth={1.85} />
              <span>{msg.errorMessage || 'Gagal mengirim pesan'}</span>
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onRetrySend(msg)}
                disabled={isSending || !canSend}
                aria-label="Kirim ulang pesan gagal"
                className="inline-flex items-center gap-1 font-semibold underline hover:opacity-85 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={2} />
                <span>Kirim Ulang</span>
              </button>
              <button
                type="button"
                onClick={() => onDismissFailed(msg.id)}
                aria-label="Hapus pesan gagal"
                className="inline-flex items-center gap-1 text-rose-200/80 hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3 h-3" strokeWidth={1.8} />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
