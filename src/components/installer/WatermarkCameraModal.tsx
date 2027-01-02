import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, X } from 'lucide-react';
import { GlowButton } from '../ui';
import { WATERMARK_ADDRESS_UNAVAILABLE } from '../../lib/attendanceWatermark';
import { formatDateTimeWIB } from '../../lib/date';
import { formatAccuracy, formatCoords } from '../../lib/geo';
import {
  fetchReverseGeocodeDetails,
  getCachedReverseGeocodeDetails,
  getReverseGeocodeKey,
  isValidCoordPair,
  type ReverseGeocodeDetails,
} from '../../lib/reverseGeocode';
import { useThemePreference } from '../../context/ThemePreferenceContext';
import type { GeoFix } from '../../types/app';

export const WATERMARK_VALUE_UNAVAILABLE = 'tidak tersedia';
export const WATERMARK_REGION_LOADING_LABEL = 'Mencari wilayah…';

export interface WatermarkCameraResult {
  blob: Blob;
  fix: GeoFix | null;
  capturedAtIso: string;
}

export interface WatermarkRegionState extends ReverseGeocodeDetails {
  coordKey: string;
  loading: boolean;
}

interface WatermarkCameraModalProps {
  open: boolean;
  title: string;
  woNumber: string;
  customerId?: string | null;
  installerName: string;
  initialFacingMode?: 'environment' | 'user';
  requireGps?: boolean;
  headerPrefix?: string;
  onCapture: (result: WatermarkCameraResult) => void;
  onClose: () => void;
}

export function resolveWatermarkRegionForFix(
  fix: GeoFix | null | undefined,
  regionState: WatermarkRegionState | null | undefined,
  lookupCache?: (lat: number, lng: number) => ReverseGeocodeDetails | undefined,
): ReverseGeocodeDetails {
  if (!fix || !isValidCoordPair(fix.lat, fix.lng)) {
    return { address: null, kecamatan: null };
  }
  const activeCoordKey = getReverseGeocodeKey(fix.lat, fix.lng);
  if (regionState && regionState.coordKey === activeCoordKey) {
    return {
      address: regionState.address,
      kecamatan: regionState.kecamatan,
    };
  }
  const cached = lookupCache?.(fix.lat, fix.lng);
  if (cached) {
    return {
      address: cached.address,
      kecamatan: cached.kecamatan,
    };
  }
  return { address: null, kecamatan: null };
}

export function resolvePreviewWatermarkRegion(
  fix: GeoFix | null | undefined,
  regionState: WatermarkRegionState | null | undefined,
  lookupCache?: (lat: number, lng: number) => ReverseGeocodeDetails | undefined,
): { kecamatan: string; address: string; searching: boolean } {
  if (!fix || !isValidCoordPair(fix.lat, fix.lng)) {
    return {
      kecamatan: WATERMARK_VALUE_UNAVAILABLE,
      address: WATERMARK_ADDRESS_UNAVAILABLE,
      searching: false,
    };
  }
  const activeCoordKey = getReverseGeocodeKey(fix.lat, fix.lng);
  const matchesState = regionState?.coordKey === activeCoordKey;
  if (matchesState && regionState.loading) {
    return {
      kecamatan: WATERMARK_REGION_LOADING_LABEL,
      address: WATERMARK_REGION_LOADING_LABEL,
      searching: true,
    };
  }
  const cached = matchesState ? undefined : lookupCache?.(fix.lat, fix.lng);
  if (!matchesState && cached === undefined) {
    return {
      kecamatan: WATERMARK_REGION_LOADING_LABEL,
      address: WATERMARK_REGION_LOADING_LABEL,
      searching: true,
    };
  }
  const resolved = resolveWatermarkRegionForFix(fix, regionState, lookupCache);
  return {
    kecamatan: resolved.kecamatan?.trim() || WATERMARK_VALUE_UNAVAILABLE,
    address: resolved.address?.trim() || WATERMARK_ADDRESS_UNAVAILABLE,
    searching: false,
  };
}

