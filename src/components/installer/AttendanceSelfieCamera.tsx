import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import { GlowButton, LiquidSubmitButton } from '../ui';
import {
  FaceGuideOverlay,
  mapBlazeFaceBoxToViewport,
  type FaceTrackedBox,
} from './FaceGuideOverlay';
import {
  ATTENDANCE_CAPTURE_MAX_DIM,
  ATTENDANCE_PREVIEW_JPEG_QUALITY,
  ATTENDANCE_VIDEO_CONSTRAINTS_FALLBACK,
  ATTENDANCE_VIDEO_CONSTRAINTS_PRIMARY,
  applyOptimalCameraTrackConstraints,
  captureVideoFrameCanvas,
  computeFrameLuminance,
  isValidAttendanceGeoFix,
  releaseCanvasMemory,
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
  onSubmitStart?: () => void;
  onSubmitDone?: (ok: boolean) => void;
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
  onSubmitStart,
  onSubmitDone,
  onClose,
}: AttendanceSelfieCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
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
  const captureInFlightRef = useRef(false);
  const videoFrameCallbackRef = useRef<number | null>(null);
  const captureFallbackTimerRef = useRef<number | null>(null);
  const trackEndedCleanupRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<CameraPhase>('live');
  const gpsFixRef = useRef<GeoFix | null>(null);
  const onSubmitRef = useRef(onSubmit);
  const onSubmitStartRef = useRef(onSubmitStart);
  const onSubmitDoneRef = useRef(onSubmitDone);
  const pendingSubmitRef = useRef<{
    blob: Blob;
    fix: GeoFix;
    address: string | null;
    sessionId: number;
  } | null>(null);
  const lastSubmitErrorRef = useRef<string | null>(null);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    onSubmitStartRef.current = onSubmitStart;
  }, [onSubmitStart]);

  useEffect(() => {
    onSubmitDoneRef.current = onSubmitDone;
  }, [onSubmitDone]);

  const [phase, setPhase] = useState<CameraPhase>('live');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorStatus, setDetectorStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [detectorError, setDetectorError] = useState<string | null>(null);

  const [guidance, setGuidance] = useState('Menyiapkan kamera dan deteksi wajah...');
  const [ovalState, setOvalState] = useState<'idle' | 'warn' | 'ready'>('idle');
  const [stabilityPct, setStabilityPct] = useState(0);
  const [luminance, setLuminance] = useState<number | null>(null);
  const [faceDetected, setFaceDetected] = useState(false);
  const [trackedFaceBox, setTrackedFaceBox] = useState<FaceTrackedBox | null>(null);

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
  const [submitSource, setSubmitSource] = useState<'auto' | 'retry'>('auto');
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

  const cancelPendingCapture = useCallback(() => {
    if (captureFallbackTimerRef.current !== null) {
      window.clearTimeout(captureFallbackTimerRef.current);
      captureFallbackTimerRef.current = null;
    }
    const video = videoRef.current as
      | (HTMLVideoElement & { cancelVideoFrameCallback?: (handle: number) => void })
      | null;
    if (
      videoFrameCallbackRef.current !== null &&
      video &&
      typeof video.cancelVideoFrameCallback === 'function'
    ) {
      try {
        video.cancelVideoFrameCallback(videoFrameCallbackRef.current);
      } catch {
        // Abaikan jika frame callback sudah selesai
      }
    }
    videoFrameCallbackRef.current = null;
    captureInFlightRef.current = false;
  }, []);

  const stopLoop = useCallback(() => {
    cancelPendingCapture();
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stableSinceRef.current = null;
  }, [cancelPendingCapture]);

  const stopCamera = useCallback(() => {
    stopLoop();
    if (trackEndedCleanupRef.current) {
      trackEndedCleanupRef.current();
      trackEndedCleanupRef.current = null;
    }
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
    releaseCanvasMemory(capturedCanvasRef.current);
    capturedCanvasRef.current = null;
    capturedAtIsoRef.current = null;
    stampedBlobRef.current = null;
    stampedFixRef.current = null;
    stampedAddressRef.current = null;
    submitInFlightRef.current = false;
    captureInFlightRef.current = false;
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
    (blob: Blob, fix: GeoFix, address: string | null, activeSessionId: number) => {
      if (submitInFlightRef.current) return;
      if (!isValidAttendanceGeoFix(fix)) {
        setPhase('waiting_gps');
        phaseRef.current = 'waiting_gps';
        setGpsError('Koordinat GPS tidak valid (0,0). Tekan Ulangi GPS.');
        return;
      }

      submitInFlightRef.current = true;
      pendingSubmitRef.current = { blob, fix, address, sessionId: activeSessionId };
      lastSubmitErrorRef.current = null;
      setSubmitSource('auto');
      setSubmitError(null);
      setPhase('submitting');
      phaseRef.current = 'submitting';
      onSubmitStartRef.current?.();
    },
    [],
  );

  const runPendingSubmit = useCallback(async (): Promise<boolean> => {
    const payload = pendingSubmitRef.current;
    if (!payload) return false;
    try {
      const res = await onSubmitRef.current(payload.blob, payload.fix, payload.address);
      if (payload.sessionId !== sessionIdRef.current) return false;
      if (!res.ok) {
        lastSubmitErrorRef.current = res.error || 'Gagal menyimpan absensi. Silakan kirim ulang.';
        return false;
      }
      lastSubmitErrorRef.current = null;
      return true;
    } catch (err) {
      if (payload.sessionId !== sessionIdRef.current) return false;
      lastSubmitErrorRef.current =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengirim absensi. Periksa koneksi jaringan Anda.';
      return false;
    } finally {
      submitInFlightRef.current = false;
    }
  }, []);

  const handleCameraSubmitDone = useCallback((ok: boolean) => {
    const payload = pendingSubmitRef.current;
    if (payload && payload.sessionId !== sessionIdRef.current) return;
    if (!ok) {
      setSubmitError(lastSubmitErrorRef.current || 'Gagal menyimpan absensi. Silakan kirim ulang.');
      setPhase('submit_error');
      phaseRef.current = 'submit_error';
    }
    onSubmitDoneRef.current?.(ok);
  }, []);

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
      const video = videoRef.current as
        | (HTMLVideoElement & {
            requestVideoFrameCallback?: (cb: () => void) => number;
            cancelVideoFrameCallback?: (handle: number) => void;
          })
        | null;
      if (!video || phaseRef.current !== 'live' || captureInFlightRef.current) return;
      if (video.ended || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }

      // Stop detection loop immediately and wait for the next freshly decoded frame
      // (bounded fallback prevents stalls on browsers without requestVideoFrameCallback).
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      captureInFlightRef.current = true;

      let settled = false;
      const extractCurrentFrame = () => {
        if (settled) return;
        settled = true;

        if (captureFallbackTimerRef.current !== null) {
          window.clearTimeout(captureFallbackTimerRef.current);
          captureFallbackTimerRef.current = null;
        }
        videoFrameCallbackRef.current = null;

        if (activeSessionId !== sessionIdRef.current || phaseRef.current !== 'live') {
          captureInFlightRef.current = false;
          return;
        }

        const currentVideo = videoRef.current;
        if (
          !currentVideo ||
          currentVideo.ended ||
          currentVideo.readyState < 2 ||
          currentVideo.videoWidth <= 0 ||
          currentVideo.videoHeight <= 0
        ) {
          captureInFlightRef.current = false;
          stableSinceRef.current = null;
          setStabilityPct(0);
          setGuidance('Gagal menangkap gambar dari kamera. Coba lagi.');
          return;
        }

        const rawCanvas = captureVideoFrameCanvas(currentVideo, true, ATTENDANCE_CAPTURE_MAX_DIM);
        if (!rawCanvas) {
          captureInFlightRef.current = false;
          stableSinceRef.current = null;
          setStabilityPct(0);
          setGuidance('Gagal menangkap gambar dari kamera. Coba lagi.');
          return;
        }

        releaseCanvasMemory(capturedCanvasRef.current);
        capturedCanvasRef.current = rawCanvas;
        capturedAtIsoRef.current = new Date().toISOString();
        stampedBlobRef.current = null;
        stampedFixRef.current = null;
        stopCamera();

        // Encode non-blocking preview blob asynchronously; the final submitted JPEG
        // is still encoded directly from rawCanvas in a single pass inside finalizePhotoWithFix.
        try {
          rawCanvas.toBlob(
            (previewBlob) => {
              if (
                activeSessionId !== sessionIdRef.current ||
                capturedCanvasRef.current !== rawCanvas ||
                stampedBlobRef.current !== null
              ) {
                return;
              }
              if (previewBlob && previewBlob.size > 0) {
                setPreviewObjectUrl(URL.createObjectURL(previewBlob));
              }
            },
            'image/jpeg',
            ATTENDANCE_PREVIEW_JPEG_QUALITY,
          );
        } catch {
          // Non-fatal: final stamped JPEG blob will still supply the preview URL
        }

        const currentFix = gpsFixRef.current;
        if (isValidAttendanceGeoFix(currentFix)) {
          void finalizePhotoWithFix(currentFix, activeSessionId);
        } else {
          setPhase('waiting_gps');
          phaseRef.current = 'waiting_gps';
          setGuidance('Foto siap. Menunggu koordinat GPS valid untuk mengirim otomatis...');
        }
      };

      if (typeof video.requestVideoFrameCallback === 'function') {
        try {
          videoFrameCallbackRef.current = video.requestVideoFrameCallback(() => {
            extractCurrentFrame();
          });
          captureFallbackTimerRef.current = window.setTimeout(() => {
            extractCurrentFrame();
          }, 220);
          return;
        } catch {
          // Fall through to immediate extraction if scheduling fails
        }
      }

      extractCurrentFrame();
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
      setFaceDetected(false);
      setTrackedFaceBox(null);
      setGuidance('Menyiapkan kamera depan...');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Kamera tidak tersedia atau browser tidak mendukung akses kamera.');
        return;
      }

      const constraintTiers: MediaTrackConstraints[] = [
        ATTENDANCE_VIDEO_CONSTRAINTS_PRIMARY,
        ATTENDANCE_VIDEO_CONSTRAINTS_FALLBACK,
        { facingMode: { ideal: 'user' } },
      ];

      let stream: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const videoConstraints of constraintTiers) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
          break;
        } catch (err) {
          lastErr = err;
          const errName = err instanceof Error ? err.name : '';
          if (
            errName === 'OverconstrainedError' ||
            errName === 'ConstraintNotSatisfiedError'
          ) {
            continue;
          }
          break;
        }
      }

      if (!stream) {
        if (activeSessionId !== sessionIdRef.current) return;
        setCameraError(classifyCameraError(lastErr));
        return;
      }

      if (activeSessionId !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const primaryTrack = stream.getVideoTracks()[0];
      if (primaryTrack) {
        const handleTrackEnded = () => {
          if (activeSessionId !== sessionIdRef.current || phaseRef.current !== 'live') return;
          if (captureInFlightRef.current) return;
          stopCamera();
          setCameraError('Sinyal kamera terputus. Tekan Coba Buka Kamera Lagi.');
        };
        primaryTrack.addEventListener('ended', handleTrackEnded);
        trackEndedCleanupRef.current = () => {
          primaryTrack.removeEventListener('ended', handleTrackEnded);
        };
      }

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

      // Apply browser-exposed continuous AF/AE/AWB constraints when supported
      if (primaryTrack) {
        await applyOptimalCameraTrackConstraints(primaryTrack);
        if (activeSessionId !== sessionIdRef.current) {
          stopCamera();
          return;
        }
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
          let nextTrackedBox: FaceTrackedBox | null = null;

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

              const viewportEl = viewportRef.current;
              if (viewportEl) {
                nextTrackedBox = mapBlazeFaceBoxToViewport(
                  box,
                  vid.videoWidth,
                  vid.videoHeight,
                  viewportEl.clientWidth,
                  viewportEl.clientHeight,
                  true,
                );
              }
            }
            setFaceDetected(detectionsCount >= 1);
            setTrackedFaceBox(nextTrackedBox);
          } catch {
            stableSinceRef.current = null;
            setStabilityPct(0);
            setOvalState('warn');
            setFaceDetected(false);
            setTrackedFaceBox(null);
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
      setFaceDetected(false);
      setTrackedFaceBox(null);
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

  const handleRetryBeforeSubmit = (): boolean => {
    if (submitInFlightRef.current) return false;
    const activeSessionId = sessionIdRef.current;
    if (stampedBlobRef.current && stampedFixRef.current) {
      submitInFlightRef.current = true;
      pendingSubmitRef.current = {
        blob: stampedBlobRef.current,
        fix: stampedFixRef.current,
        address: stampedAddressRef.current,
        sessionId: activeSessionId,
      };
      lastSubmitErrorRef.current = null;
      setSubmitSource('retry');
      setSubmitError(null);
      setPhase('submitting');
      phaseRef.current = 'submitting';
      onSubmitStartRef.current?.();
      return true;
    }
    const currentFix = gpsFixRef.current;
    if (capturedCanvasRef.current && isValidAttendanceGeoFix(currentFix)) {
      void finalizePhotoWithFix(currentFix, activeSessionId);
      return false;
    }
    handleRetake();
    return false;
  };

  const handleRetryDetector = () => {
    closeDetector();
    const activeSessionId = ++sessionIdRef.current;
    void startLiveSession(activeSessionId);
  };

  const gpsAddressText = addressState.loading
    ? 'Memuat alamat...'
    : addressState.address || ADDRESS_UNAVAILABLE_LABEL;

  const progressScale = Math.max(0, Math.min(1, stabilityPct / 100));
  const isLightLow = luminance !== null && luminance < MIN_LUMINANCE;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-camera cam-light-shell flex flex-col"
    >
      {/* Compact Soft Lavender Neumorphic Header */}
      <header className="pt-[env(safe-area-inset-top)] cam-light-header shrink-0">
        <div className="max-w-4xl mx-auto h-[52px] px-3.5 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="font-display text-[14px] font-semibold text-[#21152f] cam-light-text-ink leading-tight truncate">
              {title}
            </p>
            <p className="text-[11px] text-[#655b72] cam-light-text-secondary truncate tabular-nums leading-tight mt-0.5">
              ABSEN {modeLabel} · {staffName || 'Staf'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'submitting' || resolvingAddress}
            aria-label="Tutup kamera"
            className="min-w-[44px] min-h-[44px] w-11 h-11 -mr-1 rounded-full cam-light-btn disabled:opacity-40 text-[#21152f] cam-light-text-ink flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <X className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Full-Bleed Live Selfie Viewport (~73–80% of mobile height) */}
      <main
        ref={viewportRef}
        className={`relative flex-1 min-h-[56dvh] w-full flex items-center justify-center overflow-hidden ${
          previewUrl && phase !== 'live' ? 'bg-[#F8F6FC] cam-light-canvas p-2.5' : 'bg-[#160D29] cam-light-viewfinder'
        }`}
      >
        {previewUrl && phase !== 'live' ? (
          <img
            src={previewUrl}
            alt="Pratinjau foto selfie absensi"
            className="w-full h-full object-contain rounded-[18px] cam-light-surface bg-[#FFFFFF]"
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

            {/* Dark translucent surround, oval focus guide, scanline & dynamic face tracking brackets */}
            {!cameraError && detectorStatus !== 'error' && phase === 'live' && (
              <FaceGuideOverlay
                ovalState={ovalState}
                trackedBox={trackedFaceBox}
                hasFaceDetected={faceDetected}
                showScanLine={cameraReady && detectorStatus === 'ready'}
              />
            )}

            {/* Compact Floating Face Detection Status, Stability & Light Readout */}
            {!cameraError && detectorStatus !== 'error' && phase === 'live' && (
              <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 sm:inset-x-4 sm:bottom-3.5 flex justify-center">
                <div className="w-full max-w-md cam-dark-watermark rounded-[14px] px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`font-display text-[12px] font-semibold leading-tight min-w-0 truncate ${
                        ovalState === 'ready'
                          ? 'text-[#86EFAC]'
                          : ovalState === 'warn'
                            ? 'text-[#FCD34D]'
                            : 'text-white'
                      }`}
                    >
                      {guidance}
                    </p>
                    <span className="text-[11px] font-mono font-semibold tabular-nums text-[#DAB9FF] cam-light-readout-accent shrink-0">
                      {stabilityPct}%
                    </span>
                  </div>

                  <div
                    className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden"
                    role="progressbar"
                    aria-valuenow={stabilityPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Stabilitas posisi wajah"
                  >
                    <div
                      className={`h-full w-full rounded-full cam-light-progress-fill ${
                        ovalState === 'ready'
                          ? 'bg-[#86EFAC]'
                          : 'bg-[linear-gradient(90deg,#A380FE_0%,#DAB9FF_100%)] cam-light-readout-bar'
                      }`}
                      style={{ transform: `scaleX(${progressScale})` }}
                    />
                  </div>

                  {luminance !== null && (
                    <div className="flex items-center justify-between gap-2 text-[10.5px] leading-none font-mono tabular-nums text-[#F5EEFF]/82 cam-light-readout-text">
                      <span
                        className={`inline-flex items-center gap-1 min-w-0 ${
                          isLightLow ? 'text-[#FCD34D] font-semibold' : 'text-[#DAB9FF] cam-light-readout-accent'
                        }`}
                      >
                        <Sun className="w-3 h-3 shrink-0" strokeWidth={2} />
                        <span className="truncate">
                          Cahaya: {luminance} (min {MIN_LUMINANCE})
                        </span>
                      </span>
                      <span className="shrink-0 text-right">{formatDateTimeWIB(nowTick)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Overlay error kamera (Neumorphic light surface) */}
            {cameraError && (
              <div className="absolute inset-0 bg-[#F8F6FC] cam-light-canvas flex flex-col items-center justify-center p-5 text-center">
                <div className="cam-light-surface rounded-[20px] p-6 max-w-sm w-full flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full cam-light-inset flex items-center justify-center text-status-pending">
                    <AlertTriangle className="w-6 h-6" strokeWidth={1.85} />
                  </div>
                  <p className="font-display text-[14px] font-semibold text-[#21152f] cam-light-text-ink leading-snug">
                    {cameraError}
                  </p>
                  <p className="text-[12px] text-[#655b72] cam-light-text-secondary leading-relaxed">
                    Absensi wajib memakai kamera depan langsung (tanpa unggah dari galeri).
                  </p>
                  <GlowButton
                    type="button"
                    outerGlowColor="#7135B5"
                    onClick={handleRetake}
                    className="mt-1 min-h-[44px] px-5 rounded-full cam-light-primary-btn text-[13px] font-display font-semibold text-[#FFFFFF] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" strokeWidth={1.85} />
                    <span>Coba Buka Kamera Lagi</span>
                  </GlowButton>
                </div>
              </div>
            )}

            {/* Overlay error detector lokal (Neumorphic light surface) */}
            {!cameraError && detectorStatus === 'error' && detectorError && (
              <div className="absolute inset-0 bg-[#F8F6FC] cam-light-canvas flex flex-col items-center justify-center p-5 text-center">
                <div className="cam-light-surface rounded-[20px] p-6 max-w-sm w-full flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full cam-light-inset flex items-center justify-center text-status-cancel">
                    <AlertTriangle className="w-6 h-6" strokeWidth={1.85} />
                  </div>
                  <p className="font-display text-[13px] font-semibold text-[#21152f] cam-light-text-ink leading-snug">
                    {detectorError}
                  </p>
                  <GlowButton
                    type="button"
                    outerGlowColor="#7135B5"
                    onClick={handleRetryDetector}
                    className="mt-1 min-h-[44px] px-5 rounded-full cam-light-primary-btn text-[13px] font-display font-semibold text-[#FFFFFF] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" strokeWidth={1.85} />
                    <span>Muat Ulang Deteksi Wajah</span>
                  </GlowButton>
                </div>
              </div>
            )}
          </>
        )}

        {/* Overlay loading saat mengambil alamat atau menyimpan */}
        {((phase === 'submitting' && submitSource === 'auto') || resolvingAddress) && (
          <div className="absolute inset-0 bg-[#F8F6FC]/95 cam-light-canvas-95 flex flex-col items-center justify-center p-5 text-center">
            <div className="cam-light-surface rounded-[20px] px-6 py-7 max-w-xs w-full flex flex-col items-center gap-3">
              {resolvingAddress ? (
                <div className="w-12 h-12 rounded-full cam-light-inset flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-primary animate-spin" strokeWidth={2} />
                </div>
              ) : (
                <div className="w-full max-w-[220px]">
                  <LiquidSubmitButton
                    key={pendingSubmitRef.current?.sessionId ?? 0}
                    variant="primary"
                    autoStart
                    onSubmit={runPendingSubmit}
                    onDone={handleCameraSubmitDone}
                  >
                    {isOut ? 'Absen Pulang' : 'Absen Masuk'}
                  </LiquidSubmitButton>
                </div>
              )}
              <p className="font-display text-[14px] font-semibold text-[#21152f] cam-light-text-ink">
                {resolvingAddress
                  ? 'Menyiapkan foto & alamat lokasi...'
                  : `Menyimpan absen ${isOut ? 'pulang' : 'masuk'}...`}
              </p>
              <p className="text-[12px] text-[#655b72] cam-light-text-secondary">
                Mohon jangan tutup halaman sampai selesai.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Compact Lower Light Lavender Neumorphic GPS & Controls Tray */}
      <footer className="cam-light-tray px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] shrink-0">
        <div className="max-w-lg mx-auto space-y-1.5">
          {/* Compact Nested Neumorphic GPS Address Panel (tanpa koordinat mentah) */}
          <div className="cam-light-surface rounded-[14px] px-2.5 py-1.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-full cam-light-inset flex items-center justify-center shrink-0 ${
                  gpsReady ? 'text-status-done' : 'text-status-pending'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" strokeWidth={2} />
              </div>
              <div className="min-w-0 text-[11.5px] leading-tight space-y-0.5">
                {gpsReady && gpsFix ? (
                  <>
                    <p className="text-[#21152f] cam-light-text-ink font-medium line-clamp-2 break-words">
                      {gpsAddressText}
                    </p>
                    <p className="text-[10px] text-[#655b72] cam-light-text-secondary tabular-nums truncate">
                      Akurasi: {formatAccuracy(gpsFix.accuracyM)} · {OSM_ATTRIBUTION_TEXT}
                    </p>
                  </>
                ) : (
                  <p className="text-status-pending font-medium leading-tight line-clamp-2">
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
              className="min-h-[44px] px-3 rounded-full cam-light-btn disabled:opacity-40 text-[11.5px] font-display font-semibold text-primary inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.85} />
              <span>Ulangi GPS</span>
            </GlowButton>
          </div>

          {/* Info menunggu GPS */}
          {phase === 'waiting_gps' && (
            <div className="rounded-[10px] bg-status-pending-bg border border-status-pending-border px-2.5 py-1.5 text-[11.5px] text-status-pending leading-snug">
              Foto sudah tertangkap otomatis. Pengiriman berjalan otomatis begitu GPS valid tersedia.
            </div>
          )}

          {/* Error submit */}
          {phase === 'submit_error' && submitError && (
            <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-2.5 py-1.5 text-[11.5px] text-status-cancel break-words leading-snug">
              {submitError}
            </div>
          )}

          {/* Compact Bottom Action Row (auto-capture only, tanpa shutter manual) */}
          {phase === 'submit_error' || (phase === 'submitting' && submitSource === 'retry') ? (
            <div className="grid grid-cols-2 gap-2 items-center">
              <GlowButton
                type="button"
                isLightSurface
                outerGlowColor="#9D5CFF"
                disabled={phase === 'submitting'}
                onClick={handleRetake}
                className="min-h-[56px] px-3 rounded-[18px] cam-light-btn disabled:opacity-40 text-[12.5px] font-display font-semibold text-[#21152f] cam-light-text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} />
                <span>Ambil Ulang Foto</span>
              </GlowButton>
              <LiquidSubmitButton
                variant="primary"
                beforeSubmit={handleRetryBeforeSubmit}
                onSubmit={runPendingSubmit}
                onDone={handleCameraSubmitDone}
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.85} />
                <span>Kirim Ulang</span>
              </LiquidSubmitButton>
            </div>
          ) : phase === 'waiting_gps' ? (
            <GlowButton
              type="button"
              isLightSurface
              outerGlowColor="#9D5CFF"
              onClick={handleRetake}
              className="w-full min-h-[44px] px-4 rounded-full cam-light-btn text-[12.5px] font-display font-semibold text-[#21152f] cam-light-text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} />
              <span>Ambil Ulang Foto</span>
            </GlowButton>
          ) : (
            <div className="flex items-center justify-between gap-2.5 text-[11.5px] text-[#655b72] cam-light-text-secondary">
              <span className="min-w-0 leading-tight truncate">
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
                className="min-h-[44px] px-3 rounded-full cam-light-btn disabled:opacity-40 text-[11.5px] font-display font-semibold text-[#21152f] cam-light-text-ink inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} />
                <span>Ambil Ulang Foto</span>
              </GlowButton>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
