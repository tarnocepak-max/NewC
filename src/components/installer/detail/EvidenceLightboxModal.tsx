import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import { buildGoogleMapsUrl, formatAccuracy, formatCoords } from '../../../lib/geo';
import type { SpeedtestMeta } from '../../../types/app';
import { Button, Modal } from '../../ui';
import { SignedEvidenceImage } from '../SignedEvidenceImage';
import type { CheckinEntry } from './WoCheckinCard';

interface EvidenceLightboxModalProps {
  open: boolean;
  label: string;
  entries?: CheckinEntry[];
  initialIndex?: number;
  entry?: CheckinEntry | null;
  onClose: () => void;
}

export function EvidenceLightboxModal({
  open,
  label,
  entries,
  initialIndex = 0,
  entry = null,
  onClose,
}: EvidenceLightboxModalProps) {
  const list = useMemo<CheckinEntry[]>(() => {
    if (entries && entries.length > 0) return entries;
    return entry ? [entry] : [];
  }, [entries, entry]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, list.length - 1)));
    setCurrentIndex(clamped);
    setZoomed(false);
  }, [initialIndex, list.length, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && list.length > 1) {
        setZoomed(false);
        setCurrentIndex((prev) => (prev - 1 + list.length) % list.length);
      } else if (event.key === 'ArrowRight' && list.length > 1) {
        setZoomed(false);
        setCurrentIndex((prev) => (prev + 1) % list.length);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [list.length, open]);

  if (!open || list.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(currentIndex, list.length - 1));
  const activeEntry = list[safeIndex];
  const hasMultiple = list.length > 1;

  const isQueue = activeEntry.source === 'queue';
  const lat = isQueue ? activeEntry.item.lat : activeEntry.record.lat;
  const lng = isQueue ? activeEntry.item.lng : activeEntry.record.lng;
  const accuracyM = isQueue ? activeEntry.item.accuracyM : activeEntry.record.accuracyM;
  const createdAt = isQueue ? activeEntry.item.createdAt : activeEntry.record.createdAt;
  const meta = isQueue ? activeEntry.item.meta : activeEntry.record.meta;
  const capturedIso =
    meta && typeof meta.captured_at_iso === 'string' ? meta.captured_at_iso : createdAt;
  const installerName =
    meta && typeof meta.installer_name === 'string' ? meta.installer_name.trim() : '';
  const speedtest =
    meta?.speedtest && typeof meta.speedtest === 'object'
      ? (meta.speedtest as SpeedtestMeta)
      : null;

  const hasCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  const handlePrev = () => {
    setZoomed(false);
    setCurrentIndex((prev) => (prev - 1 + list.length) % list.length);
  };

  const handleNext = () => {
    setZoomed(false);
    setCurrentIndex((prev) => (prev + 1) % list.length);
  };

  const titleText = hasMultiple ? `${label} (${safeIndex + 1}/${list.length})` : label;
  const subtitleText = isQueue ? 'Menunggu sinkronisasi offline' : 'Tersimpan di server';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleText}
      subtitle={subtitleText}
      ariaLabel={`Pratinjau foto ${label}`}
      size="xl"
      noBodyPadding
      zIndexClass="z-lightbox"
      headerRight={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setZoomed((prev) => !prev)}
          aria-pressed={zoomed}
          aria-label={zoomed ? 'Perkecil foto' : 'Perbesar foto'}
          leftIcon={
            zoomed ? (
              <ZoomOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <ZoomIn className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            )
          }
          className="min-w-[44px] sm:min-w-0"
        >
          <span className="hidden sm:inline">{zoomed ? 'Normal' : 'Perbesar'}</span>
        </Button>
      }
    >
      {/* Viewport */}
      <div className="relative flex-1 min-h-[240px] bg-deep flex items-center justify-center overflow-auto">
        <div
          onClick={() => setZoomed((prev) => !prev)}
          className={`w-full h-full flex items-center justify-center ${
            zoomed ? 'cursor-zoom-out overflow-auto' : 'cursor-zoom-in'
          }`}
        >
          {isQueue ? (
            <SignedEvidenceImage
              blob={activeEntry.item.blob}
              alt={`Foto ${label} (${safeIndex + 1} dari ${list.length})`}
              className={
                zoomed
                  ? 'w-[175%] max-w-none h-auto object-contain transition-transform duration-150'
                  : 'w-full max-h-[58dvh] object-contain transition-transform duration-150'
              }
            />
          ) : (
            <SignedEvidenceImage
              storagePath={activeEntry.record.storagePath}
              alt={`Foto ${label} (${safeIndex + 1} dari ${list.length})`}
              className={
                zoomed
                  ? 'w-[175%] max-w-none h-auto object-contain transition-transform duration-150'
                  : 'w-full max-h-[58dvh] object-contain transition-transform duration-150'
              }
            />
          )}
        </div>

        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Foto sebelumnya"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-[10px] bg-deep/75 hover:bg-deep/90 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-5 h-5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Foto berikutnya"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-[10px] bg-deep/75 hover:bg-deep/90 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-5 h-5" strokeWidth={2} />
            </button>
          </>
        )}
      </div>

      {/* Metadata */}
      <div className="px-4 py-3 bg-secondary/60 border-t border-border space-y-2 text-[12px] shrink-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-ink tabular-nums">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
            <span>{capturedIso ? formatDateTimeWIB(capturedIso) : 'Waktu tidak tercatat'}</span>
          </div>

          {installerName && (
            <div className="flex items-center gap-1.5 text-ink-secondary min-w-0">
              <User className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
              <span className="truncate">{installerName}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-ink-secondary font-mono text-[11.5px] tabular-nums min-w-0">
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
            <span className="truncate">
              {hasCoords
                ? `${formatCoords(lat, lng)} · ${formatAccuracy(accuracyM)}`
                : 'GPS tidak tersedia'}
            </span>
          </div>

          {hasCoords && (
            <a
              href={buildGoogleMapsUrl({ lat, lng })}
              target="_blank"
              rel="noreferrer"
              className="text-[11.5px] font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              <span>Buka Maps</span>
              <ExternalLink className="w-3 h-3" strokeWidth={2} />
            </a>
          )}
        </div>

        {speedtest && (
          <div className="pt-1.5 border-t border-border flex items-center gap-3 font-mono text-[11.5px] text-primary font-semibold tabular-nums flex-wrap">
            <span>DL {speedtest.download_mbps ?? '—'} Mbps</span>
            <span aria-hidden="true" className="text-lilac-soft">
              ·
            </span>
            <span>UL {speedtest.upload_mbps ?? '—'} Mbps</span>
            <span aria-hidden="true" className="text-lilac-soft">
              ·
            </span>
            <span>Ping {speedtest.ping_ms ?? '—'} ms</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