export function buildPhotoWatermarkLines(params: {
  headerPrefix?: string;
  woNumber: string;
  customerId?: string | null;
  installerName?: string;
  capturedAtIso: string;
  gpsFix: GeoFix | null;
  kecamatan?: string | null;
  address?: string | null;
}): string[] {
  const prefix = params.headerPrefix || 'WO';
  const installer = params.installerName?.trim() || 'Installer';
  const lines = [`${prefix}: ${params.woNumber} · ${installer}`];

  if (params.customerId !== undefined) {
    const cleanCustomerId = params.customerId?.trim() || '';
    lines.push(`Customer ID: ${cleanCustomerId || WATERMARK_VALUE_UNAVAILABLE}`);
  }

  lines.push(`Waktu: ${formatDateTimeWIB(params.capturedAtIso)}`);

  const coordsText = params.gpsFix
    ? formatCoords(params.gpsFix.lat, params.gpsFix.lng)
    : 'GPS tidak tersedia';
  const accText = params.gpsFix ? formatAccuracy(params.gpsFix.accuracyM) : '—';
  lines.push(`GPS: ${coordsText} · Akurasi: ${accText}`);

  const cleanKecamatan = params.kecamatan?.trim() || WATERMARK_VALUE_UNAVAILABLE;
  const cleanAddress = params.address?.trim() || WATERMARK_ADDRESS_UNAVAILABLE;
  lines.push(`Kecamatan: ${cleanKecamatan}`);
  lines.push(`Daerah: ${cleanAddress}`);

  return lines;
}

