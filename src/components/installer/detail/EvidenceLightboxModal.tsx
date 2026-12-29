import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Modal } from '../../ui';
import { SignedEvidenceImage } from '../SignedEvidenceImage';
import type { CheckinEntry } from './WoCheckinCard';

interface EvidenceLightboxModalProps {
  open: boolean;
  label: string;
  entries?: CheckinEntry[];
  initialIndex?: number;
  entry?: CheckinEntry | null;
  onIndexChange?: (index: number) => void;
  onClose: () => void;
}

export function formatEvidenceCounter(index: number, total: number): string {
  return `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
}

export function getWrappedEvidenceIndex(currentIndex: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (((currentIndex + delta) % total) + total) % total;
}

export function EvidenceLightboxModal({
  open,
  label,
  entries,
  initialIndex = 0,
  entry = null,
  onIndexChange,
  onClose,
}: EvidenceLightboxModalProps) {
  const list = useMemo<CheckinEntry[]>(() => {
    if (entries && entries.length > 0) return entries;
    return entry ? [entry] : [];
  }, [entries, entry]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  const currentIndexRef = useRef(currentIndex);
  const listLengthRef = useRef(list.length);
  const onIndexChangeRef = useRef(onIndexChange);

  currentIndexRef.current = Math.max(0, Math.min(currentIndex, Math.max(0, list.length - 1)));
  listLengthRef.current = list.length;
  onIndexChangeRef.current = onIndexChange;

  useEffect(() => {
    if (!open) return;
    const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, list.length - 1)));
    currentIndexRef.current = clamped;
    setCurrentIndex(clamped);
    setZoomed(false);
  }, [initialIndex, list.length, open]);

  const navigateBy = useCallback((delta: number) => {
    const total = listLengthRef.current;
    if (total <= 1) return;
    const next = getWrappedEvidenceIndex(currentIndexRef.current, delta, total);
    currentIndexRef.current = next;
    setZoomed(false);
    setCurrentIndex(next);
    onIndexChangeRef.current?.(next);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && listLengthRef.current > 1) {
        navigateBy(-1);
      } else if (event.key === 'ArrowRight' && listLengthRef.current > 1) {
        navigateBy(1);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navigateBy, open]);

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

  const handlePrev = () => navigateBy(-1);
  const handleNext = () => navigateBy(1);
  const handleToggleZoom = () => setZoomed((prev) => !prev);

  const counterText = formatEvidenceCounter(safeIndex, list.length);
  const subtitleText = isQueue ? 'Menunggu sinkronisasi offline' : 'Tersimpan di server';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={label}
      subtitle={subtitleText}
      ariaLabel={`Pratinjau foto ${label}`}
      size="xl"
      noBodyPadding
      zIndexClass="z-lightbox"
      headerRight={
        <span
          className="mj-ev-lb-counter"
          aria-label={`Foto ${safeIndex + 1} dari ${list.length}`}
        >
          {counterText}
        </span>
      }
    >
      <div className="mj-ev-lightbox-root">
        {/* Recessed Deep Plum Preview Stage */}
        <div className="mj-ev-lb-stage-wrap">
          <div className="mj-ev-lb-stage">
            <div data-zoomed={zoomed ? 'true' : undefined} className="mj-ev-lb-canvas">
              <button
                type="button"
                onClick={handleToggleZoom}
                aria-pressed={zoomed}
                aria-label={zoomed ? `Perkecil foto ${label}` : `Perbesar foto ${label}`}
                data-zoomed={zoomed ? 'true' : undefined}
                className="mj-ev-lb-zoom-trigger"
              >
                {isQueue ? (
                  <SignedEvidenceImage
                    blob={activeEntry.item.blob}
                    alt={`Foto ${label} (${safeIndex + 1} dari ${list.length})`}
                    className={
                      zoomed
                        ? 'w-full max-w-none h-auto object-contain shrink-0'
                        : 'w-full max-h-[52dvh] sm:max-h-[56dvh] object-contain'
                    }
                  />
                ) : (
                  <SignedEvidenceImage
                    storagePath={activeEntry.record.storagePath}
                    alt={`Foto ${label} (${safeIndex + 1} dari ${list.length})`}
                    className={
                      zoomed
                        ? 'w-full max-w-none h-auto object-contain shrink-0'
                        : 'w-full max-h-[52dvh] sm:max-h-[56dvh] object-contain'
                    }
                  />
                )}
              </button>
            </div>

            {hasMultiple && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Foto sebelumnya"
                  className="mj-ev-lb-nav-side left-3"
                >
                  <ChevronLeft className="w-5 h-5" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Foto berikutnya"
                  className="mj-ev-lb-nav-side right-3"
                >
                  <ChevronRight className="w-5 h-5" strokeWidth={2} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Bottom Tactile Control Toolbar (Zoom + Mobile Prev/Next) */}
        <div className="mj-ev-lb-toolbar">
          {hasMultiple && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Foto sebelumnya"
              className="mj-ev-lb-btn mj-ev-lb-nav-mobile"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" strokeWidth={2} />
              <span className="hidden min-[380px]:inline">Prev</span>
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleToggleZoom}
              aria-pressed={zoomed}
              aria-label={zoomed ? 'Perkecil foto' : 'Perbesar foto'}
              className="mj-ev-lb-btn"
            >
              {zoomed ? (
                <ZoomOut className="w-4 h-4 shrink-0" strokeWidth={1.85} />
              ) : (
                <ZoomIn className="w-4 h-4 shrink-0" strokeWidth={1.85} />
              )}
              <span>{zoomed ? 'Normal' : 'Perbesar'}</span>
            </button>

            <span className="hidden sm:inline-block font-mono text-[11.5px] font-semibold text-ink-secondary tabular-nums px-1">
              {zoomed ? '175%' : '100%'}
            </span>
          </div>

          {hasMultiple && (
            <>
              <span className="hidden sm:inline-block text-[11.5px] text-ink-secondary tabular-nums">
                Gunakan tombol panah kiri / kanan untuk navigasi
              </span>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Foto berikutnya"
                className="mj-ev-lb-btn mj-ev-lb-nav-mobile"
              >
                <span className="hidden min-[380px]:inline">Next</span>
                <ChevronRight className="w-4 h-4 shrink-0" strokeWidth={2} />
              </button>
            </>
          )}
        </div>

        {/* Raised Metadata Panel */}
        <div className="mj-ev-lb-meta space-y-2 text-[12px]">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-ink tabular-nums min-w-0">
              <Clock className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                {capturedIso ? formatDateTimeWIB(capturedIso) : 'Waktu tidak tercatat'}
              </span>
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
                className="min-h-[44px] sm:min-h-[32px] px-2 -my-1.5 sm:my-0 rounded-[8px] text-[11.5px] font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <span>Buka Maps</span>
                <ExternalLink className="w-3 h-3" strokeWidth={2} />
              </a>
            )}
          </div>

          {speedtest && (
            <div className="pt-2 border-t border-border/80 flex items-center gap-3 font-mono text-[11.5px] text-primary font-semibold tabular-nums flex-wrap">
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
      </div>
    </Modal>
  );
}
