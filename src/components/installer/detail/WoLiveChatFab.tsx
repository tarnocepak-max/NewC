import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare } from 'lucide-react';
import type { WorkOrderRow } from '../../../types/app';
import { LiveChatThread } from '../../LiveChatThread';
import { getWoStatusMeta } from './woDetailUtils';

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
      className="fixed right-3 sm:right-5 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-40 w-13 h-13 rounded-full bg-primary hover:bg-primary-hover active:scale-95 text-white shadow-[var(--shadow-tactile-primary)] flex items-center justify-center cursor-pointer transition-all"
    >
      <MessageSquare className="w-5.5 h-5.5" strokeWidth={2} />
      {safeUnread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-status-cancel border-2 border-surface text-white text-[10.5px] font-bold tabular-nums leading-none flex items-center justify-center"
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

let liveChatHistorySeq = 0;

function getCurrentLiveChatMarker(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state;
  if (state && typeof state === 'object' && '__moraLiveChatId' in state) {
    const val = (state as { __moraLiveChatId?: unknown }).__moraLiveChatId;
    return typeof val === 'number' ? val : null;
  }
  return null;
}

function pushLiveChatMarker(markerId: number) {
  if (typeof window === 'undefined') return;
  const base =
    window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {};
  window.history.pushState({ ...base, __moraLiveChatId: markerId }, '', window.location.href);
}

/**
 * LiveChatThread hanya di-mount saat panel terbuka (open === true)
 * sehingga pesan tidak pernah ditandai dibaca saat tertutup.
 * - Di HP (<768px): layar penuh 100dvh tanpa sudut membulat & tanpa blur.
 * - Di tablet & desktop (>=768px): panel samping kanan selebar 420px setinggi layar.
 * - Mendukung tombol Kembali Android (History API) dan penyesuaian keyboard (visualViewport).
 */
export function WoLiveChatModal({
  open,
  woId,
  workOrder,
  onClose,
  onMessagesRead,
  onMessageSent,
}: WoLiveChatModalProps) {
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);

  onCloseRef.current = onClose;
  openRef.current = open;

  // Kunci scroll halaman belakang di HP (<768px) saat chat fullview terbuka
  useEffect(() => {
    if (!open || typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window.innerWidth >= 768) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Sinkronkan tinggi container dengan visualViewport agar kolom ketik aman saat keyboard muncul
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      setViewportStyle(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      setViewportStyle(null);
      return;
    }

    const syncViewport = () => {
      if (window.innerWidth >= 768) {
        setViewportStyle(null);
        return;
      }
      setViewportStyle({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.max(240, Math.round(vv.height)),
      });
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [open]);

  // Tombol Escape untuk menutup panel
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Tombol Kembali Android melalui History API agar menutup chat, bukan keluar dari Detail WO
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const markerId = ++liveChatHistorySeq;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushLiveChatMarker(markerId);

    const handlePopState = () => {
      if (!openRef.current || !pushedHistoryRef.current) return;
      closedViaPopRef.current = true;
      pushedHistoryRef.current = false;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      const needsBack =
        pushedHistoryRef.current &&
        !closedViaPopRef.current &&
        getCurrentLiveChatMarker() === markerId;
      pushedHistoryRef.current = false;
      if (needsBack) {
        window.history.back();
      }
    };
  }, [open]);

  if (!open) return null;

  const statusMeta = getWoStatusMeta(workOrder);
  const inlineViewportClass = viewportStyle ? '' : 'h-[100dvh]';

  const overlay = (
    <div
      className="fixed inset-0 z-50 pointer-events-none"
      aria-live="polite"
    >
      {/* Latar klik-untuk-tutup hanya di tablet/desktop (tanpa blur) agar Detail WO tetap terlihat */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="hidden md:block fixed inset-0 bg-deep/20 pointer-events-auto"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`LiveChat Work Order ${workOrder.ticketCode || woId}`}
        data-testid="livechat-fullview-panel"
        style={
          viewportStyle
            ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
            : undefined
        }
        className={`pointer-events-auto fixed inset-x-0 top-0 ${inlineViewportClass} w-full md:inset-y-0 md:left-auto md:right-0 md:h-[100dvh] md:w-[420px] md:max-w-[95vw] md:border-l md:border-border md:shadow-2xl rounded-none bg-white flex flex-col overflow-hidden`}
      >
        <div className="flex-1 min-h-0 flex flex-col bg-white">
          <LiveChatThread
            woId={woId}
            workOrder={workOrder}
            isVisible={open}
            compact
            woStatusLabel={statusMeta.label}
            woStatusClassName={statusMeta.className}
            onBack={onClose}
            onMessagesRead={onMessagesRead}
            onMessageSent={onMessageSent}
          />
        </div>
      </aside>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
}
