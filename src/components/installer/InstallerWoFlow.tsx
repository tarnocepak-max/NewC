import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { useToast } from '../../context/ToastContext';
import { CHECKIN_KIND, CHECKIN_SLOT } from '../../lib/installerOps';
import { useVirtualKeyboardOpen } from '../../lib/useVirtualKeyboard';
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

  const state = useInstallerWoState({ order, installerName, syncSnapshot, onCompleted });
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
  const [chatOpen, setChatOpen] = useState(false);
  const keyboardOpen = useVirtualKeyboardOpen();
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerHeight, setFooterHeight] = useState(96);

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
  }, [state.hasCheckin, statusMeta.locked, state.queuedReportForThisWo]);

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
    setCameraTarget({ kind: CHECKIN_KIND, slot: CHECKIN_SLOT, title: 'Check-In Foto Rumah' });
  };

  const hasQueuedReport = Boolean(state.queuedReportForThisWo);

  const handleFooterCompleted = () => {
    if (statusMeta.locked || hasQueuedReport) return;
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
    window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (targetId === 'section-evidence' && el instanceof HTMLDetailsElement) {
        el.open = true;
      }
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleFooterUnsuccess = () => {
    if (statusMeta.locked || hasQueuedReport) return;
    setActiveModal('unsuccess');
  };

  const handleSubmitFromModal = (override?: WoUnsuccessSubmitOverride | {
    result: 'done';
    reasonId: string;
    rescheduleDate: '';
    note: string;
  }) => {
    void state.submitFinal(override).then((ok) => {
      if (ok) setActiveModal(null);
    });
  };

  const handleCloseChat = () => {
    setChatOpen(false);
    void refreshUnread();
  };

  return (
    <div
      style={{
        paddingBottom: `${footerHeight + (hideFab ? 20 : 76)}px`,
      }}
      className="space-y-3.5 pt-[calc(0.5rem+env(safe-area-inset-top))] text-ink"
    >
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
      />

      <WoStatusBanners
        hasCheckin={state.hasCheckin}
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

      {state.hasCheckin && (
        <>
          <WoEvidenceSection
            slotItemsMap={state.slotItemsMap}
            hasCheckin={state.hasCheckin}
            mandatoryFilled={state.photoCounts.mandatoryFilled}
            mandatoryTotal={state.photoCounts.mandatoryTotal}
            totalFilled={state.photoCounts.totalFilled}
            totalSlots={state.photoCounts.totalSlots}
            draft={state.draft}
            locked={statusMeta.locked}
            isOnline={isOnline}
            syncing={syncSnapshot.syncing}
            onRetrySync={() => void triggerSync()}
            onUpdateDraft={state.updateDraft}
            onOpenCamera={(slot, title) => setCameraTarget({ kind: 'evidence', slot, title })}
            onScrollToCheckin={() => scrollToSection('section-checkin')}
          />
          <WoTechnicalSection
            draft={state.draft}
            locked={statusMeta.locked}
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
            locked={statusMeta.locked}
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
        scrollRoot={null}
        defaultInstallerName={installerName}
      />

      <WoLiveChatFab
        unreadCount={unreadCount}
        hidden={hideFab}
        bottomOffsetPx={footerHeight}
        onClick={() => setChatOpen(true)}
      />

      <WoActionFooter
        footerRef={footerRef}
        hasCheckin={state.hasCheckin}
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
      />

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
        onClose={() => setActiveModal(null)}
      />

      <WoLiveChatModal
        open={chatOpen}
        woId={order.id}
        workOrder={order}
        onClose={handleCloseChat}
        onMessagesRead={() => void refreshUnread()}
        onMessageSent={() => void refreshUnread()}
      />

      <WatermarkCameraModal
        open={Boolean(cameraTarget)}
        title={cameraTarget?.title || 'Ambil Foto'}
        woNumber={order.ticketCode}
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
    </div>
  );
}
