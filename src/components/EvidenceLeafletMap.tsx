import { useEffect, useMemo, useRef } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, MapPin } from 'lucide-react';
import { formatDateTimeWIB } from '../lib/date';
import { formatAccuracy, formatCoords, formatDistanceMeters } from '../lib/geo';
import { computeEvidenceDistances } from '../lib/verificationOps';
import type { EvidenceGeoPoint } from '../types/app';

interface EvidenceLeafletMapProps {
  points: EvidenceGeoPoint[];
  onSelectPointPhoto?: (point: EvidenceGeoPoint) => void;
}

const MARKER_COLORS: Record<EvidenceGeoPoint['label'], { bg: string; border: string }> = {
  Rumah: { bg: 'var(--color-primary)', border: 'var(--color-deep)' },
  FAT: { bg: 'var(--color-status-pending)', border: 'var(--color-status-pending)' },
  Redaman: { bg: 'var(--color-status-done)', border: 'var(--color-status-done)' },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildLabeledIcon(label: EvidenceGeoPoint['label']): L.DivIcon {
  const palette = MARKER_COLORS[label];
  return L.divIcon({
    className: 'morajaws-labeled-marker',
    html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;background:${palette.bg};border:1px solid ${palette.border};color:var(--color-card);font-size:11px;font-weight:600;line-height:1.25;white-space:nowrap;transform:translate(-50%,-100%);">${escapeHtml(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -24],
  });
}

export function EvidenceLeafletMap({ points, onSelectPointPhoto }: EvidenceLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const distances = useMemo(() => computeEvidenceDistances(points), [points]);

  useEffect(() => {
    if (!containerRef.current || points.length === 0) return;

    if (!mapRef.current) {
      const map = L.map(containerRef.current, {
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);

      layerGroupRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
    }

    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();

    // Garis putus-putus penghubung antar titik untuk membantu pembacaan jarak visual
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const a = points[i];
        const b = points[j];
        const pair = distances.find((d) => d.id === `${a.slot}-${b.slot}`);
        const line = L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          {
            color: getComputedStyle(document.documentElement).getPropertyValue('--color-ink-muted').trim() || 'gray',
            weight: 1.5,
            dashArray: '4 4',
            opacity: 0.75,
          },
        );
        if (pair) {
          line.bindTooltip(`${pair.fromLabel} ↔ ${pair.toLabel}: ${formatDistanceMeters(pair.meters)}`, {
            sticky: true,
          });
        }
        line.addTo(layerGroup);
      }
    }

    const latLngs: L.LatLngExpression[] = [];
    for (const pt of points) {
      const latLng: L.LatLngExpression = [pt.lat, pt.lng];
      latLngs.push(latLng);

      const popupHtml = `
        <div style="font-size:12px;line-height:1.4;color:var(--color-ink);min-width:170px;">
          <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(pt.label)}</div>
          <div>Koordinat: ${escapeHtml(formatCoords(pt.lat, pt.lng))}</div>
          <div>Akurasi: ${escapeHtml(formatAccuracy(pt.accuracyM))}</div>
          <div>Waktu foto: ${escapeHtml(formatDateTimeWIB(pt.capturedAt))}</div>
          <div style="margin-top:6px;">
            <a href="${escapeHtml(pt.googleMapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--color-primary);font-weight:500;text-decoration:underline;">Buka di Google Maps</a>
          </div>
        </div>
      `;

      const marker = L.marker(latLng, { icon: buildLabeledIcon(pt.label) }).bindPopup(popupHtml);
      marker.addTo(layerGroup);
    }

    if (latLngs.length === 1) {
      map.setView(latLngs[0], 17);
    } else {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 18 });
    }

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (mapRef.current) {
              mapRef.current.invalidateSize();
            }
          })
        : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [points, distances]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  if (points.length === 0) {
    return (
      <div className="rounded-[14px] border border-border bg-secondary/45 px-4 py-8 text-center">
        <MapPin className="w-5 h-5 text-ink-muted mx-auto mb-2" strokeWidth={1.5} />
        <p className="text-[13px] font-semibold text-ink-secondary">
          Belum ada koordinat GPS pada bukti foto
        </p>
        <p className="text-[12px] text-ink-muted mt-1 leading-relaxed">
          Peta OpenStreetMap akan menampilkan penanda Rumah, FAT, dan Redaman bila evidence memiliki nilai lat/lng.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="isolate rounded-[14px] border border-border overflow-hidden bg-secondary">
        <div
          ref={containerRef}
          aria-label="Peta lokasi bukti verifikasi OpenStreetMap"
          className="w-full h-[280px] sm:h-[340px] relative z-0"
        />
      </div>

      {/* Ringkasan jarak antar titik (informatif saja) */}
      <div className="rounded-[14px] border border-border bg-surface overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-border bg-secondary/60 flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-[12px] font-semibold text-ink">
            Jarak Antar Titik & Metadata GPS
          </span>
          <span className="text-[11px] text-ink-muted">
            Informasi untuk dispatch, bukan penolakan otomatis
          </span>
        </div>

        {distances.length > 0 && (
          <div className="px-3.5 py-2 border-b border-border flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px]">
            {distances.map((pair) => (
              <div key={pair.id} className="inline-flex items-center gap-1.5">
                <span className="text-ink-secondary">
                  {pair.fromLabel} ↔ {pair.toLabel}:
                </span>
                <span className="font-code font-semibold text-ink tabular-nums">
                  {formatDistanceMeters(pair.meters)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Tampilan kartu mobile (<768px) */}
        <div className={`${TABLE_MOBILE_BLOCK} p-2.5 space-y-2`}>
          {points.map((pt) => {
            const palette = MARKER_COLORS[pt.label];
            return (
              <div
                key={pt.evidenceId}
                className="rounded-[12px] border border-border bg-surface p-3 space-y-2 text-[12px]"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectPointPhoto?.(pt)}
                    className={`inline-flex items-center gap-1.5 text-left font-semibold text-ink min-w-0 ${
                      onSelectPointPhoto && pt.signedUrl ? 'hover:underline cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: palette.bg }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{pt.label}</span>
                  </button>
                  <span className="font-code text-[11px] tabular-nums text-ink-secondary shrink-0">
                    {formatAccuracy(pt.accuracyM)}
                  </span>
                </div>
                <div className="space-y-1 text-[11.5px] text-ink-secondary">
                  <p className="font-code tabular-nums break-all">{formatCoords(pt.lat, pt.lng)}</p>
                  <p className="font-code tabular-nums">{formatDateTimeWIB(pt.capturedAt)}</p>
                </div>
                <div className="pt-1 flex justify-end">
                  <a
                    href={pt.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[8px] border border-border bg-secondary/40 text-primary hover:bg-hover font-semibold text-[12px]"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-border bg-secondary/30 text-ink-muted">
                <th className="px-3.5 py-2 font-medium">Titik</th>
                <th className="px-3.5 py-2 font-medium">Koordinat</th>
                <th className="px-3.5 py-2 font-medium text-right">Akurasi</th>
                <th className="px-3.5 py-2 font-medium">Waktu Foto (WIB)</th>
                <th className="px-3.5 py-2 font-medium text-right">Tautan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {points.map((pt) => {
                const palette = MARKER_COLORS[pt.label];
                return (
                  <tr key={pt.evidenceId} className="table-row-hover">
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-medium text-ink">
                      <button
                        type="button"
                        onClick={() => onSelectPointPhoto?.(pt)}
                        className={`inline-flex items-center gap-1.5 text-left ${
                          onSelectPointPhoto && pt.signedUrl ? 'hover:underline cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: palette.bg }}
                          aria-hidden="true"
                        />
                        <span>{pt.label}</span>
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5 font-code tabular-nums text-ink-secondary whitespace-nowrap">
                      {formatCoords(pt.lat, pt.lng)}
                    </td>
                    <td className="px-3.5 py-2.5 font-code tabular-nums text-ink-secondary text-right whitespace-nowrap">
                      {formatAccuracy(pt.accuracyM)}
                    </td>
                    <td className="px-3.5 py-2.5 font-code tabular-nums text-ink-secondary whitespace-nowrap">
                      {formatDateTimeWIB(pt.capturedAt)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <a
                        href={pt.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
                      >
                        <span>Google Maps</span>
                        <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
