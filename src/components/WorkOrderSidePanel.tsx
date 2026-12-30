import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare } from 'lucide-react';
import type { WoPhotoRecord, WorkOrderRow } from '../types/app';
import { useAuth } from '../context/AuthContext';
import { getOverdueDaysWIB, isOverdueStatusFinal } from '../lib/date';
import {
  buildWorkOrderSummary,
  copyTextToClipboard,
  updateWorkOrderStreetAlt,
} from '../lib/workOrders';
import {
  checkWoHasEvidence,
  hasProgressFieldsOnOrder,
  hasWorkOrderProgress,
  shouldProbeEvidenceForProgress,
} from '../lib/workOrderProgress';
import { LiveChatThread } from './LiveChatThread';
import { WoCustomerLocationCards } from './installer/detail/WoCustomerLocationCards';
import { Card } from './ui';
import {
  TicketActionFooter,
  TicketDetailHeader,
  TicketEventsSection,
  TicketOverdueBanner,
  TicketPhotoLightbox,
  TicketPhotosSection,
  TicketReportsSection,
  TicketSummaryCard,
  TicketTechnicalSection,
} from './ticket/TicketDetailParts';
import { useSectionInView } from './ticket/useLazyWoSection';
import { useDelayedUnmountValue } from '../hooks/usePresenceTransition';

interface WorkOrderSidePanelProps {
  order: WorkOrderRow | null;
  onClose: () => void;
  onReschedule?: (order: WorkOrderRow) => void;
  onOrderUpdated?: (order: WorkOrderRow) => void;
}

let ticketHistorySeq = 0;

function getCurrentTicketMarker(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state;
  if (state && typeof state === 'object' && '__moraTicketId' in state) {
    const val = (state as { __moraTicketId?: unknown }).__moraTicketId;
    return typeof val === 'number' ? val : null;
  }
  return null;
}

function pushTicketMarker(markerId: number) {
  if (typeof window === 'undefined') return;
  const base =
    window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {};
  window.history.pushState({ ...base, __moraTicketId: markerId }, '', window.location.href);
}

/**
 * Ticket Fullview (sebelumnya side panel 520px):
 * - Layar penuh 100dvh, konten terpusat max-w-[1240px], selaras visual dengan Installer WO Fullview.
 * - Fixed header (tombol Kembali + Salin Ringkasan), scrollable body vertikal, fixed footer (Kembali + Reschedule).
 * - Desktop menggunakan grid 2 kolom untuk pasangan informasi relevan; mobile & tablet 1 kolom responsif.
 * - Foto, Laporan, dan Riwayat Event di-load lazy saat terlihat/dibuka dengan cache per tiket.
 * - LiveChat ditempatkan sebagai card tersendiri setelah Informasi Teknis dan sebelum Riwayat Event.
 * - Mendukung safe-area Android, visualViewport keyboard, tombol Kembali Android (History API), dan prioritas Escape.
 */
