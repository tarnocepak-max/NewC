import type { RefObject } from 'react';
import { MessageSquare } from 'lucide-react';
import type { WorkOrderRow } from '../../../types/app';
import { LiveChatThread } from '../../LiveChatThread';
import { LiveChatFullviewOverlay } from '../../chat/LiveChatFullviewOverlay';
import { CounterBadge } from '../../ui';
import { getWoStatusMeta } from './woDetailUtils';

interface WoLiveChatFabProps {
  unreadCount: number;
  onClick: () => void;
  /** Sembunyikan tombol melayang saat modal, fullview chat, kamera, scanner, atau keyboard terbuka */
  hidden?: boolean;
  /** Tinggi bilah aksi bawah yang terukur (px) agar tombol selalu berada di atas bilah tersebut */
  bottomOffsetPx?: number;
  /** Tinggi navigasi bawah AppShell (px) saat tampil di tablet/desktop */
  bottomNavOffsetPx?: number;
  /** Tampilkan hanya di tablet/desktop (>=768px), karena di HP tombol pindah ke header */
  desktopOnly?: boolean;
  /** Referensi tombol untuk pengembalian fokus keyboard saat panel ditutup */
  buttonRef?: RefObject<HTMLButtonElement | null>;
  /** Nama unik View Transitions API untuk morphing ke panel LiveChat WO */
  viewTransitionName?: string;
}

export function WoLiveChatFab({
  unreadCount,
  onClick,
  hidden = false,
  bottomOffsetPx = 96,
  bottomNavOffsetPx = 0,
  desktopOnly = false,
  buttonRef,
  viewTransitionName,
}: WoLiveChatFabProps) {
  if (hidden) return null;

  const safeUnread = Math.max(0, Math.floor(unreadCount));
  const label =
    safeUnread > 0
      ? `Buka LiveChat WO (${safeUnread} pesan belum dibaca)`
      : 'Buka LiveChat WO';
  const safeOffset = Math.max(12, Math.round(bottomOffsetPx)) + Math.max(0, Math.round(bottomNavOffsetPx));

  const positionStyle = desktopOnly
    ? {
        bottom: `calc(${safeOffset}px + 12px)`,
        right: 'max(12px, calc(50% - 360px - 62px))',
        ...(viewTransitionName ? { viewTransitionName } : {}),
      }
    : {
        bottom: `calc(${safeOffset}px + 12px)`,
        ...(viewTransitionName ? { viewTransitionName } : {}),
      };

  const buttonClass = desktopOnly
    ? 'hidden md:flex fixed z-fab w-12 h-12 rounded-full bg-primary hover:bg-primary-hover active:scale-95 text-white shadow-[var(--shadow-tactile-primary)] items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] duration-[120ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none'
    : 'fixed right-3 sm:right-5 z-fab w-13 h-13 rounded-full bg-primary hover:bg-primary-hover active:scale-95 text-white shadow-[var(--shadow-tactile-primary)] flex items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] duration-[120ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none';

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={positionStyle}
      className={buttonClass}
    >
      <MessageSquare className={desktopOnly ? 'w-5 h-5' : 'w-5.5 h-5.5'} strokeWidth={2} />
      {safeUnread > 0 && (
        <CounterBadge
          count={safeUnread}
          variant="neon-danger"
          solidSurface
          aria-hidden="true"
          className="absolute -top-1 -right-1"
        />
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
  /** Nama unik View Transitions API yang dipasangkan dengan WoLiveChatFab */
  panelViewTransitionName?: string;
  /** Elemen tombol pemicu untuk pengembalian fokus keyboard saat ditutup */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * LiveChatThread hanya di-mount saat panel terbuka (open === true)
 * sehingga pesan tidak pernah ditandai dibaca saat tertutup.
 * Menggunakan pembungkus bersama LiveChatFullviewOverlay:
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
  panelViewTransitionName,
  returnFocusRef,
}: WoLiveChatModalProps) {
  if (!open) return null;

  const statusMeta = getWoStatusMeta(workOrder);

  return (
    <LiveChatFullviewOverlay
      open={open}
      ariaLabel={`LiveChat Work Order ${workOrder.ticketCode || woId}`}
      onClose={onClose}
      sidePanelOnDesktop
      viewTransitionName={panelViewTransitionName}
      returnFocusRef={returnFocusRef}
    >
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
    </LiveChatFullviewOverlay>
  );
}
