import { formatDateTimeWIB } from './date';
import { formatAccuracy } from './geo';
import type { GeoFix } from '../types/app';

const ZERO_COORD_EPSILON = 1e-6;
export const WATERMARK_ADDRESS_UNAVAILABLE = 'Alamat tidak tersedia';

export function buildAttendanceWatermarkLines(params: {
  mode: 'in' | 'out';
  staffName: string;
  address?: string | null;
  accuracyM?: number | null;
  capturedAtIso: string;
}): string[] {
  const phaseLabel = params.mode === 'out' ? 'PULANG' : 'MASUK';
  const cleanAddress = params.address?.trim() || WATERMARK_ADDRESS_UNAVAILABLE;
  return [
    `ABSEN: ${phaseLabel} · ${params.staffName || 'Staf'}`,
    `Waktu: ${formatDateTimeWIB(params.capturedAtIso)} · Akurasi: ${formatAccuracy(params.accuracyM ?? null)}`,
    `Lokasi: ${cleanAddress}`,
  ];
}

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

function wrapTextLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(/\s+/);
  const out: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      out.push(current);
      current = word;
    }
    if (out.length >= maxLines) break;
  }
  if (current && out.length < maxLines) {
    out.push(current);
  }
  return out;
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
  const maxTextWidth = Math.max(120, width - padX * 2);

  const renderedLines: Array<{ text: string; isPrimary: boolean }> = [];
  lines.forEach((rawLine, idx) => {
    const isPrimary = idx === 0;
    ctx.font = isPrimary
      ? `700 ${Math.round(fontSize * 1.05)}px system-ui, -apple-system, sans-serif`
      : `500 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const wrapped = idx === lines.length - 1 ? wrapTextLine(ctx, rawLine, maxTextWidth, 2) : [rawLine];
    wrapped.forEach((line) => renderedLines.push({ text: line, isPrimary }));
  });

  const bandHeight = renderedLines.length * lineHeight + padY * 2;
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

  renderedLines.forEach((entry, idx) => {
    ctx.font = entry.isPrimary
      ? `700 ${Math.round(fontSize * 1.05)}px system-ui, -apple-system, sans-serif`
      : `500 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = entry.isPrimary ? inkWhite : secondaryText;
    ctx.fillText(entry.text, padX, bandTop + padY + idx * lineHeight, maxTextWidth);
  });
}

export const ATTENDANCE_CAPTURE_MAX_DIM = 1920;
export const ATTENDANCE_JPEG_QUALITY = 0.92;
export const ATTENDANCE_PREVIEW_JPEG_QUALITY = 0.88;

export const ATTENDANCE_VIDEO_CONSTRAINTS_PRIMARY: MediaTrackConstraints = {
  facingMode: { ideal: 'user' },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

export const ATTENDANCE_VIDEO_CONSTRAINTS_FALLBACK: MediaTrackConstraints = {
  facingMode: { ideal: 'user' },
  width: { ideal: 1280 },
  height: { ideal: 960 },
};

export interface CameraTrackCapabilitiesSummary {
  width: number | null;
  height: number | null;
  frameRate: number | null;
  supportedFocusModes: string[];
  supportedExposureModes: string[];
  supportedWhiteBalanceModes: string[];
  focusModeApplied: boolean;
  exposureModeApplied: boolean;
  whiteBalanceModeApplied: boolean;
}

type ExtendedMediaTrackCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
};

type ExtendedMediaTrackSettings = MediaTrackSettings & {
  focusMode?: string;
  exposureMode?: string;
  whiteBalanceMode?: string;
};

type ExtendedConstraintSet = MediaTrackConstraintSet & {
  focusMode?: string;
  exposureMode?: string;
  whiteBalanceMode?: string;
};

export function computeOutputDimensions(
  srcW: number,
  srcH: number,
  maxDim = ATTENDANCE_CAPTURE_MAX_DIM,
): { width: number; height: number; scaled: boolean } {
  if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
    return { width: 0, height: 0, scaled: false };
  }
  const safeMax = Math.max(1, maxDim);
  const needsScale = srcW > safeMax || srcH > safeMax;
  if (!needsScale) {
    return { width: Math.round(srcW), height: Math.round(srcH), scaled: false };
  }
  const scale = safeMax / Math.max(srcW, srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
    scaled: true,
  };
}

export function validateEncodedImageBlob(
  blob: Blob | null | undefined,
  expectedMime = 'image/jpeg',
): blob is Blob {
  if (!blob) return false;
  if (!Number.isFinite(blob.size) || blob.size <= 0) return false;
  if (expectedMime && blob.type && blob.type !== expectedMime) return false;
  return true;
}

/**
 * Inspects browser-exposed capabilities/settings and applies continuous
 * autofocus, exposure, and white balance only when explicitly supported.
 * Never throws or restarts the stream on unsupported devices/drivers.
 */
