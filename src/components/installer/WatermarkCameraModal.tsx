import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, X } from 'lucide-react';
import { GlowButton } from '../ui';
import { formatDateTimeWIB } from '../../lib/date';
import { formatAccuracy, formatCoords } from '../../lib/geo';
import type { GeoFix } from '../../types/app';

export interface WatermarkCameraResult {
  blob: Blob;
  fix: GeoFix | null;
  capturedAtIso: string;
}

interface WatermarkCameraModalProps {
  open: boolean;
  title: string;
  woNumber: string;
  installerName: string;
  initialFacingMode?: 'environment' | 'user';
  requireGps?: boolean;
  headerPrefix?: string;
  onCapture: (result: WatermarkCameraResult) => void;
  onClose: () => void;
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
  const bandHeight = lines.length * lineHeight + padY * 2;
  const bandTop = height - bandHeight;

  const styles = getComputedStyle(document.documentElement);
  const inkWhite = styles.getPropertyValue('--color-card').trim() || 'white';
  const secondaryText = styles.getPropertyValue('--color-secondary').trim() || 'whitesmoke';

  ctx.fillStyle = 'rgba(22, 13, 41, 0.8)';
  ctx.fillRect(0, bandTop, width, bandHeight);

  ctx.fillStyle = inkWhite;
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  lines.forEach((line, idx) => {
    const isPrimary = idx === 0;
    ctx.font = isPrimary
      ? `700 ${Math.round(fontSize * 1.05)}px system-ui, -apple-system, sans-serif`
      : `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = isPrimary ? inkWhite : secondaryText;
    ctx.fillText(line, padX, bandTop + padY + idx * lineHeight, width - padX * 2);
  });
}

export function WatermarkCameraModal({
  open,
  title,
  woNumber,
  installerName,
  initialFacingMode = 'environment',
  requireGps = false,
  headerPrefix = 'WO',
  onCapture,
  onClose,
}: WatermarkCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(initialFacingMode);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);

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
    const coordsText = gpsFix ? formatCoords(gpsFix.lat, gpsFix.lng) : 'GPS tidak tersedia';
    const accText = gpsFix ? formatAccuracy(gpsFix.accuracyM) : '—';

    const lines = [
      `${headerPrefix}: ${woNumber} · ${installerName || 'Installer'}`,
      `Waktu: ${formatDateTimeWIB(stampIso)}`,
      `GPS: ${coordsText} · Akurasi: ${accText}`,
    ];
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-camera bg-deep text-white flex flex-col"
    >
      {/* Top Bar */}
      <div className="pt-[env(safe-area-inset-top)] bg-ink border-b border-white/10 shrink-0">
        <div className="h-14 px-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-[14px] font-semibold truncate">{title}</p>
            <p className="text-[12px] text-white/70 truncate tabular-nums">
              {headerPrefix} {woNumber} · {installerName || 'Installer'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kamera"
            className="min-w-[44px] min-h-[44px] rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Camera / Preview Viewport */}
      <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Pratinjau foto ber-watermark"
            className="w-full h-full object-contain"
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
              <div className="absolute inset-0 bg-ink flex flex-col items-center justify-center p-6 text-center gap-3">
                <p className="text-[14px] font-medium text-white">{cameraError}</p>
                <p className="text-[12px] text-white/70">
                  Kamera langsung wajib digunakan (tanpa unggah dari galeri).
                </p>
                <GlowButton
                  type="button"
                  outerGlowColor="#7135B5"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover shadow-[var(--shadow-tactile-primary)] text-[13px] font-semibold text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  Coba Buka Kamera Lagi
                </GlowButton>
              </div>
            )}

            {/* Live watermark overlay */}
            {!cameraError && (
              <div className="absolute left-0 right-0 bottom-0 bg-ink/80 px-4 py-2.5 text-[12px] leading-5 font-mono tabular-nums backdrop-blur-[2px]">
                <p className="font-semibold text-white truncate">
                  {headerPrefix}: {woNumber} · {installerName || 'Installer'}
                </p>
                <p className="text-white/90">{formatDateTimeWIB(nowTick)}</p>
                <p className={gpsFix ? 'text-white/90' : 'text-status-pending-border'}>
                  {gpsFix
                    ? `GPS: ${formatCoords(gpsFix.lat, gpsFix.lng)} · ${formatAccuracy(gpsFix.accuracyM)}`
                    : gpsError || (gpsLoading ? 'Mengunci koordinat GPS...' : 'GPS belum tersedia')}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-ink border-t border-white/10 shrink-0">
        {previewBlob ? (
          <div className="max-w-lg mx-auto grid grid-cols-2 gap-3">
            <GlowButton
              type="button"
              outerGlowColor="#9D5CFF"
              onClick={handleRetake}
              className="min-h-[48px] px-4 rounded-[12px] border border-white/25 bg-white/10 hover:bg-white/20 text-[14px] font-semibold text-white inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
              <span>Foto Ulang</span>
            </GlowButton>
            <GlowButton
              type="button"
              outerGlowColor="#7135B5"
              onClick={handleConfirm}
              className="min-h-[48px] px-4 rounded-[12px] bg-primary hover:bg-primary-hover shadow-[var(--shadow-tactile-primary)] text-[14px] font-semibold text-white inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4" strokeWidth={2} />
              <span>Gunakan Foto</span>
            </GlowButton>
          </div>
        ) : (
          <div className="max-w-lg mx-auto space-y-2.5">
            {requireGps && !gpsFix && (
              <div className="rounded-[10px] border border-status-pending-border/40 bg-white/10 px-3 py-2 flex items-center justify-between gap-3 text-[12px]">
                <p className="text-status-pending-border leading-snug min-w-0">
                  {gpsError || (gpsLoading ? 'Menunggu koordinat GPS sebelum foto dapat diambil.' : 'Koordinat GPS wajib didapat sebelum mengambil foto.')}
                </p>
                <button
                  type="button"
                  onClick={startGpsWatch}
                  className="min-h-[38px] px-3 rounded-[10px] border border-white/20 bg-white/15 hover:bg-white/25 text-white font-semibold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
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
                className="min-w-[48px] min-h-[48px] rounded-[12px] border border-white/25 bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
              >
                <RefreshCw className="w-5 h-5" strokeWidth={1.75} />
              </button>

              <GlowButton
                type="button"
                outerGlowColor="#7135B5"
                onClick={handleShutter}
                disabled={!cameraReady || (requireGps && !gpsFix)}
                className="flex-1 min-h-[48px] px-4 rounded-[12px] bg-primary hover:bg-primary-hover shadow-[var(--shadow-tactile-primary)] disabled:bg-white/20 disabled:shadow-none disabled:text-white/50 text-[14px] font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Camera className="w-5 h-5" strokeWidth={1.75} />
                <span>{requireGps && !gpsFix ? 'Menunggu GPS...' : 'Ambil Foto'}</span>
              </GlowButton>

              <div className="w-[48px] text-right text-[12px] text-white/75 font-mono tabular-nums shrink-0">
                {gpsFix ? formatAccuracy(gpsFix.accuracyM) : '...'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
