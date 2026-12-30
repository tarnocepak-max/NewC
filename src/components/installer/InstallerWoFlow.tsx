import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  useFullscreenChrome,
  useFullscreenChromeContext,
} from '../../context/FullscreenChromeContext';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { useToast } from '../../context/ToastContext';
import { CHECKIN_KIND, CHECKIN_SLOT } from '../../lib/installerOps';
import { useVirtualKeyboardOpen } from '../../lib/useVirtualKeyboard';
import { cancelActiveMorph, runViewTransitionMorph } from '../../lib/viewTransitionMorph';
import type { EvidenceSlot, WorkOrderRow } from '../../types/app';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { WatermarkCameraModal } from './WatermarkCameraModal';
import { QuickCopyWoPanel } from './detail/QuickCopyWoPanel';
import { useInstallerWoState } from './detail/useInstallerWoState';
import { useWoUnreadCount } from './detail/useWoUnreadCount';
import { WoActionFooter } from './detail/WoActionFooter';
import { WoCheckinCard } from './detail/WoCheckinCard';
import { WoCheckoutResultSection } from './detail/WoCheckoutResultSection';
import { WoCompletedModal } from './detail/WoCompletedModal';
import { WoCustomerLocationCards } from './detail/WoCustomerLocationCards';
import { WoDetailHeader } from './detail/WoDetailHeader';
import { getWoStatusMeta } from './detail/woDetailUtils';
import { WoEvidenceSection } from './detail/WoEvidenceSection';
import { WoLiveChatFab, WoLiveChatModal } from './detail/WoLiveChatFab';
import { WoStatusBanners } from './detail/WoStatusBanners';
import { WoSummaryCard } from './detail/WoSummaryCard';
import { WoTechnicalSection } from './detail/WoTechnicalSection';
import { WoUnsuccessModal, type WoUnsuccessSubmitOverride } from './detail/WoUnsuccessModal';
import { TicketReportsSection } from '../ticket/TicketDetailParts';

interface InstallerWoFlowProps {
  order: WorkOrderRow;
  onBack: () => void;
  onCompleted: () => void;
}

