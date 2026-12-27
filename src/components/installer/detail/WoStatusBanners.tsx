import { AlertCircle, CheckCircle2, Clock, Lock, RotateCcw } from 'lucide-react';
import type { CheckinWorkflowStatus, QueuedReportItem } from '../../../types/app';
import { Badge, SuccessMark } from '../../ui';
import { SyncStatusBanner } from '../SyncStatusBanner';

interface WoStatusBannersProps {
  hasCheckin: boolean;
  checkinStatus?: CheckinWorkflowStatus;
  locked: boolean;
  revision: boolean;
  statusLabel: string;
  queuedReport: QueuedReportItem | null;
  feedback: { type: 'ok' | 'error' | 'info'; text: string } | null;
}

export function WoStatusBanners({
  hasCheckin,
  checkinStatus,
  locked,
  revision,
  statusLabel,
  queuedReport,
  feedback,
}: WoStatusBannersProps) {
  const effectiveStatus: CheckinWorkflowStatus =
    checkinStatus ?? (hasCheckin ? 'CHECKIN_CONFIRMED' : 'NOT_CHECKED_IN');

  const badgeMeta =
    effectiveStatus === 'CHECKIN_CONFIRMED'
      ? {
          variant: 'neon-success' as const,
          dot: true,
          label: 'Check-In Aktif',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />,
        }
      : effectiveStatus === 'CHECKIN_PENDING'
        ? {
            variant: 'neon-pending' as const,
            dot: true,
            label: 'Check-In Menunggu Konfirmasi',
            icon: <Clock className="w-3.5 h-3.5" strokeWidth={2} />,
          }
        : effectiveStatus === 'CHECKIN_FAILED'
          ? {
              variant: 'neon-danger' as const,
              dot: false,
              label: 'Check-In Gagal',
              icon: <AlertCircle className="w-3.5 h-3.5" strokeWidth={2} />,
            }
          : {
              variant: 'neon-pending' as const,
              dot: false,
              label: 'Belum Check-In',
              icon: <Clock className="w-3.5 h-3.5" strokeWidth={2} />,
            };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 flex-wrap">
        <Badge
          variant={badgeMeta.variant}
          dot={badgeMeta.dot}
          icon={badgeMeta.icon}
        >
          {badgeMeta.label}
        </Badge>
      </div>

      {locked && (
        <div className="rounded-[14px] border border-border bg-secondary px-3.5 py-2.5 text-[12.5px] text-ink flex items-center gap-2">
          <Lock className="w-4 h-4 text-primary shrink-0" strokeWidth={1.75} />
          <span>
            Work Order berstatus <strong>{statusLabel}</strong> (hanya baca).
          </span>
        </div>
      )}

      {revision && (
        <div className="rounded-[14px] border border-status-cancel-border bg-status-cancel-bg px-3.5 py-2.5 text-[12.5px] text-status-cancel flex items-center gap-2">
          <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={2} />
          <span>
            Work Order ini memerlukan revisi. Perbaiki data atau bukti foto lalu kirim ulang.
          </span>
        </div>
      )}

      {queuedReport && (
        <div className="rounded-[14px] border border-lilac-soft bg-primary-soft px-3.5 py-2.5 text-[12.5px] text-primary font-medium">
          WO ini memiliki laporan ({queuedReport.pResult}) di antrean sinkronisasi offline.
        </div>
      )}

      <SyncStatusBanner />

      {feedback &&
        (feedback.type === 'ok' ? (
          <SuccessMark label={feedback.text} />
        ) : (
          <div
            className={`rounded-[14px] border px-3.5 py-2.5 text-[12.5px] font-medium ${
              feedback.type === 'error'
                ? 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                : 'bg-primary-soft border-lilac-soft text-primary'
            }`}
          >
            {feedback.text}
          </div>
        ))}
    </div>
  );
}
