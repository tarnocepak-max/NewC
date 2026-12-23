import { Camera, CheckCircle2, Clock } from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import { formatAccuracy, formatCoords, formatWorkDuration } from '../../../lib/geo';
import type { EvidenceRecord, QueuedUploadItem } from '../../../types/app';
import { SignedEvidenceImage } from '../SignedEvidenceImage';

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
  onOpenCheckinCamera,
}: WoCheckinCardProps) {
  return (
    <section
      aria-label="Check-In Foto Rumah Pelanggan"
      className="rounded-2xl bg-white border border-[#E8DDFF] p-4 space-y-3.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[15px] font-bold text-[#1F1638]">
            Check-In Foto Rumah
          </h2>
          <p className="text-[12.5px] text-[#655C70] leading-relaxed">
            Ambil foto tampak depan rumah pelanggan langsung dari kamera aplikasi (watermark &amp; GPS otomatis, tanpa galeri).
          </p>
        </div>
        {hasCheckin ? (
          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" strokeWidth={2} />
        ) : (
          <Clock className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" strokeWidth={2} />
        )}
      </div>

      {hasCheckin && (
        <div className="rounded-xl bg-[#EEFBF3] border border-[#B8E7C9] px-3 py-2 flex items-center justify-between gap-2 text-[12.5px] text-[#15803D]">
          <span className="font-semibold">Check-In aktif</span>
          <span className="font-mono font-bold tabular-nums">
            Durasi {formatWorkDuration(checkinStartIso, nowMs)}
          </span>
        </div>
      )}

      {!locked && (
        <button
          type="button"
          onClick={onOpenCheckinCamera}
          className={`w-full min-h-[48px] px-4 rounded-xl text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            hasCheckin
              ? 'bg-[#FAF5FF] hover:bg-[#EEDBFF] border border-[#E8DDFF] text-[#35105E]'
              : 'bg-[#7135B5] hover:bg-[#5E2A99] text-white'
          }`}
        >
          <Camera className="w-4.5 h-4.5" strokeWidth={1.75} />
          <span>{hasCheckin ? 'Ambil Ulang Foto Check-In' : 'CHECK IN Sekarang'}</span>
        </button>
      )}

      {evidenceLoading && (
        <p className="text-[12px] text-[#655C70]">Memuat foto check-in...</p>
      )}
      {evidenceError && (
        <p className="text-[12px] text-[#BA1A1A] bg-[#FEF2F2] border border-[#F5C2C2] rounded-xl px-3 py-2">
          {evidenceError}
        </p>
      )}

      {entries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {entries.map((entry) => {
            if (entry.source === 'queue') {
              return (
                <div
                  key={entry.item.id}
                  className="rounded-xl border border-[#F5D8A8] bg-[#FFF8EB] overflow-hidden"
                >
                  <SignedEvidenceImage
                    blob={entry.item.blob}
                    alt="Foto check-in antrean offline"
                    className="w-full h-40 object-cover"
                  />
                  <div className="px-3 py-2 text-[11.5px] text-[#B45309] tabular-nums leading-snug">
                    Menunggu sinkron · {formatDateTimeWIB(entry.item.createdAt)} ·{' '}
                    {formatCoords(entry.item.lat, entry.item.lng)} ({formatAccuracy(entry.item.accuracyM)})
                  </div>
                </div>
              );
            }
            return (
              <div
                key={entry.record.id}
                className="rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] overflow-hidden"
              >
                <SignedEvidenceImage
                  storagePath={entry.record.storagePath}
                  alt="Foto check-in rumah pelanggan"
                  className="w-full h-40 object-cover"
                />
                <div className="px-3 py-2 text-[11.5px] text-[#655C70] tabular-nums leading-snug">
                  Tersimpan ·{' '}
                  {entry.record.createdAt ? formatDateTimeWIB(entry.record.createdAt) : 'Baru saja'}{' '}
                  · {formatCoords(entry.record.lat, entry.record.lng)} (
                  {formatAccuracy(entry.record.accuracyM)})
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
