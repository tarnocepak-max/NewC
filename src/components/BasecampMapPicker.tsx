import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import { getHighAccuracyPosition } from '../lib/geo';

interface BasecampMapPickerProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456]; // Jakarta default bila belum ada koordinat

export function BasecampMapPicker({ lat, lng, onChange }: BasecampMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      lat !== null && lng !== null ? [lat, lng] : DEFAULT_CENTER;
    const initialZoom = lat !== null && lng !== null ? 15 : 11;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
    }).setView(initialCenter, initialZoom);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      onChangeRef.current(nextLat, nextLng);
    });

    mapRef.current = map;
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: 'morajaws-basecamp-picker-pin',
      html: `<div style="padding:2px 7px;border-radius:6px;background:var(--color-primary);border:1px solid var(--color-deep);color:var(--color-card);font-size:11px;font-weight:600;white-space:nowrap;transform:translate(-50%,-100%);">Basecamp</div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lng], { icon }).addTo(map);
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    map.panTo([lat, lng], { animate: true });
  }, [lat, lng]);

  const handleUseMyLocation = async () => {
    setLocating(true);
    setLocError(null);
    try {
      const fix = await getHighAccuracyPosition(12000);
      const nextLat = Number(fix.lat.toFixed(6));
      const nextLng = Number(fix.lng.toFixed(6));
      onChange(nextLat, nextLng);
      mapRef.current?.setView([nextLat, nextLng], 16);
    } catch (err) {
      setLocError(err instanceof Error ? err.message : 'Gagal membaca GPS perangkat.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12px] text-ink-secondary min-w-0">Klik di peta untuk menentukan koordinat basecamp</span>
        <button
          type="button"
          onClick={() => void handleUseMyLocation()}
          disabled={locating}
          className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[11px] font-medium text-ink-secondary inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <Crosshair className="w-3 h-3" strokeWidth={1.75} />
          <span>{locating ? 'Mencari GPS...' : 'Lokasi Saya'}</span>
        </button>
      </div>
      <div className="isolate border border-border rounded-[6px] overflow-hidden bg-hover">
        <div ref={containerRef} className="w-full h-[220px] relative z-0" aria-label="Peta pemilih koordinat basecamp" />
      </div>
      {locError && <p className="text-[11px] text-status-cancel">{locError}</p>}
    </div>
  );
}
