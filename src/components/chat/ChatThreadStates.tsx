import { RefreshCw, ShieldAlert } from 'lucide-react';

export type ChatDataState = 'ready' | 'unconfigured' | 'table_missing' | 'error' | 'forbidden';

interface ChatThreadStatesProps {
  loading: boolean;
  dataState: ChatDataState;
  stateMessage: string | null;
  canSend: boolean;
  isEmpty: boolean;
  onRetryLoad: () => void;
}

export function ChatThreadStates({
  loading,
  dataState,
  stateMessage,
  canSend,
  isEmpty,
  onRetryLoad,
}: ChatThreadStatesProps) {
  if (loading) {
    return (
      <div className="space-y-3 py-2" aria-label="Memuat pesan">
        <div className="flex items-start gap-2">
          <div className="w-7 h-7 rounded-full bg-white/10 animate-pulse shrink-0" />
          <div className="w-2/3 max-w-[260px] h-14 rounded-2xl rounded-tl-[4px] bg-[#15233E] border border-[#26395E] animate-pulse" />
        </div>
        <div className="flex justify-end">
          <div className="w-1/2 max-w-[220px] h-12 rounded-2xl rounded-tr-[4px] bg-[#2563EB]/35 animate-pulse" />
        </div>
        <div className="flex items-start gap-2">
          <div className="w-7 h-7 rounded-full bg-white/10 animate-pulse shrink-0" />
          <div className="w-3/5 max-w-[240px] h-16 rounded-2xl rounded-tl-[4px] bg-[#15233E] border border-[#26395E] animate-pulse" />
        </div>
      </div>
    );
  }

  if (dataState === 'forbidden') {
    return (
      <div className="my-8 mx-auto max-w-md rounded-2xl border border-rose-400/30 bg-rose-950/60 px-4 py-4 text-[13px] text-rose-100 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 mt-0.5 text-rose-300 shrink-0" strokeWidth={1.85} />
        <div className="space-y-1">
          <p className="font-semibold">Akses percakapan dibatasi</p>
          <p className="text-[12px] text-rose-200/90 leading-relaxed">{stateMessage}</p>
        </div>
      </div>
    );
  }

  if (dataState !== 'ready') {
    return (
      <div className="my-8 mx-auto max-w-md rounded-2xl border border-[#26395E] bg-[#15233E] px-4 py-4 text-[13px] text-[#F1F5F9] space-y-3">
        <div className="space-y-1">
          <p className="font-semibold">
            {dataState === 'table_missing' ? 'Tabel chat belum tersedia' : 'Gagal memuat percakapan'}
          </p>
          <p className="text-[12px] text-slate-300 leading-relaxed">
            {stateMessage || 'Terjadi kendala saat mengambil riwayat pesan.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRetryLoad}
          className="min-h-[38px] px-3.5 rounded-[10px] bg-gradient-to-br from-[#3B82F6] to-[#2563EB] hover:opacity-95 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-opacity"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="my-10 mx-auto max-w-sm rounded-2xl border border-[#26395E] bg-[#15233E]/90 px-5 py-6 text-center space-y-1">
        <p className="text-[13px] font-semibold text-[#F1F5F9]">Belum ada pesan</p>
        <p className="text-[12px] text-slate-300 leading-relaxed">
          {canSend
            ? 'Kirim pesan pertama untuk memulai koordinasi pada Work Order ini.'
            : 'Belum ada aktivitas percakapan pada Work Order ini.'}
        </p>
      </div>
    );
  }

  return null;
}
