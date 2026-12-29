import type { RefObject } from 'react';
import { Camera, CheckCircle2, Clock, Lock, ScanBarcode, XCircle } from 'lucide-react';
import type { CheckinWorkflowStatus } from '../../../types/app';
import { Button } from '../../ui';
import { GLOW_TOUCH_ON_DARK, GlowButton } from '../../ui/GlowButton';

interface WoActionFooterProps {
  hasCheckin: boolean;
  checkinStatus?: CheckinWorkflowStatus;
  checkinSubmitting?: boolean;
  hasFatPole?: boolean;
  hasFatAttenuation?: boolean;
  evidenceLoading?: boolean;
  locked: boolean;
  hasQueuedReport?: boolean;
  mandatoryFilled: number;
  mandatoryTotal: number;
  totalFilled: number;
  totalSlots: number;
  onCheckin: () => void;
  onScanBarcode: () => void;
  onCompleted: () => void;
  onUnsuccess: () => void;
  onBack: () => void;
  footerRef?: RefObject<HTMLElement | null>;
  /** Mode layar penuh HP (<768px): menempel di paling bawah 100dvh + safe area */
  mobileFullscreen?: boolean;
  /** Offset bawah (px) bila navigasi bawah AppShell tetap tampil di tablet/desktop */
  bottomOffsetPx?: number;
}

export function WoActionFooter({
  hasCheckin,
  checkinStatus,
  checkinSubmitting = false,
  hasFatPole,
  hasFatAttenuation,
  evidenceLoading = false,
  locked,
  hasQueuedReport = false,
  mandatoryFilled,
  mandatoryTotal,
  onCheckin,
  onScanBarcode,
  onCompleted,
  onUnsuccess,
  onBack,
  footerRef,
  mobileFullscreen = false,
  bottomOffsetPx = 0,
}: WoActionFooterProps) {
  const effectiveCheckinStatus: CheckinWorkflowStatus =
    checkinStatus ?? (hasCheckin ? 'CHECKIN_CONFIRMED' : 'NOT_CHECKED_IN');
  const isCheckinConfirmed = effectiveCheckinStatus === 'CHECKIN_CONFIRMED';
  const isCheckinPending = effectiveCheckinStatus === 'CHECKIN_PENDING';
  const isCheckinBusy = Boolean(evidenceLoading || checkinSubmitting || isCheckinPending);
  const mandatoryReady =
    typeof hasFatPole === 'boolean' && typeof hasFatAttenuation === 'boolean'
      ? isCheckinConfirmed && hasFatPole && hasFatAttenuation
      : mandatoryFilled >= mandatoryTotal;
  const completedEnabled = !evidenceLoading && isCheckinConfirmed && mandatoryReady;
  const safeBottomOffset = Math.max(0, Math.round(bottomOffsetPx));

  const footerClass = mobileFullscreen
    ? 'absolute bottom-0 left-0 right-0 z-app-chrome bg-surface/95 backdrop-blur-sm border-t border-border pb-[max(10px,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]'
    : 'sticky z-app-chrome bg-surface/95 backdrop-blur-sm border border-border rounded-[14px] pb-[10px] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]';

  const innerClass = mobileFullscreen
    ? 'max-w-[720px] mx-auto px-3 sm:px-4 pt-[10px]'
    : 'w-full px-3 sm:px-4 pt-[10px]';

  const scanButton = (
    <button
      type="button"
      onClick={onScanBarcode}
      aria-label="Scan barcode SN ONT"
      title="Scan Barcode SN"
      className="tactile-control w-[44px] h-[44px] rounded-[12px] inline-flex items-center justify-center shrink-0 cursor-pointer text-primary"
    >
      <ScanBarcode className="w-[18px] h-[18px] text-primary" strokeWidth={1.75} />
    </button>
  );

  const completedButton = completedEnabled ? (
    <GlowButton
      type="button"
      outerGlowColor="#15803D"
      touchGlowGradient={GLOW_TOUCH_ON_DARK}
      onClick={onCompleted}
      contentClassName="relative z-[2] inline-flex items-center justify-center gap-1.5"
      className="flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center font-semibold text-[14px] whitespace-nowrap cursor-pointer bg-status-done hover:opacity-95 text-surface border border-status-done/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(21,128,61,0.32)]"
    >
      <CheckCircle2 className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
      <span>COMPLETED</span>
    </GlowButton>
  ) : (
    <button
      type="button"
      disabled
      className="flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center gap-1.5 font-semibold text-[14px] whitespace-nowrap bg-[#D1D5DB] text-[#6B7280] border border-transparent shadow-none cursor-not-allowed select-none"
    >
      <CheckCircle2 className="w-[18px] h-[18px] shrink-0 text-[#6B7280]" strokeWidth={2} />
      <span>COMPLETED</span>
    </button>
  );

  const unsuccessButton = (
    <GlowButton
      type="button"
      outerGlowColor="#BA1A1A"
      touchGlowGradient={GLOW_TOUCH_ON_DARK}
      onClick={onUnsuccess}
      contentClassName="relative z-[2] inline-flex items-center justify-center gap-1.5"
      className="flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center font-semibold text-[14px] whitespace-nowrap cursor-pointer bg-status-cancel hover:opacity-95 text-surface border border-status-cancel/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(186,26,26,0.32)]"
    >
      <XCircle className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
      <span>UNSUCCESS</span>
    </GlowButton>
  );

  return (
    <footer
      ref={footerRef}
      style={
        !mobileFullscreen
          ? { bottom: `${safeBottomOffset}px` }
          : undefined
      }
      className={footerClass}
    >
      <div className={innerClass}>
        {locked ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-semibold text-ink-secondary flex items-center gap-1.5 min-w-0">
              <Lock className="w-4 h-4 shrink-0 text-primary" strokeWidth={1.75} />
              <span className="truncate">WO sudah terkunci (tidak dapat diubah).</span>
            </p>
            <Button variant="secondary" size="md" onClick={onBack}>
              Kembali
            </Button>
          </div>
        ) : hasQueuedReport ? (
          <div className="flex items-center gap-2 min-h-[44px]">
            {isCheckinConfirmed && scanButton}
            <p className="text-[12px] font-semibold text-primary flex items-center gap-1.5 min-w-0">
              <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">Laporan menunggu sinkron</span>
            </p>
          </div>
        ) : !isCheckinConfirmed ? (
          <div className="flex items-center" aria-busy={isCheckinBusy || undefined}>
            <Button
              variant="primary"
              liquidGlass
              size="md"
              fullWidth
              loading={isCheckinBusy}
              loadingText={
                evidenceLoading
                  ? 'Memeriksa Check-In…'
                  : checkinSubmitting
                    ? 'Memverifikasi Check-In…'
                    : 'Menunggu Konfirmasi…'
              }
              disabled={isCheckinBusy}
              onClick={onCheckin}
              data-testid="footer-checkin-btn"
              className="w-full h-[44px] text-[14px] rounded-[12px]"
              leftIcon={<Camera className="w-[18px] h-[18px]" strokeWidth={1.75} />}
            >
              CHECK IN
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {scanButton}
            {completedButton}
            {unsuccessButton}
          </div>
        )}
      </div>
    </footer>
  );
}
