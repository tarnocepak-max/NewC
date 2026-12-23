import { useEffect } from 'react';
import { MessageSquare, X } from 'lucide-react';
import type { WorkOrderRow } from '../../../types/app';
import { LiveChatThread } from '../../LiveChatThread';

interface WoLiveChatFabProps {
  unreadCount: number;
  onClick: () => void;
}

export function WoLiveChatFab({ unreadCount, onClick }: WoLiveChatFabProps) {
  const safeUnread = Math.max(0, Math.floor(unreadCount));
  const badgeText = safeUnread > 99 ? '99+' : String(safeUnread);
  const label =
    safeUnread > 0
      ? `Buka LiveChat WO (${safeUnread} pesan belum dibaca)`
      : 'Buka LiveChat WO';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="fixed right-3 sm:right-5 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-40 w-13 h-13 rounded-full bg-[#7135B5] hover:bg-[#5E2A99] active:scale-95 text-white shadow-[0_8px_24px_rgba(53,16,94,0.32)] flex items-center justify-center cursor-pointer transition-all"
    >
      <MessageSquare className="w-5.5 h-5.5" strokeWidth={2} />
      {safeUnread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#BA1A1A] border-2 border-white text-white text-[10.5px] font-bold tabular-nums leading-none flex items-center justify-center"
        >
          {badgeText}
        </span>
      )}
    </button>
  );
}

interface WoLiveChatModalProps {
  open: boolean;
  woId: string;
  workOrder: WorkOrderRow;
  onClose: () => void;
  onMessagesRead?: () => void;
  onMessageSent?: () => void;
}

/**
 * LiveChatThread hanya di-mount saat modal terbuka (open === true)
 * sehingga pesan tidak pernah ditandai dibaca saat modal tertutup.
 */
export function WoLiveChatModal({
  open,
  woId,
  workOrder,
  onClose,
  onMessagesRead,
  onMessageSent,
}: WoLiveChatModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1F1638]/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`LiveChat Work Order ${workOrder.ticketCode || woId}`}
        className="w-full sm:max-w-lg h-[88dvh] sm:h-[640px] max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E8DDFF] overflow-hidden flex flex-col shadow-[0_18px_48px_rgba(31,22,56,0.28)]"
      >
        <div className="px-4 py-2.5 bg-[#FAF5FF] border-b border-[#E8DDFF] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-[#7135B5] shrink-0" strokeWidth={2} />
            <span className="text-[13px] font-bold text-[#35105E] truncate">
              LiveChat WO · {workOrder.ticketCode || woId}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup LiveChat WO"
            className="w-8 h-8 rounded-lg bg-white hover:bg-[#EEDBFF] border border-[#E8DDFF] text-[#35105E] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col">
          <LiveChatThread
            woId={woId}
            workOrder={workOrder}
            isVisible={open}
            onMessagesRead={onMessagesRead}
            onMessageSent={onMessageSent}
          />
        </div>
      </section>
    </div>
  );
}
