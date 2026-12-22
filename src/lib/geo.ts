import type { GeoFix } from '../types/app';

export function getHighAccuracyPosition(timeoutMs = 15000): Promise<GeoFix> {
  return new Promise<GeoFix>((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS / Geolocation tidak didukung pada perangkat ini.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          capturedAtIso: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Izin lokasi ditolak. Aktifkan GPS dan izinkan akses lokasi.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Waktu tunggu sinyal GPS habis. Coba di area yang lebih terbuka.'));
        } else {
          reject(new Error('Gagal membaca koordinat GPS. Pastikan GPS aktif.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0,
      },
    );
  });
}

export function formatCoords(lat: number | null | undefined, lng: number | null | undefined): string {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return '—';
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function formatAccuracy(accuracyM: number | null | undefined): string {
  if (typeof accuracyM !== 'number' || !Number.isFinite(accuracyM)) {
    return '—';
  }
  return `±${Math.round(accuracyM)} m`;
}

export function formatWorkDuration(startIso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!startIso) return 'Belum check-in';
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hours > 0) {
    return `${hours}j ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}d`;
  }
  return `${secs}d`;
}

export function buildGoogleMapsUrl(params: {
  address?: string;
  streetAlt?: string;
  clusterName?: string;
  area?: string;
  lat?: number | null;
  lng?: number | null;
}): string {
  if (
    typeof params.lat === 'number' &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${params.lat},${params.lng}`;
  }
  const query = [params.address, params.streetAlt, params.clusterName, params.area]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(', ');
  if (!query) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function computeHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceMeters(meters: number | null | undefined): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return '—';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

