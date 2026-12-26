import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { X } from 'lucide-react';
import { GlowButton } from '../ui';

interface BarcodeScannerModalProps {
  open: boolean;
  onDetected: (value: string) => void;
  onClose: () => void;
}

export function BarcodeScannerModal({ open, onDetected, onClose }: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [manualValue, setManualValue] = useState('');

  useEffect(() => {
    const stopScanner = () => {
      if (controlsRef.current) {
        try {
          controlsRef.current.stop();
        } catch {
          // Abaikan error saat menghentikan loop pemindai
        }
        controlsRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          if (track.readyState !== 'ended') {
            track.stop();
          }
        });
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    if (!open) {
      stopScanner();
      handledRef.current = false;
      setError(null);
      setManualValue('');
      return;
    }

    let cancelled = false;
    handledRef.current = false;
    setError(null);

    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError('Kamera tidak tersedia pada perangkat ini. Ketik SN/MAC secara manual.');
        return;
      }
      const video = videoRef.current;
      if (!video) return;

      try {
        // Kelola MediaStream secara langsung & gunakan decodeFromVideoElement
        // agar @zxing/browser tidak memanggil applyConstraints(fillLightMode/torch: false)
        // setelah track kamera dihentikan (mencegah InvalidStateError & setPhotoOptions failed).
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => {
            if (track.readyState !== 'ended') track.stop();
          });
          return;
        }

        streamRef.current = stream;
        video.srcObject = stream;

        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(video, (result, _err) => {
          if (cancelled || handledRef.current) return;
          if (result) {
            const text = result.getText().trim();
            if (text) {
              handledRef.current = true;
              stopScanner();
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(60);
              }
              onDetected(text);
            }
          }
        });

        if (cancelled) {
          controls.stop();
          stopScanner();
        } else {
          controlsRef.current = controls;
        }
      } catch (err) {
        stopScanner();
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (/permission|denied/i.test(msg)) {
          setError('Izin kamera ditolak. Izinkan akses kamera atau ketik SN/MAC secara manual.');
        } else {
          setError('Gagal membuka pemindai barcode. Anda dapat mengetik SN/MAC secara manual.');
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [onDetected, open]);

  if (!open) return null;

  const handleManualSubmit = () => {
    const clean = manualValue.trim();
    if (!clean) return;
    onDetected(clean);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan Barcode SN/MAC"
      className="fixed inset-0 z-lightbox bg-deep text-white flex flex-col"
    >
      <div className="pt-[env(safe-area-inset-top)] bg-ink border-b border-white/10 shrink-0">
        <div className="h-14 px-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-[14px] font-semibold truncate">Scan Barcode SN / MAC</p>
            <p className="text-[12px] text-white/70 truncate">Arahkan kamera ke stiker barcode ONT</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemindai"
            className="min-w-[44px] min-h-[44px] rounded-[10px] border border-white/15 bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
        <video ref={videoRef} playsInline muted autoPlay className="w-full h-full object-cover" />
        {!error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
            <div className="w-full max-w-xs aspect-[16/9] border-2 border-lilac rounded-[14px] shadow-[0_0_0_9999px_rgba(22,13,41,0.32)]" />
          </div>
        )}
        {error && (
          <div className="absolute inset-0 bg-ink flex items-center justify-center p-6 text-center">
            <p className="text-[14px] text-white/90 max-w-sm">{error}</p>
          </div>
        )}
      </div>

      <div className="px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-ink border-t border-white/10 shrink-0">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <input
            type="text"
            value={manualValue}
            onChange={(e) => setManualValue(e.target.value)}
            placeholder="Input manual SN / MAC..."
            className="flex-1 min-h-[44px] px-3 rounded-[10px] bg-surface text-ink text-[14px] font-mono placeholder:text-ink-muted"
          />
          <GlowButton
            type="button"
            outerGlowColor="#7135B5"
            onClick={handleManualSubmit}
            disabled={!manualValue.trim()}
            className="min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover shadow-[var(--shadow-tactile-primary)] disabled:bg-white/20 disabled:shadow-none disabled:text-white/50 text-[13px] font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed whitespace-nowrap transition-colors"
          >
            Pakai
          </GlowButton>
        </div>
      </div>
    </div>
  );
}
