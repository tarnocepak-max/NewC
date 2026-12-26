import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { GlowButton } from '../ui';
import {
  captureVideoFrameCanvas,
  computeFrameLuminance,
  isValidAttendanceGeoFix,
  stampWatermarkToJpegBlob,
} from '../../lib/attendanceWatermark';
import { formatDateTimeWIB } from '../../lib/date';
import { formatAccuracy } from '../../lib/geo';
import {
  ADDRESS_UNAVAILABLE_LABEL,
  OSM_ATTRIBUTION_TEXT,
  fetchReverseGeocodeAddress,
  getCachedReverseGeocode,
  getReverseGeocodeKey,
  resolveAddressWithTimeout,
} from '../../lib/reverseGeocode';
import type { GeoFix } from '../../types/app';
import type { FaceDetector } from '@mediapipe/tasks-vision';

const MIN_LUMINANCE = 48;
const MIN_FACE_RATIO = 0.2;
const MAX_FACE_RATIO = 0.88;
const MAX_CENTER_OFFSET_X = 0.22;
const MAX_CENTER_OFFSET_Y = 0.26;
const STABILITY_DURATION_MS = 1000;
const DETECT_INTERVAL_MS = 120;
const WASM_BASE_PATH = '/mediapipe/wasm';
const MODEL_ASSET_PATH = '/mediapipe/models/blaze_face_short_range.tflite';

type CameraPhase = 'live' | 'waiting_gps' | 'submitting' | 'submit_error';

export interface AttendanceSelfieCameraProps {
  open: boolean;
  mode: 'in' | 'out';
  staffName: string;
  onSubmit: (
    selfieBlob: Blob,
    fix: GeoFix,
    address?: string | null,
  ) => Promise<{ ok: boolean; error: string | null; alreadySaved?: boolean }>;
  onClose: () => void;
}

function classifyCameraError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    /permission|denied/i.test(msg)
  ) {
    return 'Izin kamera ditolak. Aktifkan izin kamera pada browser Anda lalu coba lagi.';
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError' ||
    /not found|no device|requested device/i.test(msg)
  ) {
    return 'Kamera tidak tersedia pada perangkat ini.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.';
  }
  return 'Tidak dapat membuka kamera perangkat. Pastikan izin kamera aktif.';
}

