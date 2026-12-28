import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenChrome } from '../../context/FullscreenChromeContext';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';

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

export interface LiveChatFullviewOverlayProps {
  open: boolean;
  ariaLabel: string;
  onClose: () => void;
  /** Nonaktifkan handler Escape sementara ketika modal anak (mis. Info WO) sedang terbuka */
  suspendEscape?: boolean;
  /** Di tablet/desktop (>=768px), tampilkan sebagai side panel kanan 420px */
  sidePanelOnDesktop?: boolean;
  /** Jangan dorong marker History API (opsional untuk konteks pengujian) */
  disableHistory?: boolean;
  /** Nama unik View Transitions API untuk morphing tombol ke panel */
  viewTransitionName?: string;
  /** Elemen tombol pemicu untuk pengembalian fokus keyboard saat overlay ditutup */
  returnFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * Pembungkus layar penuh bersama untuk LiveChat (dipakai Detail WO & menu LiveChat HP <768px):
 * - Portal ke document.body dengan z-modal sehingga header aplikasi & navigasi bawah tertutup penuh.
 * - Mengunci scroll halaman belakang di HP (<768px).
 * - Menyinkronkan tinggi panel dengan visualViewport agar kolom ketik aman saat keyboard Android muncul.
 * - Mendukung tombol Kembali Android melalui History API dan tombol Escape.
 */
export function LiveChatFullviewOverlay({
  open,
  ariaLabel,
  onClose,
  suspendEscape = false,
  sidePanelOnDesktop = true,
  disableHistory = false,
  viewTransitionName,
  returnFocusRef,
  children,
}: LiveChatFullviewOverlayProps) {
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  const suspendEscapeRef = useRef(suspendEscape);
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);
  const panelTransition = usePresenceTransition(open, 200);
  useFullscreenChrome(open);

  onCloseRef.current = onClose;
  openRef.current = open;
  suspendEscapeRef.current = suspendEscape;

  // Pindahkan fokus keyboard ke panel saat dibuka dan kembalikan ke tombol pemicu saat ditutup
  useEffect(() => {
    if (typeof document === 'undefined' || !open) return;
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rafId = window.requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      const target = returnFocusRef?.current ?? prevFocusRef.current;
      if (target && target.isConnected) {
        window.requestAnimationFrame(() => {
          if (target.isConnected) target.focus({ preventScroll: true });
        });
      }
      prevFocusRef.current = null;
    };
  }, [open, returnFocusRef]);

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

  // Tombol Escape pada bubble window agar modal anak (Lightbox/Info WO/Kamera) punya prioritas lebih dulu
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.defaultPrevented || suspendEscapeRef.current) return;
      // Abaikan bila masih ada modal anak LiveChat (lightbox / kamera) di atas overlay
      if (
        typeof document !== 'undefined' &&
        document.querySelector(
          '[aria-label="Pratinjau foto LiveChat"], [aria-label="Foto Kamera LiveChat"]',
        )
      ) {
        return;
      }
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Tombol Kembali Android melalui History API agar menutup thread, bukan keluar halaman
  useEffect(() => {
    if (!open || disableHistory || typeof window === 'undefined') return;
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
  }, [open, disableHistory]);

  if (!panelTransition.shouldRender) return null;

  const inlineViewportClass = viewportStyle ? '' : 'h-[100dvh]';
  const desktopPanelClass = sidePanelOnDesktop
    ? 'md:inset-y-0 md:left-auto md:right-0 md:h-[100dvh] md:w-[420px] md:max-w-[95vw] md:border-l md:border-border md:shadow-2xl'
    : '';

  const overlay = (
    <div className="fixed inset-0 z-modal pointer-events-none" aria-live="polite">
      {sidePanelOnDesktop && (
        <div
          aria-hidden="true"
          data-state={panelTransition.dataState}
          onClick={panelTransition.isExiting ? undefined : onClose}
          className="overlay-backdrop hidden md:block fixed inset-0 bg-deep/20 pointer-events-auto"
        />
      )}

      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        data-testid="livechat-fullview-panel"
        data-state={panelTransition.dataState}
        style={{
          ...(viewportStyle
            ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
            : {}),
          ...(viewTransitionName ? { viewTransitionName } : {}),
        }}
        className={`drawer-panel-right pointer-events-auto fixed inset-x-0 top-0 ${inlineViewportClass} w-full ${desktopPanelClass} rounded-none bg-transparent flex flex-col overflow-hidden focus:outline-none`}
      >
        <div className="flex-1 min-h-0 flex flex-col bg-transparent">{children}</div>
      </aside>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
}
