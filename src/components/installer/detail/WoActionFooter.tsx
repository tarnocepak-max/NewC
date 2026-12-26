import type { RefObject } from 'react';
import { Camera, CheckCircle2, Clock, Lock, ScanBarcode, XCircle } from 'lucide-react';
import { Button } from '../../ui';

interface WoActionFooterProps {
  hasCheckin: boolean;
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
  locked,
  hasQueuedReport = false,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
  onCheckin,
  onScanBarcode,
  onCompleted,
  onUnsuccess,
  onBack,
  footerRef,
  mobileFullscreen = false,
  bottomOffsetPx = 0,
}: WoActionFooterProps) {
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;
  const safeBottomOffset = Math.max(0, Math.round(bottomOffsetPx));

  const footerClass = mobileFullscreen
    ? 'absolute bottom-0 left-0 right-0 z-app-chrome bg-surface/95 backdrop-blur-sm border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]'
    : 'sticky z-app-chrome bg-surface/95 backdrop-blur-sm border border-border rounded-[14px] pb-3 shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]';

  const innerClass = mobileFullscreen
    ? 'max-w-[720px] mx-auto px-3 sm:px-4 pt-2.5 space-y-2'
    : 'w-full px-3 sm:px-4 pt-2.5 space-y-2';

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
        {!locked && hasQueuedReport && (
          <p className="text-[12px] font-semibold text-primary flex items-center gap-1.5">
            <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Laporan menunggu sinkron</span>
          </p>
        )}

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
        ) : !hasCheckin ? (
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="lg"
              onClick={onCheckin}
              className="flex-[1.5] text-[13.5px]"
              leftIcon={<Camera className="w-4 h-4" strokeWidth={1.75} />}
            >
              CHECK IN
            </Button>
            <Button
              variant="dangerSoft"
              size="lg"
              disabled={hasQueuedReport}
              onClick={onUnsuccess}
              className="flex-1 text-[13px]"
              leftIcon={<XCircle className="w-4 h-4" strokeWidth={1.75} />}
            >
              UNSUCCESS
            </Button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
              <span className="font-code font-bold text-ink truncate">
                Foto Wajib {mandatoryFilled}/{mandatoryTotal} (Total {totalFilled}/{totalSlots})
              </span>
              <span
                className={`font-semibold shrink-0 ${
                  mandatoryReady ? 'text-status-done' : 'text-status-pending'
                }`}
              >
                {mandatoryReady ? 'Syarat foto lengkap' : 'Lengkapi foto wajib'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="icon"
                onClick={onScanBarcode}
                aria-label="Scan barcode SN ONT"
                title="Scan Barcode SN"
                className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] shrink-0"
              >
                <ScanBarcode className="w-5 h-5 text-primary" strokeWidth={1.75} />
              </Button>

              <Button
                variant="success"
                size="lg"
                disabled={hasQueuedReport}
                onClick={onCompleted}
                className="flex-1 min-w-[120px] text-[12.5px] sm:text-[13px] px-2.5 sm:px-3"
                leftIcon={<CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />}
              >
                COMPLETED
              </Button>

              <Button
                variant="danger"
                size="lg"
                disabled={hasQueuedReport}
                onClick={onUnsuccess}
                className="flex-1 min-w-[120px] text-[12.5px] sm:text-[13px] px-2.5 sm:px-3"
                leftIcon={<XCircle className="w-4 h-4 shrink-0" strokeWidth={2} />}
              >
                UNSUCCESS
              </Button>
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
