import { Camera, CheckCircle2, Clock } from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import { formatAccuracy, formatCoords, formatWorkDuration } from '../../../lib/geo';
import type { EvidenceRecord, QueuedUploadItem } from '../../../types/app';
import { Button, Card, LoadingSkeleton } from '../../ui';
import { SignedEvidenceImage } from '../SignedEvidenceImage';
import { getLatestCheckinEntry } from './woDetailUtils';
import { PhotoUploadStatus } from './PhotoUploadStatus';

export type CheckinEntry =
  | { source: 'remote'; record: EvidenceRecord }
  | { source: 'queue'; item: QueuedUploadItem };

interface WoCheckinCardProps {
  hasCheckin: boolean;
  checkinStartIso: string | null;
  nowMs: number;
  entries: CheckinEntry[];
  evidenceLoading: boolean;
  evidenceError: string | null;
  locked: boolean;
  isOnline?: boolean;
  syncing?: boolean;
  onRetrySync?: () => void;
  onOpenCheckinCamera: () => void;
}

export function WoCheckinCard({
  hasCheckin,
  checkinStartIso,
  nowMs,
  entries,
  evidenceLoading,
  evidenceError,
  locked,
  isOnline = true,
  syncing = false,
  onRetrySync,
  onOpenCheckinCamera,
}: WoCheckinCardProps) {
  const latestEntry = getLatestCheckinEntry(entries);

  return (
    <Card
      as="section"
      aria-label="Check-In Foto Rumah Pelanggan"
      padding="md"
      radius="md"
      className="space-y-3.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display text-[15px] font-semibold text-ink">
            Check-In Foto Rumah
          </h2>
          <p className="text-[12.5px] text-ink-secondary leading-relaxed">
            Ambil foto tampak depan rumah pelanggan langsung dari kamera aplikasi (watermark &amp; GPS otomatis, tanpa galeri).
          </p>
        </div>
        {hasCheckin ? (
          <CheckCircle2 className="w-5 h-5 text-status-done shrink-0 mt-0.5" strokeWidth={2} />
        ) : (
          <Clock className="w-5 h-5 text-status-pending shrink-0 mt-0.5" strokeWidth={2} />
        )}
      </div>

      {hasCheckin && (
        <div className="rounded-[12px] bg-status-done-bg border border-status-done-border px-3 py-2 flex items-center justify-between gap-2 text-[12.5px] text-status-done">
          <span className="font-semibold">Check-In aktif</span>
          <span className="font-code font-bold tabular-nums">
            Durasi {formatWorkDuration(checkinStartIso, nowMs)}
          </span>
        </div>
      )}

      {!locked && (
        <Button
          variant={hasCheckin ? 'secondary' : 'primary'}
          size="lg"
          fullWidth
          onClick={onOpenCheckinCamera}
          leftIcon={<Camera className="w-4.5 h-4.5" strokeWidth={1.75} />}
        >
          {hasCheckin ? 'Ambil Ulang Foto Check-In' : 'CHECK IN Sekarang'}
        </Button>
      )}

      {evidenceLoading && (
        <LoadingSkeleton variant="block" heightClass="h-28" ariaLabel="Memuat foto check-in..." />
      )}
      {evidenceError && (
        <p className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[10px] px-3 py-2">
          {evidenceError}
        </p>
      )}

      {latestEntry && (
        <div className="pt-1">
          {latestEntry.source === 'queue' ? (
            <div
              key={latestEntry.item.id}
              data-testid="checkin-latest-photo"
              className="rounded-[14px] border border-status-pending-border bg-status-pending-bg overflow-hidden"
            >
              <SignedEvidenceImage
                blob={latestEntry.item.blob}
                alt="Foto check-in antrean offline"
                className="w-full h-44 object-cover"
              />
              <PhotoUploadStatus
                entry={latestEntry}
                isOnline={isOnline}
                syncing={syncing}
                onRetry={onRetrySync}
                caption={`${formatDateTimeWIB(
                  typeof latestEntry.item.meta?.captured_at_iso === 'string'
                    ? latestEntry.item.meta.captured_at_iso
                    : latestEntry.item.createdAt,
                )} · ${formatCoords(latestEntry.item.lat, latestEntry.item.lng)} (${formatAccuracy(
                  latestEntry.item.accuracyM,
                )})`}
              />
            </div>
          ) : (
            <div
              key={latestEntry.record.id}
              data-testid="checkin-latest-photo"
              className="rounded-[14px] border border-border bg-secondary/60 overflow-hidden"
            >
              <SignedEvidenceImage
                storagePath={latestEntry.record.storagePath}
                alt="Foto check-in rumah pelanggan"
                className="w-full h-44 object-cover"
              />
              <PhotoUploadStatus
                entry={latestEntry}
                caption={`${
                  latestEntry.record.createdAt ||
                  typeof latestEntry.record.meta?.captured_at_iso === 'string'
                    ? formatDateTimeWIB(
                        typeof latestEntry.record.meta?.captured_at_iso === 'string'
                          ? latestEntry.record.meta.captured_at_iso
                          : latestEntry.record.createdAt || '',
                      )
                    : 'Baru saja'
                } · ${formatCoords(latestEntry.record.lat, latestEntry.record.lng)} (${formatAccuracy(
                  latestEntry.record.accuracyM,
                )})`}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