export async function applyOptimalCameraTrackConstraints(
  track: MediaStreamTrack,
): Promise<CameraTrackCapabilitiesSummary> {
  const settings = (
    typeof track.getSettings === 'function' ? track.getSettings() : {}
  ) as ExtendedMediaTrackSettings;
  const capabilities = (
    typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}
  ) as ExtendedMediaTrackCapabilities;

  const supportedFocusModes = Array.isArray(capabilities.focusMode) ? capabilities.focusMode : [];
  const supportedExposureModes = Array.isArray(capabilities.exposureMode)
    ? capabilities.exposureMode
    : [];
  const supportedWhiteBalanceModes = Array.isArray(capabilities.whiteBalanceMode)
    ? capabilities.whiteBalanceMode
    : [];

  const desired: ExtendedConstraintSet = {};
  let wantFocus = false;
  let wantExposure = false;
  let wantWb = false;

  if (supportedFocusModes.includes('continuous') && settings.focusMode !== 'continuous') {
    desired.focusMode = 'continuous';
    wantFocus = true;
  }
  if (supportedExposureModes.includes('continuous') && settings.exposureMode !== 'continuous') {
    desired.exposureMode = 'continuous';
    wantExposure = true;
  }
  if (
    supportedWhiteBalanceModes.includes('continuous') &&
    settings.whiteBalanceMode !== 'continuous'
  ) {
    desired.whiteBalanceMode = 'continuous';
    wantWb = true;
  }

  let focusModeApplied = settings.focusMode === 'continuous';
  let exposureModeApplied = settings.exposureMode === 'continuous';
  let whiteBalanceModeApplied = settings.whiteBalanceMode === 'continuous';

  if ((wantFocus || wantExposure || wantWb) && typeof track.applyConstraints === 'function') {
    try {
      await track.applyConstraints({ advanced: [desired] });
      const updated = (
        typeof track.getSettings === 'function' ? track.getSettings() : {}
      ) as ExtendedMediaTrackSettings;
      if (wantFocus) focusModeApplied = updated.focusMode === 'continuous';
      if (wantExposure) exposureModeApplied = updated.exposureMode === 'continuous';
      if (wantWb) whiteBalanceModeApplied = updated.whiteBalanceMode === 'continuous';
    } catch {
      // Fallback: leave device-default AF/AE/AWB untouched without failing camera startup
      focusModeApplied = settings.focusMode === 'continuous';
      exposureModeApplied = settings.exposureMode === 'continuous';
      whiteBalanceModeApplied = settings.whiteBalanceMode === 'continuous';
    }
  }

  return {
    width: Number.isFinite(settings.width) ? (settings.width ?? null) : null,
    height: Number.isFinite(settings.height) ? (settings.height ?? null) : null,
    frameRate: Number.isFinite(settings.frameRate) ? (settings.frameRate ?? null) : null,
    supportedFocusModes,
    supportedExposureModes,
    supportedWhiteBalanceModes,
    focusModeApplied,
    exposureModeApplied,
    whiteBalanceModeApplied,
  };
}

export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore release errors on detached canvases
  }
}

export function captureVideoFrameCanvas(
  video: HTMLVideoElement,
  mirror: boolean,
  maxDim = ATTENDANCE_CAPTURE_MAX_DIM,
): HTMLCanvasElement | null {
  if (video.ended || video.readyState < 2) return null;
  const srcW = video.videoWidth || 0;
  const srcH = video.videoHeight || 0;
  const dims = computeOutputDimensions(srcW, srcH, maxDim);
  if (dims.width <= 0 || dims.height <= 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    releaseCanvasMemory(canvas);
    return null;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  try {
    if (mirror) {
      ctx.save();
      ctx.translate(dims.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, srcW, srcH, 0, 0, dims.width, dims.height);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, srcW, srcH, 0, 0, dims.width, dims.height);
    }
  } catch {
    releaseCanvasMemory(canvas);
    return null;
  }

  return canvas;
}

export async function stampWatermarkToJpegBlob(params: {
  sourceCanvas: HTMLCanvasElement;
  mode: 'in' | 'out';
  staffName: string;
  fix: GeoFix;
  address?: string | null;
  capturedAtIso?: string;
  quality?: number;
}): Promise<Blob | null> {
  if (params.sourceCanvas.width <= 0 || params.sourceCanvas.height <= 0) {
    return null;
  }

  const out = document.createElement('canvas');
  out.width = params.sourceCanvas.width;
  out.height = params.sourceCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) {
    releaseCanvasMemory(out);
    return null;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  try {
    ctx.drawImage(params.sourceCanvas, 0, 0);

    const stampIso = params.capturedAtIso || new Date().toISOString();
    const lines = buildAttendanceWatermarkLines({
      mode: params.mode,
      staffName: params.staffName,
      address: params.address,
      accuracyM: params.fix.accuracyM,
      capturedAtIso: stampIso,
    });
    drawAttendanceWatermarkLines(ctx, out.width, out.height, lines);

    const quality =
      typeof params.quality === 'number' && Number.isFinite(params.quality)
        ? Math.max(0.5, Math.min(0.98, params.quality))
        : ATTENDANCE_JPEG_QUALITY;

    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        out.toBlob((encoded) => resolve(encoded), 'image/jpeg', quality);
      } catch {
        resolve(null);
      }
    });

    return validateEncodedImageBlob(blob, 'image/jpeg') ? blob : null;
  } catch {
    return null;
  } finally {
    releaseCanvasMemory(out);
  }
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
