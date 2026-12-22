import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';

interface SignaturePadProps {
  existingBlob: Blob | null;
  onChange: (blob: Blob | null) => void;
}

export function SignaturePad({ existingBlob, onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(Boolean(existingBlob));
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!existingBlob) {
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
    const styles = getComputedStyle(document.documentElement);
    ctx.fillStyle = styles.getPropertyValue('--color-card').trim() || 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = styles.getPropertyValue('--color-ink').trim() || 'black';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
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
    if (!drawingRef.current) return;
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
    hasStrokeRef.current = false;
    setHasSignature(false);
    onChange(null);
    const canvas = canvasRef.current;
    if (canvas) {
      initCanvasBackground(canvas);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink">Tanda Tangan Pelanggan</span>
        <button
          type="button"
          onClick={handleClear}
          disabled={!hasSignature}
          className="min-h-[36px] px-2.5 rounded-[6px] border border-border bg-white hover:bg-hover disabled:opacity-45 text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Ulangi</span>
        </button>
      </div>

      {previewUrl ? (
        <div className="border border-border rounded-[6px] bg-white overflow-hidden">
          <img
            src={previewUrl}
            alt="Tanda tangan pelanggan"
            className="w-full h-[180px] object-contain bg-white"
          />
          <p className="px-3 py-1.5 border-t border-border text-[12px] text-status-done">
            Tanda tangan tersimpan di draft (PNG). Tekan Ulangi untuk menggambar kembali.
          </p>
        </div>
      ) : (
        <div className="border border-border rounded-[6px] bg-white overflow-hidden">
          <canvas
            ref={canvasRef}
            width={640}
            height={260}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-[180px] block cursor-crosshair touch-none bg-white"
          />
          <p className="px-3 py-1.5 border-t border-border text-[12px] text-ink-muted">
            Minta pelanggan menandatangani di area putih di atas menggunakan jari.
          </p>
        </div>
      )}
    </div>
  );
}
