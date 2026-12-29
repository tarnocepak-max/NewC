import { AlertCircle, Loader2, X } from 'lucide-react';
import { formatBytesCompact, MAX_ATTACHMENTS_PER_MESSAGE } from '../../lib/chatAttachments';
import type { DraftChatAttachment } from '../../types/app';
import type { LiveChatTheme } from './LiveChatThemeContext';

interface ChatAttachmentDraftBarProps {
  draftAttachments: DraftChatAttachment[];
  attachmentError: string | null;
  isPreparing?: boolean;
  isSending: boolean;
  theme?: LiveChatTheme;
  onRemoveAttachment: (attachmentId: string) => void;
  onClearAttachmentError: () => void;
}

export function ChatAttachmentDraftBar({
  draftAttachments,
  attachmentError,
  isPreparing = false,
  isSending,
  theme = 'light',
  onRemoveAttachment,
  onClearAttachmentError,
}: ChatAttachmentDraftBarProps) {
  const isDark = theme === 'dark';

  return (
    <>
      {attachmentError && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-[16px] border px-3 py-2 text-[12px] backdrop-blur-xs ${
            isDark
              ? 'border-rose-400/40 bg-rose-950/85 text-rose-100'
              : 'border-rose-200 bg-rose-50/95 text-rose-800'
          }`}
        >
          <span className="inline-flex items-start gap-1.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
            <span>{attachmentError}</span>
          </span>
          <button
            type="button"
            onClick={onClearAttachmentError}
            aria-label="Tutup pesan kesalahan lampiran"
            className={`cursor-pointer shrink-0 ${
              isDark ? 'text-rose-200 hover:text-white' : 'text-rose-600 hover:text-rose-900'
            }`}
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
      )}

      {isPreparing && (
        <div
          role="status"
          style={{
            backgroundColor: 'var(--lc-state-bg)',
            borderColor: 'var(--lc-state-border)',
            color: 'var(--lc-state-fg)',
          }}
          className="flex items-center gap-2 rounded-[16px] border px-3 py-1.5 text-[11.5px] backdrop-blur-xs"
        >
          <Loader2
            className="w-3.5 h-3.5 animate-spin shrink-0"
            style={{ color: isDark ? '#D8ADFF' : 'var(--color-primary)' }}
            strokeWidth={2}
          />
          <span>Menyiapkan & mengompres foto bila diperlukan...</span>
        </div>
      )}

      {draftAttachments.length > 0 && (
        <div
          style={{
            backgroundColor: 'var(--lc-state-bg)',
            borderColor: 'var(--lc-state-border)',
            color: 'var(--lc-state-fg)',
          }}
          className="space-y-1.5 rounded-[18px] border px-3 py-2.5 backdrop-blur-xs shadow-xs"
        >
          <div
            style={{ color: 'var(--lc-state-muted)' }}
            className="flex items-center justify-between gap-2 text-[11px]"
          >
            <span className="tabular-nums shrink-0 font-medium">
              Lampiran siap dikirim · {draftAttachments.length}/{MAX_ATTACHMENTS_PER_MESSAGE}
            </span>
            <span className="truncate">JPG, PNG, WebP · maks 5 MB</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {draftAttachments.map((item) => (
              <div
                key={item.id}
                style={{ borderColor: 'var(--lc-modal-border)' }}
                className="relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border bg-black/10"
              >
                <img src={item.previewUrl} alt={item.fileName} className="w-full h-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1 py-0.5 text-[9.5px] text-white tabular-nums truncate">
                  {formatBytesCompact(item.sizeBytes)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(item.id)}
                  disabled={isSending}
                  aria-label={`Hapus foto ${item.fileName}`}
                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3 h-3" strokeWidth={2.4} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