export function WorkOrderSidePanel({
  order,
  onClose,
  onReschedule,
  onOrderUpdated,
}: WorkOrderSidePanelProps) {
  const { user } = useAuth();
  const canEditStreetAlt = Boolean(user && user.role !== 'installer');
  const panelTransition = useDelayedUnmountValue(order, 200);
  const [streetAltPatch, setStreetAltPatch] = useState<{
    orderId: string;
    streetAlt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<WoPhotoRecord | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);
  const [progressReport, setProgressReport] = useState<{ orderId: string; count: number } | null>(
    null,
  );
  const [evidenceCheck, setEvidenceCheck] = useState<{
    orderId: string;
    hasEvidence: boolean;
  } | null>(null);

  const copyTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const isOpenRef = useRef(Boolean(order));
  const lightboxOpenRef = useRef(Boolean(lightboxPhoto));
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);

  onCloseRef.current = onClose;
  isOpenRef.current = Boolean(order);
  lightboxOpenRef.current = Boolean(lightboxPhoto);

  const orderId = order?.id ?? '';

  const chatSection = useSectionInView(orderId, scrollRoot);

  // Gunakan state terikat orderId agar pergantian tiket tidak pernah membawa status progress tiket sebelumnya
  const activeReportsCount =
    progressReport && progressReport.orderId === orderId ? progressReport.count : undefined;
  const activeHasEvidence =
    evidenceCheck && evidenceCheck.orderId === orderId ? evidenceCheck.hasEvidence : undefined;
  const hasProgress = hasWorkOrderProgress({
    order,
    reportsCount: activeReportsCount,
    hasEvidence: activeHasEvidence,
  });

  const handleReportsLoadedCount = useCallback((loadedOrderId: string, count: number) => {
    setProgressReport((prev) => {
      if (prev && prev.orderId === loadedOrderId && prev.count === count) return prev;
      return { orderId: loadedOrderId, count };
    });
  }, []);

  // Reset state ringan & gulir ke atas saat order berganti
  useEffect(() => {
    setCopied(false);
    setCopyError(false);
    setLightboxPhoto(null);
    setProgressReport(null);
    setEvidenceCheck(null);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (scrollRoot) {
      scrollRoot.scrollTop = 0;
    }
  }, [orderId, scrollRoot]);

  // Cek ringan ke tabel `evidence` (tanpa menyentuh `wo_photos`) hanya bila:
  // 1) order.raw belum membawa indikator progress,
  // 2) History Report sudah selesai dimuat dan kosong,
  // 3) status WO berpotensi memiliki check-in/evidence lapangan.
  const orderHasProgressFields = hasProgressFieldsOnOrder(order);
  const shouldProbeEvidence = shouldProbeEvidenceForProgress(order);
  useEffect(() => {
    if (!orderId || orderHasProgressFields) return;
    if (activeReportsCount === undefined || activeReportsCount > 0) return;
    if (!shouldProbeEvidence) return;
    if (evidenceCheck?.orderId === orderId) return;

    let cancelled = false;
    void checkWoHasEvidence(orderId).then((found) => {
      if (!cancelled) {
        setEvidenceCheck({ orderId, hasEvidence: found });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeReportsCount, evidenceCheck?.orderId, orderHasProgressFields, orderId, shouldProbeEvidence]);

  // Tutup lightbox bila tiket tidak memiliki progress
  useEffect(() => {
    if (!hasProgress && lightboxPhoto) {
      setLightboxPhoto(null);
    }
  }, [hasProgress, lightboxPhoto]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Kunci scroll halaman belakang selama Ticket Fullview terbuka
  useEffect(() => {
    if (!order || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [order]);

  // Sinkronkan tinggi container dengan visualViewport di mobile agar input chat aman saat keyboard muncul
  useEffect(() => {
    if (!order || typeof window === 'undefined') {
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
        height: Math.max(280, Math.round(vv.height)),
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
  }, [order]);

  // Prioritas tombol Escape: tutup Lightbox dulu bila aktif, baru tutup Fullview
  useEffect(() => {
    if (!order) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxOpenRef.current) return; // Dikelola oleh Modal Lightbox
      onCloseRef.current();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [order]);

  // Dukungan tombol Kembali Android melalui History API
  const isVisible = Boolean(order);
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return;
    const markerId = ++ticketHistorySeq;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushTicketMarker(markerId);

    const handlePopState = () => {
      if (!isOpenRef.current || !pushedHistoryRef.current) return;
      // Jika Lightbox sedang terbuka, biarkan Modal Lightbox menutup dirinya sendiri
      if (lightboxOpenRef.current) return;
      // Jika state saat ini masih di atas marker Fullview (mis. modal anak baru ditutup), jangan ikut keluar
      const currentMarker = getCurrentTicketMarker();
      if (
        window.history.state &&
        typeof window.history.state === 'object' &&
        '__moraModalId' in window.history.state &&
        currentMarker === markerId
      ) {
        return;
      }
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
        getCurrentTicketMarker() === markerId;
      pushedHistoryRef.current = false;
      if (needsBack) {
        window.history.back();
      }
    };
  }, [isVisible]);

  const handleCopySummary = useCallback(async () => {
    if (!order) return;
    const effectiveOrder =
      streetAltPatch && streetAltPatch.orderId === order.id
        ? { ...order, streetAlt: streetAltPatch.streetAlt }
        : order;
    const summary = buildWorkOrderSummary(effectiveOrder);
    const ok = await copyTextToClipboard(summary);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopyError(false);
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      setCopied(false);
      setCopyError(true);
      copyTimerRef.current = window.setTimeout(() => setCopyError(false), 2500);
    }
  }, [order, streetAltPatch]);

  const rawDisplayOrder = panelTransition.renderedValue;
  if (!rawDisplayOrder) return null;

  const displayOrder =
    streetAltPatch && streetAltPatch.orderId === rawDisplayOrder.id
      ? { ...rawDisplayOrder, streetAlt: streetAltPatch.streetAlt }
      : rawDisplayOrder;

  const handleSaveStreetAlt = async (nextValue: string) => {
    const res = await updateWorkOrderStreetAlt(displayOrder.id, nextValue);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setStreetAltPatch({ orderId: displayOrder.id, streetAlt: res.streetAlt });
    onOrderUpdated?.(res.row ?? { ...displayOrder, streetAlt: res.streetAlt });
    return { ok: true, error: null };
  };

  const overdueDays = getOverdueDaysWIB(displayOrder.scheduledAt, displayOrder.status);
  const canReschedule = Boolean(onReschedule && !isOverdueStatusFinal(displayOrder.status));
  const fullAddress = [displayOrder.address, displayOrder.clusterName, displayOrder.area]
    .filter(Boolean)
    .join(', ');
  const contactName = displayOrder.installer || 'Tim MoraJaws';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Tiket ${displayOrder.ticketCode}`}
      data-state={panelTransition.dataState}
      style={
        viewportStyle
          ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
          : undefined
      }
      className={`mj-wo-fullview drawer-panel-right fixed inset-x-0 top-0 z-drawer ${
        viewportStyle ? '' : 'h-[100dvh]'
      } w-full bg-canvas text-ink flex flex-col overflow-hidden`}
    >
      {/* Header Tetap */}
      <TicketDetailHeader
        order={displayOrder}
        copied={copied}
        copyError={copyError}
        onCopySummary={() => void handleCopySummary()}
        onBack={onClose}
        surfaceVariant="fullview"
      />

      {/* Body Dapat Digulir */}
      <main
        ref={setScrollRoot}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain pt-[calc(70px+env(safe-area-inset-top)+1rem)] pb-[calc(88px+env(safe-area-inset-bottom)+1.5rem)]"
      >
        <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 space-y-4">
          <TicketOverdueBanner overdueDays={overdueDays} scheduledAt={displayOrder.scheduledAt} />

          <TicketSummaryCard order={displayOrder} surfaceVariant="fullview" />

          {/* Reuse Langsung Kartu Data Pelanggan & Lokasi dari Installer Fullview */}
          <div className="mj-wo-fullview-customer">
            <WoCustomerLocationCards
              order={displayOrder}
              installerName={contactName}
              fullAddress={fullAddress}
              onSaveStreetAlt={canEditStreetAlt ? handleSaveStreetAlt : undefined}
            />
          </div>

          {/* Grid 2 Kolom di Desktop untuk Informasi Teknis & Foto — hanya tampil bila WO memiliki progress */}
          {hasProgress && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <TicketTechnicalSection order={displayOrder} surfaceVariant="fullview" />

              <TicketPhotosSection
                orderId={displayOrder.id}
                scrollRoot={scrollRoot}
                onSelectPhoto={setLightboxPhoto}
                surfaceVariant="fullview"
              />
            </div>
          )}

          {/* History Report — selalu tampil untuk semua WO (empty state bila belum ada laporan) */}
          <TicketReportsSection
            orderId={displayOrder.id}
            scrollRoot={scrollRoot}
            woStatus={displayOrder.status}
            onLoadedCount={handleReportsLoadedCount}
            defaultInstallerName={displayOrder.installer || undefined}
          />

          {/* LiveChat Tersemat — Setelah Informasi Teknis & Sebelum Riwayat Event */}
          <div
            ref={chatSection.ref}
            id="section-chat"
            className="scroll-mt-[calc(70px+env(safe-area-inset-top)+1rem)]"
          >
            <Card
              as="section"
              aria-label="LiveChat Tiket"
              padding="none"
              radius="md"
              className="overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 border-b border-border bg-surface flex items-start gap-2.5 shrink-0">
                <span className="w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-display text-[15px] font-bold text-ink leading-snug">
                    LiveChat Tiket
                  </h2>
                  <p className="text-[12px] text-ink-secondary leading-snug">
                    Koordinasi langsung terkait WO{' '}
                    <span className="font-code font-semibold text-primary">
                      {displayOrder.ticketCode || '—'}
                    </span>
                    . Pesan bergulir di dalam panel agar input tetap mudah diakses.
                  </p>
                </div>
              </div>

              <div className="h-[460px] sm:h-[520px] lg:h-[560px] min-h-0 flex flex-col bg-surface">
                <LiveChatThread
                  woId={displayOrder.id}
                  workOrder={displayOrder}
                  isVisible={chatSection.hasBeenVisible}
                />
              </div>
            </Card>
          </div>

          {/* Riwayat Event (Lazy-Loaded) — hanya tampil & di-fetch bila WO memiliki progress */}
          {hasProgress && (
            <TicketEventsSection orderId={displayOrder.id} scrollRoot={scrollRoot} />
          )}
        </div>
      </main>

      {/* Footer Aksi Tetap */}
      <TicketActionFooter
        order={displayOrder}
        canReschedule={canReschedule}
        onReschedule={() => onReschedule?.(displayOrder)}
        onBack={onClose}
        surfaceVariant="fullview"
      />

      {/* Lightbox Foto (Modal existing dengan z-[55]) */}
      <TicketPhotoLightbox photo={lightboxPhoto} onClose={() => setLightboxPhoto(null)} />
    </div>,
    document.body,
  );
}
