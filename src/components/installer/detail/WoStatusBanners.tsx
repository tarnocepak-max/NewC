import { CheckCircle2, Clock, Lock, RotateCcw } from 'lucide-react';
import type { QueuedReportItem } from '../../../types/app';
import { SyncStatusBanner } from '../SyncStatusBanner';

interface WoStatusBannersProps {
  hasCheckin: boolean;
  locked: boolean;
  revision: boolean;
  statusLabel: string;
  queuedReport: QueuedReportItem | null;
  feedback: { type: 'ok' | 'error' | 'info'; text: string } | null;
}

export function WoStatusBanners({
  hasCheckin,
  locked,
  revision,
  statusLabel,
  queuedReport,
  feedback,
}: WoStatusBannersProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11.5px] font-bold tracking-wide ${
            hasCheckin
              ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
              : 'bg-[#FFF8EB] border-[#F5D8A8] text-[#B45309]'
          }`}
        >
          {hasCheckin ? (
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
          ) : (
            <Clock className="w-3.5 h-3.5" strokeWidth={2} />
          )}
          <span>{hasCheckin ? 'CHECK-IN AKTIF' : 'BELUM CHECK-IN'}</span>
        </span>
      </div>

      {locked && (
        <div className="rounded-2xl border border-[#E8DDFF] bg-[#FAF5FF] px-3.5 py-2.5 text-[12.5px] text-[#35105E] flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#7135B5] shrink-0" strokeWidth={1.75} />
          <span>
            Work Order berstatus <strong>{statusLabel}</strong> (hanya baca).
          </span>
        </div>
      )}

      {revision && (
        <div className="rounded-2xl border border-[#F5C2C2] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#BA1A1A] flex items-center gap-2">
          <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={2} />
          <span>
            Work Order ini memerlukan revisi. Perbaiki data atau bukti foto lalu kirim ulang.
          </span>
        </div>
      )}

      {queuedReport && (
        <div className="rounded-2xl border border-[#D4C2F8] bg-[#EEDBFF]/50 px-3.5 py-2.5 text-[12.5px] text-[#35105E]">
          WO ini memiliki laporan ({queuedReport.pResult}) di antrean sinkronisasi offline.
        </div>
      )}

      <SyncStatusBanner />

      {feedback && (
        <div
          className={`rounded-2xl border px-3.5 py-2.5 text-[12.5px] font-medium ${
            feedback.type === 'ok'
              ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
              : feedback.type === 'error'
                ? 'bg-[#FEF2F2] border-[#F5C2C2] text-[#BA1A1A]'
                : 'bg-[#EEDBFF]/50 border-[#D4C2F8] text-[#35105E]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
