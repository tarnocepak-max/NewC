import { formatDateTimeWIB } from './date';
import { formatAccuracy, formatCoords } from './geo';
import type { GeoFix } from '../types/app';

const ZERO_COORD_EPSILON = 1e-6;

export function isValidAttendanceGeoFix(fix: GeoFix | null | undefined): fix is GeoFix {
  if (!fix) return false;
  if (typeof fix.lat !== 'number' || typeof fix.lng !== 'number') return false;
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
  if (fix.lat < -90 || fix.lat > 90 || fix.lng < -180 || fix.lng > 180) return false;
  if (Math.abs(fix.lat) < ZERO_COORD_EPSILON && Math.abs(fix.lng) < ZERO_COORD_EPSILON) {
    return false;
  }
  return true;
}

export function drawAttendanceWatermarkLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lines: string[],
): void {
  const fontSize = Math.max(14, Math.round(width * 0.022));
  const lineHeight = Math.round(fontSize * 1.45);
  const padX = Math.max(14, Math.round(width * 0.025));
  const padY = Math.max(12, Math.round(fontSize * 0.9));
  const bandHeight = lines.length * lineHeight + padY * 2;
  const bandTop = height - bandHeight;

  const styles = getComputedStyle(document.documentElement);
  const inkWhite = styles.getPropertyValue('--color-card').trim() || '#ffffff';
  const secondaryText = styles.getPropertyValue('--color-secondary').trim() || '#f5eeff';
  const deepBg = styles.getPropertyValue('--color-deep').trim() || '#160d29';

  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = deepBg;
  ctx.fillRect(0, bandTop, width, bandHeight);
  ctx.restore();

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

export function captureVideoFrameCanvas(
  video: HTMLVideoElement,
  mirror: boolean,
  maxDim = 1280,
): HTMLCanvasElement | null {
  const srcW = video.videoWidth || 0;
  const srcH = video.videoHeight || 0;
  if (srcW <= 0 || srcH <= 0) return null;

  const scale = srcW > maxDim || srcH > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
  const outW = Math.round(srcW * scale);
  const outH = Math.round(srcH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (mirror) {
    ctx.save();
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, outW, outH);
    ctx.restore();
  } else {
    ctx.drawImage(video, 0, 0, outW, outH);
  }

  return canvas;
}

export async function stampWatermarkToJpegBlob(params: {
  sourceCanvas: HTMLCanvasElement;
  mode: 'in' | 'out';
  staffName: string;
  fix: GeoFix;
  capturedAtIso?: string;
}): Promise<Blob | null> {
  const out = document.createElement('canvas');
  out.width = params.sourceCanvas.width;
  out.height = params.sourceCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(params.sourceCanvas, 0, 0);

  const stampIso = params.capturedAtIso || new Date().toISOString();
  const phaseLabel = params.mode === 'out' ? 'PULANG' : 'MASUK';
  const lines = [
    `ABSEN: ${phaseLabel} · ${params.staffName || 'Staf'}`,
    `Waktu: ${formatDateTimeWIB(stampIso)}`,
    `GPS: ${formatCoords(params.fix.lat, params.fix.lng)} · Akurasi: ${formatAccuracy(params.fix.accuracyM)}`,
  ];
  drawAttendanceWatermarkLines(ctx, out.width, out.height, lines);

  return new Promise<Blob | null>((resolve) => {
    out.toBlob(
      (blob) => resolve(blob),
      'image/jpeg',
      0.86,
    );
  });
}

export function computeFrameLuminance(
  video: HTMLVideoElement,
  sampleCanvas: HTMLCanvasElement,
): number {
  const w = sampleCanvas.width;
  const h = sampleCanvas.height;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w <= 0 || h <= 0) return 0;

  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  const pixels = w * h;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return pixels > 0 ? sum / pixels : 0;
}