export function AttendanceSelfieCamera({
  open,
  mode,
  staffName,
  onSubmit,
  onClose,
}: AttendanceSelfieCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const detectorRef = useRef<FaceDetector | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDetectAtRef = useRef(0);
  const lastVideoTsRef = useRef(0);
  const stableSinceRef = useRef<number | null>(null);
  const sessionIdRef = useRef(0);

  const capturedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const capturedAtIsoRef = useRef<string | null>(null);
  const stampedBlobRef = useRef<Blob | null>(null);
  const stampedFixRef = useRef<GeoFix | null>(null);
  const stampedAddressRef = useRef<string | null>(null);
  const lastGeocodeKeyRef = useRef<string | null>(null);
  const submitInFlightRef = useRef(false);
  const phaseRef = useRef<CameraPhase>('live');
  const gpsFixRef = useRef<GeoFix | null>(null);
  const onSubmitRef = useRef(onSubmit);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  const [phase, setPhase] = useState<CameraPhase>('live');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorStatus, setDetectorStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [detectorError, setDetectorError] = useState<string | null>(null);

  const [guidance, setGuidance] = useState('Menyiapkan kamera dan deteksi wajah...');
  const [ovalState, setOvalState] = useState<'idle' | 'warn' | 'ready'>('idle');
  const [stabilityPct, setStabilityPct] = useState(0);
  const [luminance, setLuminance] = useState<number | null>(null);

  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [addressState, setAddressState] = useState<{
    key: string | null;
    address: string | null;
    loading: boolean;
  }>({ key: null, address: null, loading: false });
  const [resolvingAddress, setResolvingAddress] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date().toISOString());

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    gpsFixRef.current = gpsFix;
  }, [gpsFix]);

  const setPreviewObjectUrl = useCallback((nextUrl: string | null) => {
    setPreviewUrl((prev) => {
      if (prev && prev !== nextUrl) {
        URL.revokeObjectURL(prev);
      }
      return nextUrl;
    });
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stableSinceRef.current = null;
  }, []);

  const stopCamera = useCallback(() => {
    stopLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, [stopLoop]);

  const closeDetector = useCallback(() => {
    if (detectorRef.current) {
      try {
        detectorRef.current.close();
      } catch {
        // Abaikan error saat pelepasan WASM
      }
      detectorRef.current = null;
    }
  }, []);

  const stopGps = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const resetCapturedMedia = useCallback(() => {
    capturedCanvasRef.current = null;
    capturedAtIsoRef.current = null;
    stampedBlobRef.current = null;
    stampedFixRef.current = null;
    stampedAddressRef.current = null;
    submitInFlightRef.current = false;
    setResolvingAddress(false);
    setPreviewObjectUrl(null);
    setSubmitError(null);
  }, [setPreviewObjectUrl]);

  const lookupAddressForFix = useCallback((candidate: GeoFix, activeSessionId: number) => {
    const key = getReverseGeocodeKey(candidate.lat, candidate.lng);
    if (lastGeocodeKeyRef.current === key) return;
    lastGeocodeKeyRef.current = key;

    const cached = getCachedReverseGeocode(candidate.lat, candidate.lng);
    if (cached !== undefined) {
      setAddressState({ key, address: cached, loading: false });
      return;
    }

    setAddressState({ key, address: null, loading: true });
    void fetchReverseGeocodeAddress(candidate.lat, candidate.lng).then((resolved) => {
      if (activeSessionId !== sessionIdRef.current) return;
      if (lastGeocodeKeyRef.current !== key) return;
      setAddressState({ key, address: resolved, loading: false });
    });
  }, []);

  const startGpsWatch = useCallback(() => {
    stopGps();
    const activeSessionId = sessionIdRef.current;
    setGpsError(null);
    setGpsLoading(true);
    setGpsFix(null);
    gpsFixRef.current = null;
    lastGeocodeKeyRef.current = null;
    setAddressState({ key: null, address: null, loading: false });

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('GPS / Geolocation tidak didukung pada perangkat ini.');
      setGpsLoading(false);
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const candidate: GeoFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          capturedAtIso: new Date(pos.timestamp || Date.now()).toISOString(),
        };

        if (!isValidAttendanceGeoFix(candidate)) {
          setGpsFix(null);
          gpsFixRef.current = null;
          lastGeocodeKeyRef.current = null;
          setAddressState({ key: null, address: null, loading: false });
          setGpsError('Koordinat GPS tidak valid (0,0). Pindah ke area terbuka lalu tekan Ulangi GPS.');
          setGpsLoading(false);
          return;
        }

        setGpsFix(candidate);
        gpsFixRef.current = candidate;
        setGpsError(null);
        setGpsLoading(false);
        lookupAddressForFix(candidate, activeSessionId);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Izin lokasi ditolak. Aktifkan GPS dan izinkan akses lokasi.');
        } else if (err.code === err.TIMEOUT) {
          setGpsError('Sinyal GPS belum terbaca. Tekan Ulangi GPS di area lebih terbuka.');
        } else {
          setGpsError('Gagal membaca koordinat GPS. Pastikan GPS perangkat aktif.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    );
  }, [lookupAddressForFix, stopGps]);

  const performAutoSubmit = useCallback(
    async (blob: Blob, fix: GeoFix, address: string | null, activeSessionId: number) => {
      if (submitInFlightRef.current) return;
      if (!isValidAttendanceGeoFix(fix)) {
        setPhase('waiting_gps');
        phaseRef.current = 'waiting_gps';
        setGpsError('Koordinat GPS tidak valid (0,0). Tekan Ulangi GPS.');
        return;
      }

      submitInFlightRef.current = true;
      setPhase('submitting');
      phaseRef.current = 'submitting';
      setSubmitError(null);

      try {
        const res = await onSubmitRef.current(blob, fix, address);
        if (activeSessionId !== sessionIdRef.current) return;
        if (!res.ok) {
          setSubmitError(res.error || 'Gagal menyimpan absensi. Silakan kirim ulang.');
          setPhase('submit_error');
          phaseRef.current = 'submit_error';
        }
      } catch (err) {
        if (activeSessionId !== sessionIdRef.current) return;
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Gagal mengirim absensi. Periksa koneksi jaringan Anda.',
        );
        setPhase('submit_error');
        phaseRef.current = 'submit_error';
      } finally {
        submitInFlightRef.current = false;
      }
    },
    [],
  );

  const finalizePhotoWithFix = useCallback(
    async (fix: GeoFix, activeSessionId: number) => {
      const sourceCanvas = capturedCanvasRef.current;
      if (!sourceCanvas || submitInFlightRef.current) return;
      if (!isValidAttendanceGeoFix(fix)) return;

      const stampIso = capturedAtIsoRef.current || new Date().toISOString();
      const key = getReverseGeocodeKey(fix.lat, fix.lng);
      setResolvingAddress(true);
      let resolvedAddress: string | null = null;
      try {
        resolvedAddress = await resolveAddressWithTimeout(fix.lat, fix.lng, 3000);
      } finally {
        if (activeSessionId === sessionIdRef.current) {
          setResolvingAddress(false);
        }
      }

      if (activeSessionId !== sessionIdRef.current) return;
      setAddressState({ key, address: resolvedAddress, loading: false });

      const blob = await stampWatermarkToJpegBlob({
        sourceCanvas,
        mode,
        staffName,
        fix,
        address: resolvedAddress,
        capturedAtIso: stampIso,
      });

      if (activeSessionId !== sessionIdRef.current) return;
      if (!blob) {
        setSubmitError('Gagal memproses foto selfie. Silakan ambil ulang foto.');
        setPhase('submit_error');
        phaseRef.current = 'submit_error';
        return;
      }

      stampedBlobRef.current = blob;
      stampedFixRef.current = { ...fix, capturedAtIso: stampIso };
      stampedAddressRef.current = resolvedAddress;
      setPreviewObjectUrl(URL.createObjectURL(blob));
      await performAutoSubmit(
        blob,
        { ...fix, capturedAtIso: stampIso },
        resolvedAddress,
        activeSessionId,
      );
    },
    [mode, performAutoSubmit, setPreviewObjectUrl, staffName],
  );

  const ensureDetector = useCallback(async (activeSessionId: number): Promise<FaceDetector | null> => {
    if (detectorRef.current) {
      setDetectorStatus('ready');
      setDetectorError(null);
      return detectorRef.current;
    }

    setDetectorStatus('loading');
    setDetectorError(null);
    setGuidance('Memuat pendeteksi wajah lokal...');

    try {
      const { FilesetResolver, FaceDetector: BlazeFaceDetector } = await import(
        '@mediapipe/tasks-vision'
      );
      if (activeSessionId !== sessionIdRef.current) return null;

      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);
      if (activeSessionId !== sessionIdRef.current) return null;

      let detector: FaceDetector;
      try {
        detector = await BlazeFaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.55,
        });
      } catch {
        // Fallback ke CPU bila WebGL/GPU tidak tersedia pada perangkat
        detector = await BlazeFaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.55,
        });
      }

      if (activeSessionId !== sessionIdRef.current) {
        try {
          detector.close();
        } catch {
          // Abaikan
        }
        return null;
      }

      detectorRef.current = detector;
      setDetectorStatus('ready');
      setDetectorError(null);
      return detector;
    } catch (err) {
      if (activeSessionId !== sessionIdRef.current) return null;
      const msg =
        err instanceof Error && err.message
          ? `Pendeteksi wajah gagal dimuat: ${err.message}`
          : 'Pendeteksi wajah lokal gagal dimuat. Pastikan koneksi atau coba muat ulang.';
      setDetectorStatus('error');
      setDetectorError(msg);
      return null;
    }
  }, []);

  const handleAutoSnap = useCallback(
    (activeSessionId: number) => {
      const video = videoRef.current;
      if (!video || phaseRef.current !== 'live') return;

      const rawCanvas = captureVideoFrameCanvas(video, true, 1280);
      if (!rawCanvas) {
        stableSinceRef.current = null;
        setStabilityPct(0);
        setGuidance('Gagal menangkap gambar dari kamera. Coba lagi.');
        return;
      }

      capturedCanvasRef.current = rawCanvas;
      capturedAtIsoRef.current = new Date().toISOString();
      stampedBlobRef.current = null;
      stampedFixRef.current = null;
      setPreviewObjectUrl(rawCanvas.toDataURL('image/jpeg', 0.85));
      stopCamera();

      const currentFix = gpsFixRef.current;
      if (isValidAttendanceGeoFix(currentFix)) {
        void finalizePhotoWithFix(currentFix, activeSessionId);
      } else {
        setPhase('waiting_gps');
        phaseRef.current = 'waiting_gps';
        setGuidance('Foto siap. Menunggu koordinat GPS valid untuk mengirim otomatis...');
      }
    },
    [finalizePhotoWithFix, setPreviewObjectUrl, stopCamera],
  );

  const startLiveSession = useCallback(
    async (activeSessionId: number) => {
      stopCamera();
      resetCapturedMedia();
      setPhase('live');
      phaseRef.current = 'live';
      setCameraError(null);
      setStabilityPct(0);
      setOvalState('idle');
      setLuminance(null);
      setGuidance('Menyiapkan kamera depan...');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Kamera tidak tersedia atau browser tidak mendukung akses kamera.');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'user' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
      } catch (err) {
        if (activeSessionId !== sessionIdRef.current) return;
        setCameraError(classifyCameraError(err));
        return;
      }

      if (activeSessionId !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        return;
      }

      try {
        video.srcObject = stream;
        await video.play();
      } catch (err) {
        if (activeSessionId !== sessionIdRef.current) return;
        setCameraError(classifyCameraError(err));
        return;
      }

      if (activeSessionId !== sessionIdRef.current) {
        stopCamera();
        return;
      }

      setCameraReady(true);

      const detector = await ensureDetector(activeSessionId);
      if (!detector || activeSessionId !== sessionIdRef.current) return;

      if (!sampleCanvasRef.current) {
        const sc = document.createElement('canvas');
        sc.width = 64;
        sc.height = 48;
        sampleCanvasRef.current = sc;
      }

      setGuidance('Arahkan wajah ke dalam bingkai oval');
      lastDetectAtRef.current = 0;

      const tick = (nowMs: number) => {
        if (activeSessionId !== sessionIdRef.current || phaseRef.current !== 'live') {
          return;
        }
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) {
          rafRef.current = window.requestAnimationFrame(tick);
          return;
        }

        if (nowMs - lastDetectAtRef.current >= DETECT_INTERVAL_MS) {
          lastDetectAtRef.current = nowMs;

          const sampleCanvas = sampleCanvasRef.current;
          const lum = sampleCanvas ? computeFrameLuminance(vid, sampleCanvas) : 0;
          setLuminance(Math.round(lum));

          const videoTs = Math.max(nowMs, lastVideoTsRef.current + 1);
          lastVideoTsRef.current = videoTs;

          let detectionsCount = 0;
          let sizeRatio = 0;
          let centered = false;

          try {
            const result = detector.detectForVideo(vid, videoTs);
            const detections = result.detections ?? [];
            detectionsCount = detections.length;
            if (detectionsCount === 1 && detections[0].boundingBox) {
              const box = detections[0].boundingBox;
              const widthRatio = box.width / vid.videoWidth;
              const heightRatio = box.height / vid.videoHeight;
              sizeRatio = Math.max(widthRatio, heightRatio);
              const cx = (box.originX + box.width / 2) / vid.videoWidth;
              const cy = (box.originY + box.height / 2) / vid.videoHeight;
              centered =
                Math.abs(cx - 0.5) <= MAX_CENTER_OFFSET_X &&
                Math.abs(cy - 0.5) <= MAX_CENTER_OFFSET_Y;
            }
          } catch {
            stableSinceRef.current = null;
            setStabilityPct(0);
            setOvalState('warn');
            setGuidance('Mencoba mendeteksi wajah kembali...');
            rafRef.current = window.requestAnimationFrame(tick);
            return;
          }

          let invalidMessage: string | null = null;
          if (detectionsCount === 0) {
            invalidMessage = 'Arahkan wajah ke dalam bingkai oval';
          } else if (detectionsCount > 1) {
            invalidMessage = 'Pastikan hanya 1 wajah terlihat di kamera';
          } else if (lum < MIN_LUMINANCE) {
            invalidMessage = 'Cahaya kurang terang. Pindah ke tempat lebih terang';
          } else if (sizeRatio < MIN_FACE_RATIO) {
            invalidMessage = 'Dekatkan wajah ke kamera';
          } else if (sizeRatio > MAX_FACE_RATIO) {
            invalidMessage = 'Jauhkan sedikit wajah dari kamera';
          } else if (!centered) {
            invalidMessage = 'Posisikan wajah tepat di tengah bingkai';
          }

          if (invalidMessage) {
            stableSinceRef.current = null;
            setStabilityPct(0);
            setOvalState(detectionsCount === 0 ? 'idle' : 'warn');
            setGuidance(invalidMessage);
          } else {
            if (stableSinceRef.current === null) {
              stableSinceRef.current = nowMs;
            }
            const elapsed = nowMs - stableSinceRef.current;
            const pct = Math.min(100, Math.round((elapsed / STABILITY_DURATION_MS) * 100));
            setStabilityPct(pct);
            setOvalState('ready');
            setGuidance('Tahan posisi sebentar...');
            if (elapsed >= STABILITY_DURATION_MS) {
              handleAutoSnap(activeSessionId);
              return;
            }
          }
        }

        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [ensureDetector, handleAutoSnap, resetCapturedMedia, stopCamera],
  );

  // Trigger auto-submit begitu GPS valid tersedia saat menunggu GPS
  useEffect(() => {
    if (!open || phase !== 'waiting_gps') return;
    if (!isValidAttendanceGeoFix(gpsFix)) return;
    if (!capturedCanvasRef.current) return;
    void finalizePhotoWithFix(gpsFix, sessionIdRef.current);
  }, [finalizePhotoWithFix, gpsFix, open, phase]);

  // Timer jam live pada overlay
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNowTick(new Date().toISOString());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  // Lifecycle buka / tutup modal
  useEffect(() => {
    if (!open) {
      sessionIdRef.current += 1;
      stopCamera();
      stopGps();
      closeDetector();
      resetCapturedMedia();
      setPhase('live');
      phaseRef.current = 'live';
      setCameraError(null);
      setDetectorStatus('idle');
      setDetectorError(null);
      setGpsFix(null);
      gpsFixRef.current = null;
      lastGeocodeKeyRef.current = null;
      setAddressState({ key: null, address: null, loading: false });
      setResolvingAddress(false);
      setGpsError(null);
      setGpsLoading(true);
      setStabilityPct(0);
      setOvalState('idle');
      setLuminance(null);
      return;
    }

    const activeSessionId = ++sessionIdRef.current;
    startGpsWatch();
    void startLiveSession(activeSessionId);

    return () => {
      sessionIdRef.current += 1;
      stopCamera();
      stopGps();
      closeDetector();
      setPreviewObjectUrl(null);
    };
  }, [
    closeDetector,
    open,
    resetCapturedMedia,
    setPreviewObjectUrl,
    startGpsWatch,
    startLiveSession,
    stopCamera,
    stopGps,
  ]);

  if (!open) return null;

  const isOut = mode === 'out';
  const title = isOut ? 'Selfie Absen Pulang' : 'Selfie Absen Masuk';
  const modeLabel = isOut ? 'PULANG' : 'MASUK';
  const gpsReady = isValidAttendanceGeoFix(gpsFix);

  const handleRetake = () => {
    if (phase === 'submitting') return;
    const activeSessionId = ++sessionIdRef.current;
    void startLiveSession(activeSessionId);
  };

  const handleRetrySubmit = () => {
    if (submitInFlightRef.current) return;
    const activeSessionId = sessionIdRef.current;
    if (stampedBlobRef.current && stampedFixRef.current) {
      void performAutoSubmit(
        stampedBlobRef.current,
        stampedFixRef.current,
        stampedAddressRef.current,
        activeSessionId,
      );
      return;
    }
    const currentFix = gpsFixRef.current;
    if (capturedCanvasRef.current && isValidAttendanceGeoFix(currentFix)) {
      void finalizePhotoWithFix(currentFix, activeSessionId);
      return;
    }
    handleRetake();
  };

  const handleRetryDetector = () => {
    closeDetector();
    const activeSessionId = ++sessionIdRef.current;
    void startLiveSession(activeSessionId);
  };

  const ovalBorderClass =
    ovalState === 'ready'
      ? 'border-status-done shadow-[0_0_0_9999px_#FFFFFF]'
      : ovalState === 'warn'
        ? 'border-status-pending shadow-[0_0_0_9999px_#FFFFFF]'
        : 'border-primary shadow-[0_0_0_9999px_#FFFFFF]';

  const gpsAddressText = addressState.loading
    ? 'Memuat alamat...'
    : addressState.address || ADDRESS_UNAVAILABLE_LABEL;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-camera bg-[#FFFFFF] text-[#21152f] flex flex-col"
    >
      {/* Top Bar (selalu putih solid) */}
      <div className="h-14 px-4 bg-[#FFFFFF] border-b border-[#e7ddf2] flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <p className="font-display text-[14px] font-semibold text-[#21152f] truncate">{title}</p>
          <p className="text-[12px] text-[#655b72] truncate tabular-nums">
            ABSEN {modeLabel} · {staffName || 'Staf'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={phase === 'submitting' || resolvingAddress}
          aria-label="Tutup kamera"
          className="min-w-[44px] min-h-[44px] rounded-[10px] border border-[#e7ddf2] bg-[#f8f6fc] hover:bg-[#f0e7ff] disabled:opacity-40 text-[#21152f] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Viewport kamera & bingkai oval putih solid sebagai penerang */}
      <div className="relative flex-1 min-h-0 bg-[#FFFFFF] flex items-center justify-center overflow-hidden">
        {previewUrl && phase !== 'live' ? (
          <img
            src={previewUrl}
            alt="Pratinjau foto selfie absensi"
            className="w-full h-full object-contain bg-[#FFFFFF]"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover -scale-x-100"
            />

            {/* Bingkai oval panduan wajah (~70% lebar layar pada HP, dikelilingi putih solid #FFFFFF) */}
            {!cameraError && phase === 'live' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                <div
                  className={`w-[min(70vw,340px,42dvh)] aspect-[3/4] rounded-[50%] border-[3px] transition-colors duration-150 ${ovalBorderClass}`}
                />
              </div>
            )}

            {/* Overlay error kamera (putih solid) */}
            {cameraError && (
              <div className="absolute inset-0 bg-[#FFFFFF] flex flex-col items-center justify-center p-6 text-center gap-3">
                <AlertTriangle className="w-8 h-8 text-status-pending" strokeWidth={1.75} />
                <p className="text-[14px] font-semibold text-[#21152f] max-w-sm">{cameraError}</p>
                <p className="text-[12px] text-[#655b72] max-w-xs">
                  Absensi wajib memakai kamera depan langsung (tanpa unggah dari galeri).
                </p>
                <GlowButton
                  type="button"
                  outerGlowColor="#7135B5"
                  onClick={handleRetake}
                  className="min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-[#FFFFFF] inline-flex items-center justify-center cursor-pointer shadow-[var(--shadow-tactile-primary)]"
                >
                  <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                  <span>Coba Buka Kamera Lagi</span>
                </GlowButton>
              </div>
            )}

            {/* Overlay error detector lokal (putih solid) */}
            {!cameraError && detectorStatus === 'error' && detectorError && (
              <div className="absolute inset-0 bg-[#FFFFFF] flex flex-col items-center justify-center p-6 text-center gap-3">
                <AlertTriangle className="w-8 h-8 text-status-cancel" strokeWidth={1.75} />
                <p className="text-[13px] font-semibold text-[#21152f] max-w-sm">{detectorError}</p>
                <GlowButton
                  type="button"
                  outerGlowColor="#7135B5"
                  onClick={handleRetryDetector}
                  className="min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-[#FFFFFF] inline-flex items-center justify-center cursor-pointer shadow-[var(--shadow-tactile-primary)]"
                >
                  <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                  <span>Muat Ulang Deteksi Wajah</span>
                </GlowButton>
              </div>
            )}
          </>
        )}

        {/* Overlay loading saat mengambil alamat atau menyimpan (putih solid) */}
        {(phase === 'submitting' || resolvingAddress) && (
          <div className="absolute inset-0 bg-[#FFFFFF] flex flex-col items-center justify-center p-6 text-center gap-3">
            <Loader2 className="w-8 h-8 text-primary animate-spin" strokeWidth={1.75} />
            <p className="text-[14px] font-semibold text-[#21152f]">
              {resolvingAddress
                ? 'Menyiapkan foto & alamat lokasi...'
                : `Menyimpan absen ${isOut ? 'pulang' : 'masuk'}...`}
            </p>
            <p className="text-[12px] text-[#655b72]">
              Mohon jangan tutup halaman sampai selesai.
            </p>
          </div>
        )}
      </div>

      {/* Panel pesan panduan & cahaya di BAWAH oval (tidak menutupi wajah) */}
      {!cameraError && phase === 'live' && (
        <div className="px-4 py-2.5 bg-[#FFFFFF] border-t border-[#e7ddf2] shrink-0">
          <div className="max-w-lg mx-auto text-center space-y-1.5">
            <p className="text-[13px] font-semibold text-[#21152f] leading-snug">{guidance}</p>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-2 rounded-full bg-[#e7ddf2] overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    ovalState === 'ready' ? 'bg-status-done' : 'bg-primary'
                  }`}
                  style={{ width: `${stabilityPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums text-[#655b72] w-9 text-right">
                {stabilityPct}%
              </span>
            </div>
            {luminance !== null && (
              <p className="text-[11px] text-[#655b72] font-mono tabular-nums">
                Cahaya: {luminance} (min {MIN_LUMINANCE}) · Waktu: {formatDateTimeWIB(nowTick)}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Bottom panel: Alamat GPS + aksi (selalu putih solid) */}
      <div className="px-4 py-3.5 bg-[#FFFFFF] border-t border-[#e7ddf2] shrink-0">
        <div className="max-w-lg mx-auto space-y-3">
          {/* Status alamat GPS (tanpa koordinat mentah) */}
          <div className="rounded-[10px] bg-[#f8f6fc] border border-[#e7ddf2] px-3 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-start gap-2">
              <MapPin
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  gpsReady ? 'text-status-done' : 'text-status-pending'
                }`}
                strokeWidth={1.75}
              />
              <div className="min-w-0 text-[12px] leading-snug space-y-0.5">
                {gpsReady && gpsFix ? (
                  <>
                    <p className="text-[#21152f] font-medium break-words">
                      {gpsAddressText}
                    </p>
                    <p className="text-[11px] text-[#655b72] tabular-nums">
                      Akurasi: {formatAccuracy(gpsFix.accuracyM)} · {OSM_ATTRIBUTION_TEXT}
                    </p>
                  </>
                ) : (
                  <p className="text-status-pending font-medium">
                    {gpsError || (gpsLoading ? 'Mengunci lokasi GPS...' : 'GPS belum tersedia')}
                  </p>
                )}
              </div>
            </div>
            <GlowButton
              type="button"
              isLightSurface
              outerGlowColor="#9D5CFF"
              onClick={startGpsWatch}
              disabled={phase === 'submitting' || resolvingAddress}
              className="min-h-[44px] px-3 rounded-[10px] border border-[#d4c2f8] bg-[#FFFFFF] hover:bg-[#f0e7ff] disabled:opacity-40 text-[12px] font-semibold text-primary inline-flex items-center justify-center whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Ulangi GPS</span>
            </GlowButton>
          </div>

          {/* Info menunggu GPS */}
          {phase === 'waiting_gps' && (
            <div className="rounded-[10px] bg-status-pending-bg border border-status-pending-border px-3 py-2 text-[12px] text-status-pending">
              Foto sudah tertangkap otomatis. Pengiriman berjalan otomatis begitu GPS valid tersedia.
            </div>
          )}

          {/* Error submit */}
          {phase === 'submit_error' && submitError && (
            <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3 py-2 text-[12px] text-status-cancel break-words">
              {submitError}
            </div>
          )}

          {/* Tombol aksi bawah */}
          {phase === 'submit_error' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <GlowButton
                type="button"
                isLightSurface
                outerGlowColor="#9D5CFF"
                onClick={handleRetake}
                className="min-h-[44px] px-3 rounded-[10px] border border-[#d4c2f8] bg-[#FFFFFF] hover:bg-[#f0e7ff] text-[13px] font-semibold text-[#21152f] inline-flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
                <span>Ambil Ulang Foto</span>
              </GlowButton>
              <GlowButton
                type="button"
                outerGlowColor="#7135B5"
                onClick={handleRetrySubmit}
                className="min-h-[44px] px-3 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-[#FFFFFF] inline-flex items-center justify-center cursor-pointer shadow-[var(--shadow-tactile-primary)]"
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                <span>Kirim Ulang</span>
              </GlowButton>
            </div>
          ) : phase === 'waiting_gps' ? (
            <GlowButton
              type="button"
              isLightSurface
              outerGlowColor="#9D5CFF"
              onClick={handleRetake}
              className="w-full min-h-[44px] px-4 rounded-[10px] border border-[#d4c2f8] bg-[#FFFFFF] hover:bg-[#f0e7ff] text-[13px] font-semibold text-[#21152f] inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
              <span>Ambil Ulang Foto</span>
            </GlowButton>
          ) : (
            <div className="flex items-center justify-between gap-3 text-[12px] text-[#655b72]">
              <span>
                {!cameraReady
                  ? 'Membuka kamera depan...'
                  : detectorStatus === 'loading'
                    ? 'Memuat model BlazeFace...'
                    : 'Foto otomatis saat wajah stabil 1 detik'}
              </span>
              <GlowButton
                type="button"
                isLightSurface
                outerGlowColor="#9D5CFF"
                onClick={handleRetake}
                disabled={phase === 'submitting' || resolvingAddress || !cameraReady}
                className="min-h-[44px] px-3 rounded-[10px] border border-[#d4c2f8] bg-[#FFFFFF] hover:bg-[#f0e7ff] disabled:opacity-40 text-[12px] font-semibold text-[#21152f] inline-flex items-center justify-center whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ambil Ulang Foto</span>
              </GlowButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
