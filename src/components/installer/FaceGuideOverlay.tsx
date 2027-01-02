import { CheckCircle2 } from 'lucide-react';

export interface FaceTrackedBox {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

interface FaceGuideOverlayProps {
  ovalState: 'idle' | 'warn' | 'ready';
  trackedBox: FaceTrackedBox | null;
  hasFaceDetected: boolean;
  showScanLine: boolean;
}

/**
 * Maps a BlazeFace bounding box (in intrinsic video pixel coordinates)
 * into viewport percentages accounting for `object-cover` cropping and
 * optional horizontal mirroring used by the front-facing selfie preview.
 */
export function mapBlazeFaceBoxToViewport(
  box: { originX: number; originY: number; width: number; height: number },
  videoWidth: number,
  videoHeight: number,
  containerWidth: number,
  containerHeight: number,
  mirrored = true,
): FaceTrackedBox | null {
  if (videoWidth <= 0 || videoHeight <= 0 || containerWidth <= 0 || containerHeight <= 0) {
    return null;
  }

  const scale = Math.max(containerWidth / videoWidth, containerHeight / videoHeight);
  const renderedW = videoWidth * scale;
  const renderedH = videoHeight * scale;
  const offsetX = (containerWidth - renderedW) / 2;
  const offsetY = (containerHeight - renderedH) / 2;

  const rawLeft = box.originX * scale + offsetX;
  const rawTop = box.originY * scale + offsetY;
  const rawW = box.width * scale;
  const rawH = box.height * scale;

  const padX = rawW * 0.1;
  const padY = rawH * 0.12;

  const leftPx = mirrored ? containerWidth - (rawLeft + rawW) - padX : rawLeft - padX;
  const topPx = rawTop - padY;
  const widthPx = rawW + padX * 2;
  const heightPx = rawH + padY * 2;

  const clampedLeft = Math.max(6, Math.min(containerWidth - 38, leftPx));
  const clampedTop = Math.max(6, Math.min(containerHeight - 38, topPx));
  const clampedRight = Math.max(clampedLeft + 32, Math.min(containerWidth - 6, leftPx + widthPx));
  const clampedBottom = Math.max(clampedTop + 32, Math.min(containerHeight - 6, topPx + heightPx));

  return {
    leftPct: Number(((clampedLeft / containerWidth) * 100).toFixed(2)),
    topPct: Number(((clampedTop / containerHeight) * 100).toFixed(2)),
    widthPct: Number((((clampedRight - clampedLeft) / containerWidth) * 100).toFixed(2)),
    heightPct: Number((((clampedBottom - clampedTop) / containerHeight) * 100).toFixed(2)),
  };
}

/**
 * Purely presentational iOS-inspired face guidance overlay.
 * Driven strictly by existing BlazeFace detection and stability state.
 */
export function FaceGuideOverlay({
  ovalState,
  trackedBox,
  hasFaceDetected,
  showScanLine,
}: FaceGuideOverlayProps) {
  const ovalVisualClass =
    ovalState === 'ready'
      ? 'border-[#86EFAC]/90 cam-oval-guide-ready'
      : ovalState === 'warn'
        ? 'border-[#F5D8A8]/85 cam-oval-guide-warn'
        : hasFaceDetected
          ? 'border-[#DAB9FF]/80 cam-oval-guide-detected'
          : 'border-white/55 cam-oval-guide-idle';

  const bracketColorClass =
    ovalState === 'ready'
      ? 'border-[#86EFAC] shadow-[0_0_10px_rgba(34,197,94,0.35)]'
      : ovalState === 'warn'
        ? 'border-[#FCD34D]/90 shadow-[0_0_8px_rgba(180,83,9,0.28)]'
        : 'border-[#DAB9FF] shadow-[0_0_10px_rgba(163,128,254,0.38)] cam-oval-bracket-detected';

  const tickColorClass =
    ovalState === 'ready'
      ? 'bg-[#86EFAC]/90'
      : ovalState === 'warn'
        ? 'bg-[#F5D8A8]/80'
        : hasFaceDetected
          ? 'bg-[#DAB9FF]/80 cam-oval-tick-detected'
          : 'bg-white/55 cam-oval-tick-idle';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Centered Oval Face Guide with Dark Translucent Plum Surround */}
      <div className="absolute inset-0 flex items-center justify-center pb-16 sm:pb-20 pt-2">
        <div className="relative flex flex-col items-center">
          {/* Subtle Face-Lock Indicator — synchronized strictly with existing 'ready' state */}
          {ovalState === 'ready' && (
            <div className="cam-lock-pop mb-2.5 px-3 py-1 rounded-full bg-[#160D29]/76 cam-oval-lock-badge backdrop-blur-md border border-[#86EFAC]/50 text-[#ECFDF5] inline-flex items-center gap-1.5 text-[11px] font-display font-semibold tracking-[0.02em] shadow-[0_6px_18px_-6px_rgba(0,0,0,0.5)]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#86EFAC]" strokeWidth={2.25} />
              <span>Wajah Terkunci</span>
            </div>
          )}

          <div
            className={`relative w-[min(68vw,320px,42dvh)] aspect-[3/4] rounded-[50%] border-[2px] cam-oval-guide-mask ${ovalVisualClass}`}
          >
            {/* Delicate cardinal focus ticks along the oval rim */}
            <span
              className={`absolute top-1.5 left-1/2 -translate-x-1/2 w-[1.5px] h-2 rounded-full transition-colors duration-200 ${tickColorClass}`}
            />
            <span
              className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 w-[1.5px] h-2 rounded-full transition-colors duration-200 ${tickColorClass}`}
            />
            <span
              className={`absolute left-1.5 top-1/2 -translate-y-1/2 h-[1.5px] w-2 rounded-full transition-colors duration-200 ${tickColorClass}`}
            />
            <span
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 h-[1.5px] w-2 rounded-full transition-colors duration-200 ${tickColorClass}`}
            />

            {/* Decorative slow horizontal scanning sweep clipped strictly inside the oval */}
            {showScanLine && (
              <div className="absolute inset-[3px] rounded-[50%] overflow-hidden">
                <div className="cam-oval-scanline-track">
                  <div
                    className={`cam-oval-scanline ${
                      ovalState === 'ready' ? 'cam-oval-scanline-ready' : ''
                    }`}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dynamic corner brackets tracking the actual detected BlazeFace bounding box */}
      {hasFaceDetected && trackedBox && (
        <div
          className="absolute cam-track-bracket opacity-100"
          style={{
            left: `${trackedBox.leftPct}%`,
            top: `${trackedBox.topPct}%`,
            width: `${trackedBox.widthPct}%`,
            height: `${trackedBox.heightPct}%`,
          }}
        >
          <span
            className={`absolute top-0 left-0 w-5 h-5 border-t-[2.5px] border-l-[2.5px] rounded-tl-[8px] transition-colors duration-150 ${bracketColorClass}`}
          />
          <span
            className={`absolute top-0 right-0 w-5 h-5 border-t-[2.5px] border-r-[2.5px] rounded-tr-[8px] transition-colors duration-150 ${bracketColorClass}`}
          />
          <span
            className={`absolute bottom-0 left-0 w-5 h-5 border-b-[2.5px] border-l-[2.5px] rounded-bl-[8px] transition-colors duration-150 ${bracketColorClass}`}
          />
          <span
            className={`absolute bottom-0 right-0 w-5 h-5 border-b-[2.5px] border-r-[2.5px] rounded-br-[8px] transition-colors duration-150 ${bracketColorClass}`}
          />
        </div>
      )}
    </div>
  );
}
