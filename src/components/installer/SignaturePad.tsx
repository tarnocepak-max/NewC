import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CheckCircle2, PenTool, RotateCcw } from 'lucide-react';
import { Button } from '../ui';

interface SignaturePadProps {
  existingBlob: Blob | null;
  disabled?: boolean;
  onChange: (blob: Blob | null) => void;
}

export const SignaturePad = memo(function SignaturePad({ existingBlob, disabled = false, onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const lastEmittedBlobRef = useRef<Blob | null>(null);

  const [hasSignature, setHasSignature] = useState(Boolean(existingBlob));
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    // Abaikan blob yang baru saja dihasilkan dari goresan kanvas aktif agar multi-goresan tetap bisa dilanjutkan
    if (existingBlob && existingBlob === lastEmittedBlobRef.current) {
      setHasSignature(true);
      return;
    }

    if (!existingBlob) {
      lastEmittedBlobRef.current = null;
      hasStrokeRef.current = false;
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setHasSignature(false);
      return;
    }

    const url = URL.createObjectURL(existingBlob);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setHasSignature(true);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [existingBlob]);

  const initCanvasBackground = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const isDarkDom =
      typeof document !== 'undefined' &&
      Boolean(
        document.documentElement.matches('.dark, [data-theme="dark"]') ||
          canvas.closest('.dark, [data-theme="dark"], [data-livechat-theme="dark"]'),
      );
    const inkColor = isDarkDom
      ? '#1F1638'
      : (typeof getComputedStyle === 'function'
          ? getComputedStyle(canvas).getPropertyValue('--color-ink').trim()
          : '') || '#111A33';
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || previewUrl) return;
    initCanvasBackground(canvas);
  }, [previewUrl]);

  const getPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getPoint(e);
    if (!pt) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    hasStrokeRef.current = true;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled || !drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getPoint(e);
    if (!pt) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const exportBlob = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current) return;
    canvas.toBlob((blob) => {
      if (blob) {
        lastEmittedBlobRef.current = blob;
        setHasSignature(true);
        onChange(blob);
      }
    }, 'image/png');
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    exportBlob();
  };

  const handleClear = () => {
    if (disabled) return;
    hasStrokeRef.current = false;
    lastEmittedBlobRef.current = null;
    setHasSignature(false);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    onChange(null);
    const canvas = canvasRef.current;
    if (canvas) {
      initCanvasBackground(canvas);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <PenTool className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
          <span className="text-[12.5px] font-semibold text-ink truncate">
            Tanda Tangan Pelanggan
          </span>
        </div>
        {!disabled && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleClear}
            disabled={!hasSignature}
            leftIcon={<RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />}
          >
            Ulangi
          </Button>
        )}
      </div>

      {previewUrl ? (
        <div className="border border-status-done-border rounded-[12px] bg-surface overflow-hidden">
          <img
            src={previewUrl}
            alt="Tanda tangan pelanggan"
            className="w-full h-[180px] object-contain bg-surface"
          />
          <p className="px-3 py-2 border-t border-status-done-border bg-status-done-bg text-[11.5px] font-medium text-status-done flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            <span>
              {disabled
                ? 'Tanda tangan pelanggan tersimpan.'
                : 'Tanda tangan dimuat dari draft. Tekan Ulangi untuk menggambar baru.'}
            </span>
          </p>
        </div>
      ) : (
        <div
          className={`border rounded-[12px] bg-surface overflow-hidden ${
            disabled
              ? 'border-dashed border-border opacity-60'
              : hasSignature
                ? 'border-status-done-border'
                : 'border-dashed border-lilac-soft mj-sig-pad-frame-empty'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={640}
            height={260}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`w-full h-[180px] block touch-none bg-surface ${
              disabled ? 'cursor-not-allowed' : 'cursor-crosshair'
            }`}
          />
          <p
            className={`px-3 py-2 border-t text-[11.5px] flex items-center gap-1.5 ${
              hasSignature && !disabled
                ? 'border-status-done-border bg-status-done-bg text-status-done font-medium'
                : 'border-border bg-secondary/60 text-ink-secondary'
            }`}
          >
            {hasSignature && !disabled ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Tanda tangan tercatat (PNG). Anda dapat melanjutkan goresan atau tekan Ulangi.</span>
              </>
            ) : disabled ? (
              <span>Tidak ada tanda tangan pelanggan (hanya baca).</span>
            ) : (
              <span>Minta pelanggan menandatangani di area putih di atas menggunakan jari atau stylus.</span>
            )}
          </p>
        </div>
      )}
    </div>
  );
});