function scrollToSection(id: string) {
  window.setTimeout(() => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
}

export function InstallerWoFlow({ order, onBack, onCompleted }: InstallerWoFlowProps) {
  const { user } = useAuth();
  const { syncSnapshot, isOnline, triggerSync } = useInstallerRuntime();
  const { showToast } = useToast();
  const installerName = user?.fullName || user?.email || 'Installer';
  const installerEmail = user?.email || '';

  const state = useInstallerWoState({
    order,
    userId: user?.id ?? '',
    installerName,
    syncSnapshot,
    onCompleted,
    deferOnCompleted: true,
  });
  const lastFeedbackRef = useRef<{ type: 'ok' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => {
    const fb = state.feedback;
    if (!fb || fb === lastFeedbackRef.current) return;
    lastFeedbackRef.current = fb;
    if (fb.text === 'Menyimpan foto...') return;
    showToast({
      type: fb.type === 'ok' ? 'success' : fb.type === 'error' ? 'error' : 'info',
      title: fb.type === 'ok' ? 'Berhasil' : fb.type === 'error' ? 'Perlu perhatian' : 'Info',
      description: fb.text,
    });
  }, [showToast, state.feedback]);
  const statusMeta = getWoStatusMeta(order);
  const { unreadCount, refreshUnread } = useWoUnreadCount({
    woId: order.id,
    userId: user?.id ?? null,
    enabled: Boolean(user?.id),
  });

  const [cameraTarget, setCameraTarget] = useState<{
    kind: 'checkin' | 'evidence';
    slot: EvidenceSlot;
    title: string;
  } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<'completed' | 'unsuccess' | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const keyboardOpen = useVirtualKeyboardOpen();
  const footerRef = useRef<HTMLElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const openedFromFabRef = useRef(false);
  const [footerHeight, setFooterHeight] = useState(96);
  const [scrollRootEl, setScrollRootEl] = useState<HTMLDivElement | null>(null);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => () => cancelActiveMorph(), []);

  // Gunakan context fullscreen chrome bersama milik AppShell (sama dengan LiveChatFullviewOverlay).
  // Cleanup useEffect otomatis melepas penghitung saat ditutup, tombol Kembali, pindah rute, atau logout.
  useFullscreenChrome(true);
  const { isMobileFullscreen, bottomNavHeightPx } = useFullscreenChromeContext();

  // Kunci scroll halaman belakang di HP (<768px) saat Detail WO fullview terbuka.
  useEffect(() => {
    if (!isMobileFullscreen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobileFullscreen]);

  // Sinkronkan tinggi container dengan visualViewport di HP agar bilah aksi & isian aman saat keyboard muncul.
  useEffect(() => {
    if (!isMobileFullscreen || typeof window === 'undefined') {
      setViewportStyle(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      setViewportStyle(null);
      return;
    }
    const syncViewport = () => {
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
  }, [isMobileFullscreen]);

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setFooterHeight(h);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [
    isMobileFullscreen,
    state.hasCheckin,
    state.checkinStatus,
    state.checkinSubmitting,
    state.hasFatPole,
    state.hasFatAttenuation,
    state.initialEvidenceLoading,
    statusMeta.locked,
    state.queuedReportForThisWo,
  ]);

  const hideFab =
    Boolean(cameraTarget) ||
    scannerOpen ||
    Boolean(activeModal) ||
    chatOpen ||
    keyboardOpen;

  const fullAddress = [order.address, order.streetAlt, order.clusterName, order.area]
    .filter(Boolean)
    .join(', ');

  const openCheckinCamera = () => {
    if (state.checkinSubmitting || state.checkinStatus === 'CHECKIN_PENDING') {
      showToast({
        type: 'info',
        title: 'Info',
        description: 'Check-in sedang diproses atau menunggu konfirmasi server.',
      });
      return;
    }
    setCameraTarget({ kind: CHECKIN_KIND, slot: CHECKIN_SLOT, title: 'Check-In Foto Rumah' });
  };

  const hasQueuedReport = Boolean(state.queuedReportForThisWo);
  const postCheckinReadOnly = statusMeta.locked || !state.hasCheckin;
  const showPostCheckinSections =
    state.hasCheckin ||
    state.checkinStatus === 'CHECKIN_PENDING' ||
    state.checkinStatus === 'CHECKIN_FAILED';

  // Tutup modal Unsuccess otomatis bila Check-in tidak lagi berstatus terkonfirmasi (mis. berpindah WO)
  useEffect(() => {
    if (activeModal === 'unsuccess' && !state.hasCheckin) {
      setActiveModal(null);
    }
  }, [activeModal, state.hasCheckin]);

  const handleFooterCompleted = () => {
    if (statusMeta.locked || hasQueuedReport || !state.hasCheckin) return;
    const keepsValidDoneReason = state.droplists.some(
      (item) =>
        item.active &&
        item.result.trim().toLowerCase() === 'done' &&
        item.id === state.draft.reasonId,
    );
    state.updateDraft({
      result: 'done',
      reasonId: keepsValidDoneReason ? state.draft.reasonId : '',
      rescheduleDate: '',
    });
    setActiveModal('completed');
  };

  const handleGoToPhotosFromCompleted = () => {
    setActiveModal(null);
    const checkinDateValid = Boolean(
      state.checkinStartIso && Number.isFinite(Date.parse(state.checkinStartIso)),
    );
    const targetId =
      !state.hasCheckin || !checkinDateValid ? 'section-checkin' : 'section-evidence';
    if (targetId === 'section-evidence') {
      setEvidenceOpen(true);
    }
    window.setTimeout(() => {
      const el = document.getElementById(targetId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleFooterUnsuccess = () => {
    if (
      statusMeta.locked ||
      hasQueuedReport ||
      !state.hasCheckin ||
      state.checkinStatus !== 'CHECKIN_CONFIRMED'
    ) {
      return;
    }
    setActiveModal('unsuccess');
  };

  const handleSubmitFromModal = (override?: WoUnsuccessSubmitOverride | {
    result: 'done';
    reasonId: string;
    rescheduleDate: '';
    note: string;
  }): Promise<boolean> => {
    return state.submitFinal(override);
  };

  const handleSubmitDoneFromModal = (ok: boolean) => {
    if (ok || state.lastSubmitOutcomeRef.current === 'queued') {
      setActiveModal(null);
      onCompleted();
    }
  };

  const handleOpenChatFromFab = () => {
    openedFromFabRef.current = true;
    runViewTransitionMorph(() => {
      setChatOpen(true);
    }, { morphName: 'wo-livechat', direction: 'open' });
  };

  const handleOpenChatFromHeader = () => {
    openedFromFabRef.current = false;
    setChatOpen(true);
  };

  const handleCloseChat = () => {
    const shouldMorphClose =
      openedFromFabRef.current && typeof window !== 'undefined' && window.innerWidth >= 768;
    if (shouldMorphClose) {
      runViewTransitionMorph(() => {
        setChatOpen(false);
      }, { morphName: 'wo-livechat', direction: 'close' });
    } else {
      setChatOpen(false);
    }
    openedFromFabRef.current = false;
    void refreshUnread();
  };

  const headerElement = (
    <WoDetailHeader
      woNumber={order.ticketCode}
      checkinStartIso={state.checkinStartIso}
      nowMs={state.nowMs}
      installerName={installerName}
      installerEmail={installerEmail}
      contractor={user?.contractorName || order.contractor}
      area={user?.area || order.area}
      isOnline={isOnline}
      onBack={onBack}
      unreadCount={unreadCount}
      onOpenChat={handleOpenChatFromHeader}
      mobileFullscreen={isMobileFullscreen}
    />
  );

  const detailContent = (
    <>
      <WoStatusBanners
        hasCheckin={state.hasCheckin}
        checkinStatus={state.checkinStatus}
        locked={statusMeta.locked}
        revision={statusMeta.revision}
        statusLabel={statusMeta.label}
        queuedReport={state.queuedReportForThisWo}
        feedback={state.feedback}
      />

      <QuickCopyWoPanel order={order} fullAddress={fullAddress} />

      <WoSummaryCard
        order={order}
        installerName={installerName}
        checkinStartIso={state.checkinStartIso}
        nowMs={state.nowMs}
      />

      <WoCustomerLocationCards
        order={order}
        installerName={installerName}
        fullAddress={fullAddress}
      />

      <div id="section-checkin">
        <WoCheckinCard
          hasCheckin={state.hasCheckin}
          checkinStatus={state.checkinStatus}
          checkinSubmitting={state.checkinSubmitting}
          checkinStartIso={state.checkinStartIso}
          nowMs={state.nowMs}
          entries={state.slotItemsMap.get(CHECKIN_SLOT) ?? []}
          evidenceLoading={state.evidenceLoading}
          evidenceError={state.evidenceError}
          locked={statusMeta.locked}
          isOnline={isOnline}
          syncing={syncSnapshot.syncing}
          onRetrySync={() => void triggerSync()}
          onOpenCheckinCamera={openCheckinCamera}
        />
      </div>

      {showPostCheckinSections && (
        <>
          <WoEvidenceSection
            slotItemsMap={state.slotItemsMap}
            hasCheckin={state.hasCheckin}
            mandatoryFilled={state.photoCounts.mandatoryFilled}
            mandatoryTotal={state.photoCounts.mandatoryTotal}
            totalFilled={state.photoCounts.totalFilled}
            totalSlots={state.photoCounts.totalSlots}
            draft={state.draft}
            locked={postCheckinReadOnly}
            isOnline={isOnline}
            syncing={syncSnapshot.syncing}
            onRetrySync={() => void triggerSync()}
            onUpdateDraft={state.updateDraft}
            onOpenCamera={(slot, title) => setCameraTarget({ kind: 'evidence', slot, title })}
            onScrollToCheckin={() => scrollToSection('section-checkin')}
            open={evidenceOpen}
            onToggleOpen={setEvidenceOpen}
          />
          <WoTechnicalSection
            draft={state.draft}
            locked={postCheckinReadOnly}
            draftSaving={state.draftSaving}
            draftSavedAt={state.draftSavedAt}
            draftError={state.draftError}
            onUpdateDraft={state.updateDraft}
            onOpenScanner={() => setScannerOpen(true)}
          />
          <WoCheckoutResultSection
            draft={state.draft}
            hasCheckin={state.hasCheckin}
            checkinStartIso={state.checkinStartIso}
            nowMs={state.nowMs}
            mandatoryFilled={state.photoCounts.mandatoryFilled}
            mandatoryTotal={state.photoCounts.mandatoryTotal}
            locked={postCheckinReadOnly}
            hasQueuedReport={hasQueuedReport}
            submitting={state.submitting}
            draftSaving={state.draftSaving}
            draftSavedAt={state.draftSavedAt}
            draftError={state.draftError}
            onUpdateDraft={state.updateDraft}
            onSaveDraft={() => void state.saveDraftNow()}
          />
        </>
      )}

      <TicketReportsSection
        orderId={order.id}
        scrollRoot={isMobileFullscreen ? scrollRootEl : null}
        woStatus={order.status}
        defaultInstallerName={installerName}
      />
    </>
  );

  const footerElement = (
    <WoActionFooter
      footerRef={footerRef}
      hasCheckin={state.hasCheckin}
      checkinStatus={state.checkinStatus}
      checkinSubmitting={state.checkinSubmitting}
      hasFatPole={state.hasFatPole}
      hasFatAttenuation={state.hasFatAttenuation}
      evidenceLoading={state.initialEvidenceLoading}
      locked={statusMeta.locked}
      hasQueuedReport={hasQueuedReport}
      mandatoryFilled={state.photoCounts.mandatoryFilled}
      mandatoryTotal={state.photoCounts.mandatoryTotal}
      totalFilled={state.photoCounts.totalFilled}
      totalSlots={state.photoCounts.totalSlots}
      onCheckin={openCheckinCamera}
      onScanBarcode={() => setScannerOpen(true)}
      onCompleted={handleFooterCompleted}
      onUnsuccess={handleFooterUnsuccess}
      onBack={onBack}
      mobileFullscreen={isMobileFullscreen}
      bottomOffsetPx={isMobileFullscreen ? 0 : bottomNavHeightPx}
    />
  );

  const overlaysAndModals = (
    <>
      <WoCompletedModal
        open={activeModal === 'completed'}
        order={order}
        draft={state.draft}
        hasCheckin={state.hasCheckin}
        hasFatPole={state.hasFatPole}
        hasFatAttenuation={state.hasFatAttenuation}
        mandatoryFilled={state.photoCounts.mandatoryFilled}
        mandatoryTotal={state.photoCounts.mandatoryTotal}
        totalFilled={state.photoCounts.totalFilled}
        totalSlots={state.photoCounts.totalSlots}
        locked={statusMeta.locked}
        hasQueuedReport={hasQueuedReport}
        isOnline={isOnline}
        submitting={state.submitting}
        droplists={state.droplists}
        filteredDroplists={state.filteredDroplists}
        droplistFromCache={state.droplistFromCache}
        selectedReason={state.selectedReason}
        feedback={state.feedback}
        onUpdateDraft={state.updateDraft}
        onGoToPhotos={handleGoToPhotosFromCompleted}
        onSubmit={handleSubmitFromModal}
        onSubmitDone={handleSubmitDoneFromModal}
        onClose={() => setActiveModal(null)}
      />

      <WoUnsuccessModal
        open={activeModal === 'unsuccess'}
        order={order}
        draft={state.draft}
        hasCheckin={state.hasCheckin}
        hasFatPole={state.hasFatPole}
        hasFatAttenuation={state.hasFatAttenuation}
        checkinEntries={state.slotItemsMap.get(CHECKIN_SLOT) ?? []}
        fatPoleEntries={state.slotItemsMap.get('fat_pole') ?? []}
        fatAttenuationEntries={state.slotItemsMap.get('fat_attenuation') ?? []}
        locked={statusMeta.locked}
        hasQueuedReport={hasQueuedReport}
        isOnline={isOnline}
        submitting={state.submitting}
        cameraOpen={Boolean(cameraTarget)}
        droplists={state.droplists}
        filteredDroplists={state.filteredDroplists}
        droplistFromCache={state.droplistFromCache}
        selectedReason={state.selectedReason}
        feedback={state.feedback}
        onUpdateDraft={state.updateDraft}
        onOpenCheckinCamera={openCheckinCamera}
        onOpenCameraSlot={(slot, title) => {
          if (slot === CHECKIN_SLOT) {
            openCheckinCamera();
          } else {
            setCameraTarget({ kind: 'evidence', slot, title });
          }
        }}
        onSubmit={handleSubmitFromModal}
        onSubmitDone={handleSubmitDoneFromModal}
        onClose={() => setActiveModal(null)}
      />

      <WoLiveChatModal
        open={chatOpen}
        woId={order.id}
        workOrder={order}
        onClose={handleCloseChat}
        onMessagesRead={() => void refreshUnread()}
        onMessageSent={() => void refreshUnread()}
        panelViewTransitionName={openedFromFabRef.current ? 'mj-wo-livechat-morph' : undefined}
        returnFocusRef={openedFromFabRef.current ? fabRef : undefined}
      />

      <WatermarkCameraModal
        open={Boolean(cameraTarget)}
        title={cameraTarget?.title || 'Ambil Foto'}
        woNumber={order.ticketCode}
        customerId={order.customerId}
        installerName={installerName}
        initialFacingMode="environment"
        requireGps={cameraTarget?.kind === 'checkin'}
        onCapture={(res) => {
          const target = cameraTarget;
          setCameraTarget(null);
          if (target) void state.capturePhoto(target, res);
        }}
        onClose={() => setCameraTarget(null)}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        onDetected={(val) => {
          state.updateDraft({ snOnt: val });
          setScannerOpen(false);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </>
  );

  if (isMobileFullscreen) {
    return (
      <>
        <div
          data-testid="installer-wo-fullview"
          style={
            viewportStyle
              ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
              : undefined
          }
          className={`fixed inset-x-0 top-0 ${viewportStyle ? '' : 'h-[100dvh]'} flex flex-col overflow-hidden bg-background text-ink`}
        >
          {headerElement}
          <div
            ref={setScrollRootEl}
            style={{ paddingBottom: `${footerHeight + 16}px` }}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 pt-3 space-y-3.5"
          >
            {detailContent}
          </div>
          {footerElement}
        </div>
        {overlaysAndModals}
      </>
    );
  }

  return (
    <>
      <div className="mx-auto w-full md:max-w-[min(720px,calc(100%-136px))] text-ink space-y-3.5">
        {headerElement}
        <div className="space-y-3.5 pb-4">{detailContent}</div>
        {footerElement}
        <WoLiveChatFab
          unreadCount={unreadCount}
          hidden={hideFab}
          desktopOnly
          bottomOffsetPx={footerHeight}
          bottomNavOffsetPx={bottomNavHeightPx}
          buttonRef={fabRef}
          viewTransitionName="mj-wo-livechat-morph"
          onClick={handleOpenChatFromFab}
        />
      </div>
      {overlaysAndModals}
    </>
  );
}
