import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, GlowButton, type NeonBadgeVariant } from '../ui';
import { KpiLiftBox } from '../kpi/KpiLiftBox';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Image as ImageIcon, MapPin, X } from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../lib/date';
import {
  buildGoogleMapsUrl,
  formatAccuracy,
  formatWorkDuration,
} from '../../lib/geo';
import { getAttendanceSignedUrl } from '../../lib/installerOps';
import {
  OSM_ATTRIBUTION_TEXT,
  useReverseGeocodeAddress,
} from '../../lib/reverseGeocode';
import type { AttendanceRecord, InstallerLastLocation, LeaveRecord } from '../../types/app';

export interface AttendanceDetailModalProps {
  open: boolean;
  staffName: string;
  roleLabel?: string;
  contractorName?: string | null;
  attendance: AttendanceRecord | null;
  activeLeave?: LeaveRecord | null;
  lastLocation?: InstallerLastLocation | null;
  onClose: () => void;
}

interface AttendanceMapPoint {
  id: 'in' | 'out' | 'last';
  label: string;
  lat: number;
  lng: number;
  address: string;
  accuracyM: number | null;
  timestampIso: string | null;
  bgColor: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMarkerIcon(label: string, bgColor: string): L.DivIcon {
  return L.divIcon({
    className: 'morajaws-attendance-marker',
    html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:8px;background:${bgColor};border:1px solid var(--color-card);color:var(--color-card);font-size:11px;font-weight:700;line-height:1.2;white-space:nowrap;box-shadow:0 2px 6px rgba(22,13,41,0.28);transform:translate(-50%,-100%);">${escapeHtml(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -24],
  });
}

function isValidCoord(lat: number | null | undefined, lng: number | null | undefined): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
  );
}