export function wrapWatermarkTextLine(
  text: string,
  maxWidth: number,
  measureWidth: (value: string) => number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];
  if (maxWidth <= 0 || measureWidth(trimmed) <= maxWidth) return [trimmed];

  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  const pushBrokenWord = (word: string) => {
    let chunk = '';
    for (const ch of word) {
      const next = chunk + ch;
      if (chunk && measureWidth(next) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    if (measureWidth(word) <= maxWidth) {
      current = word;
    } else {
      pushBrokenWord(word);
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines;
}

function drawWatermarkLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lines: string[],
) {
  const fontSize = Math.max(14, Math.round(width * 0.022));
  const lineHeight = Math.round(fontSize * 1.45);
  const padX = Math.max(14, Math.round(width * 0.025));
  const padY = Math.max(12, Math.round(fontSize * 0.9));
  const maxTextWidth = Math.max(120, width - padX * 2);
  const primaryFont = `700 ${Math.round(fontSize * 1.05)}px system-ui, -apple-system, sans-serif`;
  const metaFont = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;

  const renderedLines: Array<{ text: string; isPrimary: boolean }> = [];
  lines.forEach((rawLine, idx) => {
    const isPrimary = idx === 0;
    ctx.font = isPrimary ? primaryFont : metaFont;
    const wrapped = wrapWatermarkTextLine(rawLine, maxTextWidth, (s) => ctx.measureText(s).width);
    wrapped.forEach((text) => renderedLines.push({ text, isPrimary }));
  });

  const bandHeight = renderedLines.length * lineHeight + padY * 2;
  const bandTop = Math.max(0, height - bandHeight);

  // Fixed colors so watermark stays legible over photos regardless of light/dark theme.
  const inkWhite = '#FFFFFF';
  const secondaryText = '#E8EEF9';

  ctx.fillStyle = 'rgba(11, 20, 70, 0.82)';
  ctx.fillRect(0, bandTop, width, bandHeight);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  renderedLines.forEach((entry, idx) => {
    ctx.font = entry.isPrimary ? primaryFont : metaFont;
    ctx.fillStyle = entry.isPrimary ? inkWhite : secondaryText;
    // Omit fillText's 4th maxWidth arg so wrapped lines are never horizontally squished.
    ctx.fillText(entry.text, padX, bandTop + padY + idx * lineHeight);
  });
}

export function WatermarkCameraModal({
  open,
  title,
  woNumber,
  customerId,
  installerName,
  initialFacingMode = 'environment',
  requireGps = false,
  headerPrefix = 'WO',
  onCapture,
  onClose,
}: WatermarkCameraModalProps) {
  const { isDark } = useThemePreference();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const sessionIdRef = useRef(0);
  const regionCoordKeyRef = useRef<string | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(initialFacingMode);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [regionState, setRegionState] = useState<WatermarkRegionState | null>(null);

  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFix, setPreviewFix] = useState<GeoFix | null>(null);
  const [capturedAtIso, setCapturedAtIso] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date().toISOString());

  useEffect(() => {
    if (!open) return;
    setFacingMode(initialFacingMode);
  }, [initialFacingMode, open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNowTick(new Date().toISOString());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const stopGps = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      setCameraReady(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Kamera tidak tersedia atau browser tidak mendukung getUserMedia.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/permission|denied/i.test(msg)) {
          setCameraError('Izin kamera ditolak. Aktifkan izin kamera pada browser Anda.');
        } else {
          setCameraError('Tidak dapat membuka kamera perangkat. Tutup aplikasi lain yang memakai kamera.');
        }
      }
    },
    [stopCamera],
  );

  const startGpsWatch = useCallback(() => {
    stopGps();
    setGpsError(null);
    setGpsLoading(true);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation tidak didukung pada perangkat ini.');
      setGpsLoading(false);
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          capturedAtIso: new Date(pos.timestamp || Date.now()).toISOString(),
        });
        setGpsError(null);
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Izin lokasi ditolak. Aktifkan GPS untuk watermark koordinat.');
        } else if (err.code === err.TIMEOUT) {
          setGpsError('Mencari sinyal GPS...');
        } else {
          setGpsError('Gagal membaca koordinat GPS.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    );
  }, [stopGps]);

  useEffect(() => {
    sessionIdRef.current += 1;
    if (!open) {
      regionCoordKeyRef.current = null;
      setGpsFix(null);
      setRegionState(null);
    }
    return () => {
      sessionIdRef.current += 1;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !gpsFix || !isValidCoordPair(gpsFix.lat, gpsFix.lng)) {
      regionCoordKeyRef.current = null;
      setRegionState(null);
      return;
    }

    const coordKey = getReverseGeocodeKey(gpsFix.lat, gpsFix.lng);
    if (regionCoordKeyRef.current === coordKey) return;
    regionCoordKeyRef.current = coordKey;

    const cached = getCachedReverseGeocodeDetails(gpsFix.lat, gpsFix.lng);
    if (cached !== undefined) {
      setRegionState({
        coordKey,
        address: cached.address,
        kecamatan: cached.kecamatan,
        loading: false,
      });
      return;
    }

    const activeSessionId = sessionIdRef.current;
    // Clear previous GPS position's address immediately so old data is never stamped on a new fix.
    setRegionState({
      coordKey,
      address: null,
      kecamatan: null,
      loading: true,
    });

    void fetchReverseGeocodeDetails(gpsFix.lat, gpsFix.lng).then((details) => {
      if (activeSessionId !== sessionIdRef.current) return;
      if (regionCoordKeyRef.current !== coordKey) return;
      setRegionState({
        coordKey,
        address: details.address,
        kecamatan: details.kecamatan,
        loading: false,
      });
    });
  }, [gpsFix, open]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      stopGps();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewBlob(null);
      setPreviewUrl(null);
      setPreviewFix(null);
      setCapturedAtIso(null);
      setCameraError(null);
      setGpsError(null);
      return;
    }

    if (!previewBlob) {
      void startCamera(facingMode);
    }
    startGpsWatch();

    return () => {
      stopCamera();
      stopGps();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    if (requireGps && !gpsFix) {
      setGpsError('Tunggu koordinat GPS terbaca sebelum mengambil foto.');
      return;
    }

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 960;
    const maxDim = 1280;
    const scale = srcW > maxDim || srcH > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
    const outW = Math.round(srcW * scale);
    const outH = Math.round(srcH * scale);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.save();
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, outW, outH);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, outW, outH);
    }

    const stampIso = new Date().toISOString();
    const region = resolveWatermarkRegionForFix(
      gpsFix,
      regionState,
      getCachedReverseGeocodeDetails,
    );
    const lines = buildPhotoWatermarkLines({
      headerPrefix,
      woNumber,
      customerId,
      installerName,
      capturedAtIso: stampIso,
      gpsFix,
      kecamatan: region.kecamatan,
      address: region.address,
    });
    drawWatermarkLines(ctx, outW, outH, lines);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        const url = URL.createObjectURL(blob);
        setPreviewBlob(blob);
        setPreviewUrl(url);
        setPreviewFix(gpsFix ? { ...gpsFix, capturedAtIso: stampIso } : null);
        setCapturedAtIso(stampIso);
        stopCamera();
      },
      'image/jpeg',
      0.86,
    );
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewBlob(null);
    setPreviewUrl(null);
    setPreviewFix(null);
    setCapturedAtIso(null);
    void startCamera(facingMode);
  };

  const handleConfirm = () => {
    if (!previewBlob) return;
    onCapture({
      blob: previewBlob,
      fix: previewFix,
      capturedAtIso: capturedAtIso || new Date().toISOString(),
    });
  };

  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const shutterDisabled = !cameraReady || (requireGps && !gpsFix);
  const btnFocusClass = isDark ? 'focus-visible:outline-2 focus-visible:outline-[#DAB9FF]' : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 z-camera ${isDark ? 'cam-dark-shell' : 'cam-light-shell'} flex flex-col`}
    >
      {/* Header follows theme; dark retains plum neumorphic style */}
      <header className={`pt-[env(safe-area-inset-top)] ${isDark ? 'cam-dark-header' : 'cam-light-header'} shrink-0`}>
        <div className="max-w-4xl mx-auto h-16 px-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className={`font-display text-[15px] font-semibold ${isDark ? 'text-white' : 'cam-light-text-ink'} leading-tight truncate`}>
              {title}
            </p>
            <p className={`mt-0.5 text-[12px] ${isDark ? 'text-[#DAB9FF]/80' : 'cam-light-text-secondary'} truncate tabular-nums`}>
              {headerPrefix} {woNumber} · {installerName || 'Installer'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kamera"
            className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-full ${isDark ? 'cam-dark-btn' : 'cam-light-btn'} flex items-center justify-center cursor-pointer shrink-0 ${btnFocusClass}`}
          >
            <X className="w-5 h-5" strokeWidth={1.85} />
          </button>
        </div>
      </header>

      {/* Dominant Rounded Optical Camera Viewport */}
      <main className="flex-1 min-h-0 p-2.5 sm:p-4 flex items-center justify-center overflow-hidden">
        <div className={`relative w-full h-full max-w-4xl rounded-[20px] ${isDark ? 'bg-[#0D0718] cam-dark-viewport' : 'cam-light-viewfinder'} overflow-hidden flex items-center justify-center`}>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Pratinjau foto ber-watermark"
              className={`w-full h-full object-contain ${isDark ? 'bg-[#0D0718]' : 'cam-light-viewfinder'}`}
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />

              {cameraError && (
                <div className={`absolute inset-0 ${isDark ? 'bg-[#160D29]/95' : 'cam-light-canvas-95'} flex flex-col items-center justify-center p-5 text-center`}>
                  <div className={`${isDark ? 'cam-dark-surface' : 'cam-light-surface'} rounded-[20px] p-6 max-w-sm w-full flex flex-col items-center gap-3`}>
                    <div className={`w-12 h-12 rounded-full ${isDark ? 'cam-dark-inset text-[#DAB9FF]' : 'cam-light-inset text-primary'} flex items-center justify-center`}>
                      <Camera className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <p className={`font-display text-[14px] font-semibold ${isDark ? 'text-white' : 'cam-light-text-ink'} leading-snug`}>
                      {cameraError}
                    </p>
                    <p className={`text-[12px] ${isDark ? 'text-[#DAB9FF]/70' : 'cam-light-text-secondary'} leading-relaxed`}>
                      Kamera langsung wajib digunakan (tanpa unggah dari galeri).
                    </p>
                    <GlowButton
                      type="button"
                      isLightSurface={!isDark}
                      outerGlowColor={isDark ? '#7135B5' : 'transparent'}
                      touchGlowGradient={isDark ? undefined : 'none'}
                      onClick={() => void startCamera(facingMode)}
                      className={`mt-1 min-h-[44px] px-5 rounded-full ${isDark ? 'cam-dark-shutter' : 'cam-light-primary-btn'} text-[13px] font-display font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer`}
                    >
                      <RefreshCw className="w-4 h-4" strokeWidth={1.85} />
                      <span>Coba Buka Kamera Lagi</span>
                    </GlowButton>
                  </div>
                </div>
              )}

              {/* Floating Dark Translucent Watermark Overlay */}
              {!cameraError && (() => {
                const previewLabels = resolvePreviewWatermarkRegion(
                  gpsFix,
                  regionState,
                  getCachedReverseGeocodeDetails,
                );
                const previewCustomerId =
                  customerId !== undefined
                    ? customerId?.trim() || WATERMARK_VALUE_UNAVAILABLE
                    : null;
                const regionTextClass = previewLabels.searching
                  ? 'text-[#E8EEF9] italic text-[11.5px] break-words'
                  : 'text-[#E8EEF9] text-[11.5px] break-words';

                return (
                  <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 sm:inset-x-4 sm:bottom-4 cam-dark-watermark rounded-[14px] px-3.5 py-2.5 text-[12px] leading-5 font-mono tabular-nums">
                    <p className="font-display text-[12.5px] font-semibold text-white break-words">
                      {headerPrefix}: {woNumber} · {installerName || 'Installer'}
                    </p>
                    {previewCustomerId !== null && (
                      <p className="text-[#E8EEF9] text-[11.5px] break-words">
                        Customer ID: {previewCustomerId}
                      </p>
                    )}
                    <p className="text-[#E8EEF9] text-[11.5px]">{formatDateTimeWIB(nowTick)}</p>
                    <p
                      className={`text-[11.5px] break-words ${
                        gpsFix ? 'text-[#E8EEF9]' : 'text-[#FCD34D]'
                      }`}
                    >
                      {gpsFix
                        ? `GPS: ${formatCoords(gpsFix.lat, gpsFix.lng)} · ${formatAccuracy(gpsFix.accuracyM)}`
                        : gpsError || (gpsLoading ? 'Mengunci koordinat GPS...' : 'GPS belum tersedia')}
                    </p>
                    <p className={regionTextClass}>
                      Kecamatan: {previewLabels.kecamatan}
                    </p>
                    <p className={regionTextClass}>
                      Daerah: {previewLabels.address}
                    </p>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </main>

      {/* Control Tray follows theme; dark retains plum neumorphic style */}
      <footer className={`px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] ${isDark ? 'cam-dark-tray' : 'cam-light-tray'} shrink-0`}>
        {previewBlob ? (
          <div className="max-w-lg mx-auto grid grid-cols-2 gap-3">
            <GlowButton
              type="button"
              isLightSurface={!isDark}
              outerGlowColor={isDark ? '#9D5CFF' : 'transparent'}
              touchGlowGradient={isDark ? undefined : 'none'}
              onClick={handleRetake}
              className={`min-h-[50px] px-4 rounded-full ${isDark ? 'cam-dark-btn text-[#F5EEFF]' : 'cam-light-btn'} text-[14px] font-display font-semibold inline-flex items-center justify-center gap-2 cursor-pointer`}
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.85} />
              <span>Foto Ulang</span>
            </GlowButton>
            <GlowButton
              type="button"
              isLightSurface={!isDark}
              outerGlowColor={isDark ? '#7135B5' : 'transparent'}
              touchGlowGradient={isDark ? undefined : 'none'}
              onClick={handleConfirm}
              className={`min-h-[50px] px-4 rounded-full ${isDark ? 'cam-dark-shutter' : 'cam-light-primary-btn'} text-[14px] font-display font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer`}
            >
              <Check className="w-4 h-4" strokeWidth={2.2} />
              <span>Gunakan Foto</span>
            </GlowButton>
          </div>
        ) : (
          <div className="max-w-lg mx-auto space-y-3">
            {requireGps && !gpsFix && (
              <div className={`${isDark ? 'cam-dark-inset border-[#F5D8A8]/30' : 'bg-status-pending-bg border border-status-pending-border'} rounded-[14px] px-3.5 py-2 flex items-center justify-between gap-3 text-[12px]`}>
                <p className={`${isDark ? 'text-[#FCD34D]' : 'text-status-pending'} leading-snug min-w-0`}>
                  {gpsError || (gpsLoading ? 'Menunggu koordinat GPS sebelum foto dapat diambil.' : 'Koordinat GPS wajib didapat sebelum mengambil foto.')}
                </p>
                <button
                  type="button"
                  onClick={startGpsWatch}
                  className={`min-h-[44px] px-3.5 rounded-full ${isDark ? 'cam-dark-btn text-white' : 'cam-light-btn'} text-[12px] font-semibold whitespace-nowrap cursor-pointer shrink-0 ${btnFocusClass}`}
                >
                  Coba Lagi
                </button>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={toggleFacingMode}
                aria-label="Ganti kamera"
                className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full ${isDark ? 'cam-dark-btn' : 'cam-light-btn'} flex items-center justify-center cursor-pointer shrink-0 ${btnFocusClass}`}
              >
                <RefreshCw className="w-5 h-5" strokeWidth={1.85} />
              </button>

              <GlowButton
                type="button"
                isLightSurface={!isDark}
                outerGlowColor={isDark ? '#7135B5' : 'transparent'}
                touchGlowGradient={isDark ? undefined : 'none'}
                onClick={handleShutter}
                disabled={!cameraReady || (requireGps && !gpsFix)}
                className={`flex-1 max-w-[270px] min-h-[56px] px-5 rounded-full ${
                  isDark
                    ? 'cam-dark-shutter text-white'
                    : shutterDisabled
                      ? 'cam-light-inset cam-light-text-secondary'
                      : 'cam-light-primary-btn text-white'
                } text-[14px] font-display font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed`}
              >
                <span className={`w-8 h-8 rounded-full border ${!isDark && shutterDisabled ? 'border-[var(--color-input-border)] bg-white/70' : 'border-white/40 bg-white/15'} flex items-center justify-center shrink-0`}>
                  <Camera className="w-4 h-4" strokeWidth={2} />
                </span>
                <span className="whitespace-nowrap">
                  {requireGps && !gpsFix ? 'Menunggu GPS...' : 'Ambil Foto'}
                </span>
              </GlowButton>

              <div className={`min-w-[54px] h-11 px-2 rounded-[14px] ${isDark ? 'cam-dark-inset' : 'cam-light-inset'} flex flex-col items-center justify-center shrink-0`}>
                <span className={`text-[9.5px] font-display ${isDark ? 'text-[#DAB9FF]/60' : 'cam-light-text-secondary'} leading-none`}>
                  GPS
                </span>
                <span className={`mt-0.5 text-[11px] font-mono tabular-nums ${isDark ? 'text-[#F5EEFF]/90' : 'cam-light-text-ink'} leading-none`}>
                  {gpsFix ? formatAccuracy(gpsFix.accuracyM) : '...'}
                </span>
              </div>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
