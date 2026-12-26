import { AlertCircle, Check, CheckCheck, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import type { ChatMessageAttachment, ChatMessageItem } from '../../types/app';
import { ChatAttachmentGrid } from './ChatAttachmentGrid';
import { ChatCategoryBadge } from './ChatCategoryBadge';
import { formatMessageTimeWIB, formatRoleLabel, getInitials } from './chatUtils';

interface ChatMessageBubbleProps {
  msg: ChatMessageItem;
  isGroupStart: boolean;
  isGroupEnd: boolean;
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

function getBubbleRadiusClass(
  isSelf: boolean,
  isGroupStart: boolean,
  isGroupEnd: boolean,
): string {
  if (isGroupStart && isGroupEnd) return 'rounded-[24px]';
  if (isSelf) {
    if (isGroupStart) return 'rounded-[24px] rounded-br-[6px]';
    if (isGroupEnd) return 'rounded-[24px] rounded-tr-[6px]';
    return 'rounded-[24px] rounded-tr-[6px] rounded-br-[6px]';
  }
  if (isGroupStart) return 'rounded-[24px] rounded-bl-[6px]';
  if (isGroupEnd) return 'rounded-[24px] rounded-tl-[6px]';
  return 'rounded-[24px] rounded-tl-[6px] rounded-bl-[6px]';
}

export function ChatMessageBubble({
  msg,
  isGroupStart,
  isGroupEnd,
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
  const radiusClass = isFailed
    ? 'rounded-[24px] rounded-br-[6px]'
    : getBubbleRadiusClass(isSelf, isGroupStart, isGroupEnd);

  return (
    <div
      className={`flex items-end gap-2 ${isSelf ? 'justify-end' : 'justify-start'} ${
        !isGroupStart ? 'mt-[3px]' : isFirst ? 'mt-0' : 'mt-3.5'
      }`}
    >
      {/* Avatar pesan masuk hanya tampil pada pesan terakhir setiap kelompok */}
      {!isSelf &&
        (isGroupEnd ? (
          <div
            aria-hidden="true"
            style={{
              backgroundColor: 'var(--lc-bubble-avatar-bg)',
              color: 'var(--lc-bubble-avatar-fg)',
              borderColor: 'var(--lc-bubble-avatar-border)',
            }}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center text-[10.5px] font-semibold font-display shrink-0 shadow-xs"
            title={msg.senderName}
          >
            {getInitials(msg.senderName)}
          </div>
        ) : (
          <div className="w-8 shrink-0" aria-hidden="true" />
        ))}

      <div
        style={
          isFailed
            ? undefined
            : isSelf
              ? {
                  backgroundColor: 'var(--lc-bubble-out-bg)',
                  color: 'var(--lc-bubble-out-fg)',
                }
              : {
                  backgroundColor: 'var(--lc-bubble-in-bg)',
                  color: 'var(--lc-bubble-in-fg)',
                  borderColor: 'var(--lc-bubble-in-border)',
                }
        }
        className={`max-w-[84%] sm:max-w-[74%] px-4 py-2.5 shadow-sm transition-colors duration-200 ${radiusClass} ${
          isFailed
            ? 'bg-rose-900 border border-rose-400/60 text-rose-50'
            : isSelf
              ? ''
              : 'border'
        }`}
      >
        {!isSelf && isGroupStart && (
          <div className="flex items-center gap-1.5 mb-1 text-[11px] min-w-0">
            <span
              style={{ color: 'var(--lc-bubble-in-sender)' }}
              className="font-semibold truncate"
            >
              {msg.senderName}
            </span>
            {roleLabel && (
              <span
                style={{ color: 'var(--lc-bubble-in-meta)' }}
                className="text-[10.5px] font-medium leading-none shrink-0"
              >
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
          <p className="text-[13.5px] leading-[1.48] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {hasBody ? msg.body : '—'}
          </p>
        )}

        <div
          style={
            isFailed
              ? undefined
              : {
                  color: isSelf ? 'var(--lc-bubble-out-meta)' : 'var(--lc-bubble-in-meta)',
                }
          }
          className={`mt-1 flex items-center justify-end gap-1.5 text-[10.5px] tabular-nums ${
            isFailed ? 'text-rose-100' : ''
          }`}
        >
          <span>{formatMessageTimeWIB(msg.createdAt)}</span>
          {isSelf && !isFailed && (
            <>
              {isSendingMsg ? (
                <span className="inline-flex items-center gap-0.5" title="Mengirim">
                  <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2.2} />
                  <span>{hasAttachments ? 'Mengunggah' : 'Mengirim'}</span>
                </span>
              ) : isRead ? (
                <span
                  style={{ color: 'var(--lc-bubble-out-read)' }}
                  className="inline-flex items-center gap-0.5 font-medium"
                  title="Dibaca"
                >
                  <CheckCheck className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Dibaca</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5" title="Terkirim">
                  <Check className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Terkirim</span>
                </span>
              )}
            </>
          )}
        </div>

        {isFailed && (
          <div className="mt-2 pt-1.5 border-t border-rose-300/35 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-50">
            <span className="inline-flex items-center gap-1 min-w-0 break-words">
              <AlertCircle className="w-3.5 h-3.5 text-rose-200 shrink-0" strokeWidth={1.9} />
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
                className="inline-flex items-center gap-1 text-rose-100/90 hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3 h-3" strokeWidth={1.9} />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