function AttendanceMap({ points }: { points: AttendanceMapPoint[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || points.length === 0) return;

    if (!mapRef.current) {
      const map = L.map(containerRef.current, {
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);

      mapRef.current = map;
      layerGroupRef.current = L.layerGroup().addTo(map);
    }

    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!layer) return;

    layer.clearLayers();
    const latLngs: L.LatLngExpression[] = [];

    for (const pt of points) {
      const coords: L.LatLngExpression = [pt.lat, pt.lng];
      latLngs.push(coords);

      const marker = L.marker(coords, {
        icon: buildMarkerIcon(pt.label, pt.bgColor),
      });

      const metaLines = [
        `<strong>${escapeHtml(pt.label)}</strong>`,
        `<div>${escapeHtml(pt.address)}</div>`,
        pt.timestampIso ? `<div>${escapeHtml(formatDateTimeWIB(pt.timestampIso))}</div>` : '',
        pt.accuracyM !== null ? `<div>Akurasi: ${escapeHtml(formatAccuracy(pt.accuracyM))}</div>` : '',
      ].filter(Boolean);

      marker.bindPopup(
        `<div style="font-family:var(--font-sans);font-size:12px;line-height:1.45;">${metaLines.join('')}</div>`,
      );
      marker.addTo(layer);
    }

    if (latLngs.length === 1) {
      map.setView(latLngs[0], 16);
    } else if (latLngs.length > 1) {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => window.clearTimeout(timer);
  }, [points]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  return (
    <div className="isolate rounded-[14px] border border-border overflow-hidden bg-secondary">
      <div
        ref={containerRef}
        aria-label="Peta lokasi absensi Leaflet"
        className="w-full h-[240px] sm:h-[260px] relative z-0"
      />
    </div>
  );
}

export function AttendanceDetailModal({
  open,
  staffName,
  roleLabel,
  contractorName,
  attendance,
  activeLeave = null,
  lastLocation = null,
  onClose,
}: AttendanceDetailModalProps) {
  const [inSelfieUrl, setInSelfieUrl] = useState<string | null>(null);
  const [outSelfieUrl, setOutSelfieUrl] = useState<string | null>(null);
  const [loadingSelfies, setLoadingSelfies] = useState(false);
  const [selfieError, setSelfieError] = useState<string | null>(null);
  const [zoomedSelfie, setZoomedSelfie] = useState<{ title: string; url: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedSelfie) setZoomedSelfie(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open, zoomedSelfie]);

  const inPath = attendance?.selfiePath ?? null;
  const outPath = attendance?.outSelfiePath ?? null;

  useEffect(() => {
    if (!open) {
      setInSelfieUrl(null);
      setOutSelfieUrl(null);
      setSelfieError(null);
      setZoomedSelfie(null);
      setLoadingSelfies(false);
      return;
    }

    if (!inPath && !outPath) {
      setInSelfieUrl(null);
      setOutSelfieUrl(null);
      setSelfieError(null);
      setLoadingSelfies(false);
      return;
    }

    let active = true;
    setLoadingSelfies(true);
    setSelfieError(null);
    setInSelfieUrl(null);
    setOutSelfieUrl(null);

    void Promise.all([
      inPath ? getAttendanceSignedUrl(inPath) : Promise.resolve(null),
      outPath ? getAttendanceSignedUrl(outPath) : Promise.resolve(null),
    ]).then(([inUrl, outUrl]) => {
      if (!active) return;
      setInSelfieUrl(inUrl);
      setOutSelfieUrl(outUrl);
      if ((inPath && !inUrl) || (outPath && !outUrl)) {
        setSelfieError(
          'Sebagian foto selfie belum dapat dimuat. Pastikan bucket attendance dan policy baca aktif.',
        );
      }
      setLoadingSelfies(false);
    });

    return () => {
      active = false;
    };
  }, [inPath, open, outPath]);

  const inAddr = useReverseGeocodeAddress(
    attendance?.lat ?? null,
    attendance?.lng ?? null,
    attendance?.inAddress ?? null,
    open && Boolean(attendance && isValidCoord(attendance.lat, attendance.lng)),
  );
  const outAddr = useReverseGeocodeAddress(
    attendance?.outLat ?? null,
    attendance?.outLng ?? null,
    attendance?.outAddress ?? null,
    open && Boolean(attendance && isValidCoord(attendance.outLat, attendance.outLng)),
  );
  const hasEntryOrExitCoords = Boolean(
    attendance &&
      (isValidCoord(attendance.lat, attendance.lng) ||
        isValidCoord(attendance.outLat, attendance.outLng)),
  );
  const lastAddr = useReverseGeocodeAddress(
    lastLocation?.lat ?? null,
    lastLocation?.lng ?? null,
    null,
    open && !hasEntryOrExitCoords && Boolean(lastLocation && isValidCoord(lastLocation.lat, lastLocation.lng)),
  );
  const showOsmAttribution =
    inAddr.source === 'nominatim' ||
    outAddr.source === 'nominatim' ||
    lastAddr.source === 'nominatim';

  const mapPoints = useMemo<AttendanceMapPoint[]>(() => {
    const pts: AttendanceMapPoint[] = [];
    if (attendance && isValidCoord(attendance.lat, attendance.lng)) {
      pts.push({
        id: 'in',
        label: 'Masuk',
        lat: attendance.lat,
        lng: attendance.lng as number,
        address: inAddr.address,
        accuracyM: attendance.accuracyM ?? null,
        timestampIso: attendance.inAt,
        bgColor: 'var(--color-primary)',
      });
    }
    if (attendance && isValidCoord(attendance.outLat, attendance.outLng)) {
      pts.push({
        id: 'out',
        label: 'Pulang',
        lat: attendance.outLat,
        lng: attendance.outLng as number,
        address: outAddr.address,
        accuracyM: attendance.outAccuracyM ?? null,
        timestampIso: attendance.outAt,
        bgColor: 'var(--color-status-done)',
      });
    }
    if (pts.length === 0 && lastLocation && isValidCoord(lastLocation.lat, lastLocation.lng)) {
      pts.push({
        id: 'last',
        label: 'GPS Terakhir',
        lat: lastLocation.lat,
        lng: lastLocation.lng,
        address: lastAddr.address,
        accuracyM: lastLocation.accuracyM ?? null,
        timestampIso: lastLocation.recordedAt,
        bgColor: 'var(--color-status-info)',
      });
    }
    return pts;
  }, [attendance, inAddr.address, lastAddr.address, lastLocation, outAddr.address]);

  if (!open) return null;

  const todayIso = getTodayIsoWIB();
  const workDate = attendance?.workDate || todayIso;

  let statusLabel = 'Belum Absen';
  let statusVariant: NeonBadgeVariant = 'neon-pending';
  let statusDot = false;
  if (attendance?.outAt) {
    statusLabel = 'Selesai (Pulang)';
    statusVariant = 'neon-neutral';
  } else if (attendance?.inAt) {
    statusLabel = 'Hadir';
    statusVariant = 'neon-success';
    statusDot = true;
  } else if (activeLeave) {
    statusLabel = `Cuti (${activeLeave.kind})`;
    statusVariant = 'neon-info';
  }

  const durationEndMs = attendance?.outAt
    ? new Date(attendance.outAt).getTime()
    : workDate === todayIso && attendance?.inAt
      ? Date.now()
      : null;

  const durationText =
    attendance?.inAt && durationEndMs !== null
      ? formatWorkDuration(attendance.inAt, durationEndMs)
      : '—';

  const subtitleParts = [
    formatDateWIB(workDate),
    roleLabel || null,
    contractorName || null,
  ].filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Absensi ${staffName}`}
      className="fixed inset-0 z-modal bg-deep/70 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="tactile-card rounded-[18px] w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-border flex items-start justify-between gap-3 shrink-0 bg-surface">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[15px] font-semibold text-ink truncate">
                {staffName}
              </h2>
              <Badge variant={statusVariant} dot={statusDot} size="default">
                {statusLabel}
              </Badge>
            </div>
            <p className="text-[12px] text-ink-muted tabular-nums truncate">
              {subtitleParts.join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail absensi"
            className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-background">
          {/* Jam & Durasi */}
          <div className="tactile-card kpi-lift-strip rounded-[14px] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3 rounded-t-[13px] sm:rounded-tr-none sm:rounded-l-[13px]">
              <div className="text-[11.5px] text-ink-muted">Jam Masuk (WIB)</div>
              <div className="font-display text-[14px] font-semibold text-ink tabular-nums mt-0.5">
                {attendance?.inAt ? formatDateTimeWIB(attendance.inAt) : '—'}
              </div>
              {attendance?.accuracyM != null && (
                <div className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                  Akurasi: {formatAccuracy(attendance.accuracyM)}
                </div>
              )}
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3">
              <div className="text-[11.5px] text-ink-muted">Jam Pulang (WIB)</div>
              <div className="font-display text-[14px] font-semibold text-ink tabular-nums mt-0.5">
                {attendance?.outAt ? formatDateTimeWIB(attendance.outAt) : '—'}
              </div>
              {attendance?.outAccuracyM != null && (
                <div className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                  Akurasi: {formatAccuracy(attendance.outAccuracyM)}
                </div>
              )}
            </KpiLiftBox>
            <KpiLiftBox tone="surface" stripCell className="bg-card px-4 py-3 rounded-b-[13px] sm:rounded-bl-none sm:rounded-r-[13px]">
              <div className="text-[11.5px] text-ink-muted">Durasi Kerja</div>
              <div className="font-display text-[14px] font-semibold text-primary tabular-nums mt-0.5">
                {durationText}
              </div>
              {attendance?.inAt && !attendance.outAt && workDate === todayIso && (
                <div className="text-[11px] text-status-done mt-0.5">Sedang berjalan</div>
              )}
            </KpiLiftBox>
          </div>

          {selfieError && (
            <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3.5 py-2.5 text-[12px] text-status-cancel">
              {selfieError}
            </div>
          )}

          {/* Foto Selfie */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="tactile-card rounded-[14px] overflow-hidden flex flex-col">
              <div className="px-3.5 py-2 border-b border-border flex items-center justify-between gap-2 bg-secondary">
                <span className="text-[12px] font-semibold text-ink">Selfie Masuk</span>
                {attendance?.lat != null && attendance?.lng != null && (
                  <a
                    href={buildGoogleMapsUrl({ lat: attendance.lat, lng: attendance.lng })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[32px] text-[11.5px] text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <span>Maps</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  </a>
                )}
              </div>
              {loadingSelfies && inPath ? (
                <div className="h-[190px] flex items-center justify-center text-[12px] text-ink-muted">
                  Memuat foto...
                </div>
              ) : inSelfieUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setZoomedSelfie({
                      title: `Selfie Masuk · ${staffName}`,
                      url: inSelfieUrl,
                    })
                  }
                  className="bg-deep flex items-center justify-center h-[190px] w-full cursor-pointer"
                >
                  <img
                    src={inSelfieUrl}
                    alt={`Selfie masuk ${staffName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </button>
              ) : (
                <div className="h-[190px] flex flex-col items-center justify-center gap-1.5 text-[12px] text-ink-muted px-4 text-center">
                  <ImageIcon className="w-5 h-5" strokeWidth={1.75} />
                  <span>{inPath ? 'Foto tidak dapat dimuat.' : 'Belum ada selfie masuk.'}</span>
                </div>
              )}
              {attendance?.lat != null && attendance?.lng != null && (
                <div className="px-3.5 py-2 border-t border-border text-[11.5px] text-ink-secondary flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span className="break-words">
                    {inAddr.address}
                    {attendance.accuracyM != null ? ` · ${formatAccuracy(attendance.accuracyM)}` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="tactile-card rounded-[14px] overflow-hidden flex flex-col">
              <div className="px-3.5 py-2 border-b border-border flex items-center justify-between gap-2 bg-secondary">
                <span className="text-[12px] font-semibold text-ink">Selfie Pulang</span>
                {attendance?.outLat != null && attendance?.outLng != null && (
                  <a
                    href={buildGoogleMapsUrl({ lat: attendance.outLat, lng: attendance.outLng })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[32px] text-[11.5px] text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <span>Maps</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  </a>
                )}
              </div>
              {loadingSelfies && outPath ? (
                <div className="h-[190px] flex items-center justify-center text-[12px] text-ink-muted">
                  Memuat foto...
                </div>
              ) : outSelfieUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setZoomedSelfie({
                      title: `Selfie Pulang · ${staffName}`,
                      url: outSelfieUrl,
                    })
                  }
                  className="bg-deep flex items-center justify-center h-[190px] w-full cursor-pointer"
                >
                  <img
                    src={outSelfieUrl}
                    alt={`Selfie pulang ${staffName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </button>
              ) : (
                <div className="h-[190px] flex flex-col items-center justify-center gap-1.5 text-[12px] text-ink-muted px-4 text-center">
                  <ImageIcon className="w-5 h-5" strokeWidth={1.75} />
                  <span>
                    {outPath
                      ? 'Foto tidak dapat dimuat.'
                      : attendance?.outAt
                        ? 'Selfie pulang belum tersimpan.'
                        : 'Belum absen pulang.'}
                  </span>
                </div>
              )}
              {attendance?.outLat != null && attendance?.outLng != null && (
                <div className="px-3.5 py-2 border-t border-border text-[11.5px] text-ink-secondary flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-status-done shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span className="break-words">
                    {outAddr.address}
                    {attendance.outAccuracyM != null
                      ? ` · ${formatAccuracy(attendance.outAccuracyM)}`
                      : ''}
                  </span>
                </div>
              )}
            </div>
          </div>

          {showOsmAttribution && (
            <p className="text-[11px] text-ink-muted -mt-2">Alamat: {OSM_ATTRIBUTION_TEXT}</p>
          )}

          {/* Peta Leaflet */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-[13px] font-semibold text-ink">
                Peta Lokasi Absensi
              </h3>
              {mapPoints.length > 0 && (
                <a
                  href={buildGoogleMapsUrl({ lat: mapPoints[0].lat, lng: mapPoints[0].lng })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tactile-control min-h-[44px] px-3 rounded-[10px] text-[12px] font-medium text-primary inline-flex items-center gap-1.5"
                >
                  <span>Buka Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                </a>
              )}
            </div>
            {mapPoints.length > 0 ? (
              <AttendanceMap points={mapPoints} />
            ) : (
              <div className="tactile-card rounded-[14px] px-4 py-6 text-center text-[12px] text-ink-muted">
                Koordinat GPS tidak tersedia untuk ditampilkan pada peta.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-border flex justify-end shrink-0 bg-surface">
          <GlowButton
            type="button"
            isLightSurface
            outerGlowColor="#9D5CFF"
            onClick={onClose}
            className="tactile-control min-h-[44px] px-5 rounded-[10px] text-[13px] font-semibold text-ink inline-flex items-center justify-center cursor-pointer"
          >
            Tutup
          </GlowButton>
        </div>
      </div>

      {/* Lightbox zoom selfie */}
      {zoomedSelfie && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedSelfie.title}
          className="fixed inset-0 z-stacked-alert bg-deep/85 flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomedSelfie(null);
          }}
        >
          <div
            className="tactile-card rounded-[18px] max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
              <span className="font-display text-[13px] font-semibold text-ink truncate">
                {zoomedSelfie.title}
              </span>
              <button
                type="button"
                onClick={() => setZoomedSelfie(null)}
                aria-label="Tutup pratinjau"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-deep flex items-center justify-center">
              <img
                src={zoomedSelfie.url}
                alt={zoomedSelfie.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[75dvh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
