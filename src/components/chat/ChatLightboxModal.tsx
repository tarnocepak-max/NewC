import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { formatBytesCompact, getChatAttachmentSignedUrl } from '../../lib/chatAttachments';
import type { ChatMessageAttachment } from '../../types/app';
import type { LiveChatTheme } from './LiveChatThemeContext';

export interface ChatLightboxState {
  attachments: ChatMessageAttachment[];
  index: number;
  initialUrl?: string;
}

interface ChatLightboxModalProps {
  state: ChatLightboxState | null;
  liveChatTheme?: LiveChatTheme;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

export function ChatLightboxModal({ state, liveChatTheme = 'dark', onClose, onChangeIndex }: ChatLightboxModalProps) {
  const isDark = liveChatTheme === 'dark';
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const current = state ? state.attachments[state.index] : undefined;
  const total = state?.attachments.length ?? 0;

  useEffect(() => {
    if (!state || !current || typeof document === 'undefined') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
      if (total > 1 && e.key === 'ArrowLeft') onChangeIndex((state.index - 1 + total) % total);
      if (total > 1 && e.key === 'ArrowRight') onChangeIndex((state.index + 1) % total);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [state, current, total, onClose, onChangeIndex]);

  useEffect(() => {
    if (!current || !state) {
      setUrl(null);
      return;
    }
    if (current.path.startsWith('blob:')) {
      setUrl(current.path);
      setLoading(false);
      return;
    }
    if (state.initialUrl) {
      setUrl(state.initialUrl);
    }
    let cancelled = false;
    setLoading(true);
    void getChatAttachmentSignedUrl(current.path).then((signed) => {
      if (cancelled) return;
      setUrl(signed);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [current, state]);

  if (!state || !current) return null;

  const metaParts = [
    total > 1 ? `${state.index + 1}/${total}` : null,
    current.fileName || null,
    current.sizeBytes > 0 ? formatBytesCompact(current.sizeBytes) : null,
  ].filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau foto LiveChat"
      data-livechat-theme={liveChatTheme}
      className={`fixed inset-0 z-lightbox backdrop-blur-xs flex flex-col items-center justify-center p-4 ${
        isDark ? 'bg-[#0F0A1C]/92' : 'bg-[#2A1538]/82'
      }`}
      onClick={onClose}
    >
      <div
        className="absolute top-3 right-3 left-3 flex items-center justify-between gap-3 pointer-events-none"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[12px] text-white/90 tabular-nums truncate pointer-events-auto">
          {metaParts.join(' · ')}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pratinjau foto"
          className="pointer-events-auto w-[44px] h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" strokeWidth={2} />
        </button>
      </div>

      <div
        className="relative max-w-full max-h-[82dvh] flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((state.index - 1 + total) % total)}
            aria-label="Foto sebelumnya"
            className="hidden sm:inline-flex mr-3 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <ChevronLeft className="w-5 h-5" strokeWidth={2} />
          </button>
        )}

        {url ? (
          <img
            src={url}
            alt={current.fileName || 'Pratinjau foto'}
            referrerPolicy="no-referrer"
            className="max-w-[90vw] sm:max-w-[78vw] max-h-[80dvh] rounded-lg object-contain shadow-2xl"
          />
        ) : loading ? (
          <div className="w-64 h-48 rounded-lg skeleton-shimmer-dark" />
        ) : (
          <div className="w-64 h-48 rounded-lg bg-slate-900 border border-white/15 flex flex-col items-center justify-center gap-2 text-slate-300 text-[12px]">
            <ImageOff className="w-6 h-6" strokeWidth={1.8} />
            <span>Foto tidak dapat dimuat</span>
          </div>
        )}

        {total > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((state.index + 1) % total)}
            aria-label="Foto berikutnya"
            className="hidden sm:inline-flex ml-3 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <ChevronRight className="w-5 h-5" strokeWidth={2} />
          </button>
        )}
      </div>

      {total > 1 && (
        <div
          className="flex sm:hidden items-center gap-4 mt-4"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onChangeIndex((state.index - 1 + total) % total)}
            aria-label="Foto sebelumnya"
            className="w-10 h-10 rounded-full bg-white/15 text-white inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" strokeWidth={2} />
          </button>
          <span className="text-[12px] text-slate-200 tabular-nums">
            {state.index + 1} / {total}
          </span>
          <button
            type="button"
            onClick={() => onChangeIndex((state.index + 1) % total)}
            aria-label="Foto berikutnya"
            className="w-10 h-10 rounded-full bg-white/15 text-white inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
}
