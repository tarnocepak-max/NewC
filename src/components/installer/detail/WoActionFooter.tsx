import { Camera, CheckCircle2, Clock, Lock, ScanBarcode, XCircle } from 'lucide-react';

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
}: WoActionFooterProps) {
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#E8DDFF] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-2xl mx-auto px-3 sm:px-4 pt-2.5 space-y-2">
        {!locked && hasQueuedReport && (
          <p className="text-[12px] font-semibold text-[#35105E] flex items-center gap-1.5">
            <Clock className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={1.75} />
            <span>Laporan menunggu sinkron</span>
          </p>
        )}

        {locked ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-semibold text-[#655C70] flex items-center gap-1.5 min-w-0">
              <Lock className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={1.75} />
              <span className="truncate">WO sudah terkunci (tidak dapat diubah).</span>
            </p>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-4 rounded-xl bg-[#FAF5FF] hover:bg-[#EEDBFF] border border-[#E8DDFF] text-[#35105E] text-[13px] font-bold cursor-pointer shrink-0 transition-colors"
            >
              Kembali
            </button>
          </div>
        ) : !hasCheckin ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCheckin}
              className="flex-[1.5] min-h-[46px] px-4 rounded-xl bg-[#7135B5] hover:bg-[#5E2A99] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Camera className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>CHECK IN</span>
            </button>
            <button
              type="button"
              disabled={hasQueuedReport}
              onClick={onUnsuccess}
              className="flex-1 min-h-[46px] px-3 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#F5C2C2] text-[#BA1A1A] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#FEF2F2] transition-colors"
            >
              <XCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>UNSUCCESS</span>
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
              <span className="font-mono font-bold text-[#1F1638] truncate">
                Foto Wajib {mandatoryFilled}/{mandatoryTotal} (Total {totalFilled}/{totalSlots})
              </span>
              <span
                className={`font-semibold shrink-0 ${
                  mandatoryReady ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                {mandatoryReady ? 'Syarat foto lengkap' : 'Lengkapi foto wajib'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onScanBarcode}
                aria-label="Scan barcode SN ONT"
                title="Scan Barcode SN"
                className="min-w-[46px] min-h-[46px] rounded-xl bg-[#FAF5FF] hover:bg-[#EEDBFF] border border-[#E8DDFF] text-[#35105E] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <ScanBarcode className="w-5 h-5" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                disabled={hasQueuedReport}
                onClick={onCompleted}
                className="flex-1 min-h-[46px] px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#15803D] transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>COMPLETED</span>
              </button>

              <button
                type="button"
                disabled={hasQueuedReport}
                onClick={onUnsuccess}
                className="flex-1 min-h-[46px] px-3 rounded-xl bg-[#BA1A1A] hover:bg-[#991B1B] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#BA1A1A] transition-colors whitespace-nowrap"
              >
                <XCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>UNSUCCESS</span>
              </button>
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
