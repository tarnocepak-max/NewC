import { RefreshCw, ShieldAlert } from 'lucide-react';
import type { LiveChatTheme } from './LiveChatThemeContext';

export type ChatDataState = 'ready' | 'unconfigured' | 'table_missing' | 'error' | 'forbidden';

interface ChatThreadStatesProps {
  loading: boolean;
  dataState: ChatDataState;
  stateMessage: string | null;
  canSend: boolean;
  isEmpty: boolean;
  theme?: LiveChatTheme;
  onRetryLoad: () => void;
}

export function ChatThreadStates({
  loading,
  dataState,
  stateMessage,
  canSend,
  isEmpty,
  theme = 'light',
  onRetryLoad,
}: ChatThreadStatesProps) {
  const isDark = theme === 'dark';
  const shimmerClass = isDark ? 'skeleton-shimmer-dark' : 'lc-skeleton-light';

  if (loading) {
    return (
      <div className="space-y-3 py-2" aria-label="Memuat pesan">
        <div className="flex items-end gap-2">
          <div className={`w-8 h-8 rounded-full ${shimmerClass} shrink-0`} />
          <div className={`w-2/3 max-w-[260px] h-14 rounded-[24px] rounded-bl-[6px] ${shimmerClass}`} />
        </div>
        <div className="flex justify-end">
          <div className={`w-1/2 max-w-[220px] h-12 rounded-[24px] rounded-br-[6px] ${shimmerClass}`} />
        </div>
        <div className="flex items-end gap-2">
          <div className={`w-8 h-8 rounded-full ${shimmerClass} shrink-0`} />
          <div className={`w-3/5 max-w-[240px] h-16 rounded-[24px] rounded-tl-[6px] ${shimmerClass}`} />
        </div>
      </div>
    );
  }

  if (dataState === 'forbidden') {
    return (
      <div
        className={`my-8 mx-auto max-w-md rounded-[20px] border px-4 py-4 text-[13px] flex items-start gap-2.5 backdrop-blur-xs shadow-sm ${
          isDark
            ? 'border-rose-400/35 bg-rose-950/75 text-rose-100'
            : 'border-rose-300 bg-white/90 text-rose-900'
        }`}
      >
        <ShieldAlert
          className={`w-4 h-4 mt-0.5 shrink-0 ${isDark ? 'text-rose-300' : 'text-rose-600'}`}
          strokeWidth={1.9}
        />
        <div className="space-y-1">
          <p className="font-semibold">Akses percakapan dibatasi</p>
          <p className={`text-[12px] leading-relaxed ${isDark ? 'text-rose-200/90' : 'text-rose-800'}`}>
            {stateMessage}
          </p>
        </div>
      </div>
    );
  }

  if (dataState !== 'ready') {
    return (
      <div
        style={{
          backgroundColor: 'var(--lc-state-bg)',
          borderColor: 'var(--lc-state-border)',
          color: 'var(--lc-state-fg)',
        }}
        className="my-8 mx-auto max-w-md rounded-[20px] border px-4 py-4 text-[13px] space-y-3 backdrop-blur-xs shadow-sm"
      >
        <div className="space-y-1">
          <p className="font-semibold">
            {dataState === 'table_missing' ? 'Tabel chat belum tersedia' : 'Gagal memuat percakapan'}
          </p>
          <p
            style={{ color: 'var(--lc-state-muted)' }}
            className="text-[12px] leading-relaxed"
          >
            {stateMessage || 'Terjadi kendala saat mengambil riwayat pesan.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRetryLoad}
          style={{
            backgroundColor: 'var(--lc-accent-bg)',
            color: 'var(--lc-accent-fg)',
          }}
          className="min-h-[40px] px-4 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div
        style={{
          backgroundColor: 'var(--lc-state-bg)',
          borderColor: 'var(--lc-state-border)',
          color: 'var(--lc-state-fg)',
        }}
        className="my-10 mx-auto max-w-sm rounded-[24px] border px-5 py-6 text-center space-y-1 backdrop-blur-xs shadow-sm"
      >
        <p className="text-[14px] font-semibold font-display">Belum ada pesan</p>
        <p
          style={{ color: 'var(--lc-state-muted)' }}
          className="text-[12.5px] leading-relaxed"
        >
          {canSend
            ? 'Kirim pesan pertama untuk memulai koordinasi pada Work Order ini.'
            : 'Belum ada aktivitas percakapan pada Work Order ini.'}
        </p>
      </div>
    );
  }

  return null;
}
