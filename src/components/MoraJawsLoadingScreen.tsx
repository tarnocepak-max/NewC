import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type MoraJawsLoadingVariant = 'session' | 'attendance';

export interface MoraJawsLoadingScreenProps {
  variant: MoraJawsLoadingVariant;
  statusText?: string;
  isOffline?: boolean;
  isTimeout?: boolean;
  error?: string | null;
  retrying?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  secondaryActionDisabled?: boolean;
}

const DEFAULT_STATUS_BY_VARIANT: Record<MoraJawsLoadingVariant, string> = {
  session: 'Memeriksa sesi pengguna...',
  attendance: 'Memeriksa absensi...',
};

const ARIA_LABEL_BY_VARIANT: Record<MoraJawsLoadingVariant, string> = {
  session: 'MoraJaws Memuat Sesi',
  attendance: 'MoraJaws Memuat Absensi',
};

const PROGRESS_LABEL_BY_VARIANT: Record<MoraJawsLoadingVariant, string> = {
  session: 'Memuat sesi MoraJaws',
  attendance: 'Memuat absensi MoraJaws',
};

export const OFFLINE_LOADING_MESSAGE =
  'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.';

export const TIMEOUT_LOADING_MESSAGE: Record<MoraJawsLoadingVariant, string> = {
  session: 'Pemeriksaan sesi membutuhkan waktu lebih lama dari biasanya. Periksa koneksi Anda.',
  attendance:
    'Pemeriksaan absensi membutuhkan waktu lebih lama dari biasanya. Periksa koneksi Anda.',
};

interface PulseBarSpec {
  heightClass: string;
  colorClass: string;
  delayMs: number;
  glow: string;
}

// 13 vertical capsule pulse bars matching Light Theme Cosmic Launch references
const PULSE_BARS: readonly PulseBarSpec[] = [
  { heightClass: 'h-4', colorClass: 'bg-[#7136C8]', delayMs: 0, glow: '0 0 8px rgba(113,54,200,0.32)' },
  { heightClass: 'h-6', colorClass: 'bg-[#006877]', delayMs: 110, glow: '0 0 8px rgba(0,104,119,0.32)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#870343]', delayMs: 220, glow: '0 0 10px rgba(135,3,67,0.30)' },
  { heightClass: 'h-5', colorClass: 'bg-[#171A2F]', delayMs: 330, glow: '0 0 8px rgba(23,26,47,0.25)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#006877]', delayMs: 440, glow: '0 0 10px rgba(0,104,119,0.38)' },
  { heightClass: 'h-7', colorClass: 'bg-[#5811AF]', delayMs: 550, glow: '0 0 10px rgba(88,17,175,0.35)' },
  { heightClass: 'h-10 md:h-12', colorClass: 'bg-[#171A2F]', delayMs: 660, glow: '0 0 12px rgba(23,26,47,0.30)' },
  { heightClass: 'h-7', colorClass: 'bg-[#006877]', delayMs: 770, glow: '0 0 10px rgba(0,104,119,0.35)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#870343]', delayMs: 880, glow: '0 0 10px rgba(135,3,67,0.32)' },
  { heightClass: 'h-5', colorClass: 'bg-[#171A2F]', delayMs: 990, glow: '0 0 8px rgba(23,26,47,0.25)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#006877]', delayMs: 1100, glow: '0 0 10px rgba(0,104,119,0.35)' },
  { heightClass: 'h-6', colorClass: 'bg-[#7136C8]', delayMs: 1210, glow: '0 0 8px rgba(113,54,200,0.32)' },
  { heightClass: 'h-4', colorClass: 'bg-[#5811AF]', delayMs: 1320, glow: '0 0 8px rgba(88,17,175,0.28)' },
];

const WORDMARK_W = 960;
const WORDMARK_H = 330;
const WORDMARK_Y = 190;
const WORDMARK_R = 15;

interface CachedWordmarkArt {
  art: HTMLCanvasElement;
  baseline: number;
  withFont: boolean;
}

let cachedWordmark: CachedWordmarkArt | null = null;

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function buildWordmarkArt(withFont: boolean): CachedWordmarkArt | null {
  if (cachedWordmark && (cachedWordmark.withFont || !withFont)) {
    return cachedWordmark;
  }

  const text = 'MoraJaws';
  const maskCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
  const mg = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mg) return null;

  const fontSpec = (size: number) => `800 ${size}px Montserrat, Poppins, sans-serif`;
  mg.font = fontSpec(100);
  const measured = mg.measureText(text).width || 600;
  const fontSize = (100 * 900) / measured;
  mg.font = fontSpec(fontSize);
  mg.textAlign = 'center';
  mg.fillStyle = '#fff';
  mg.fillText(text, WORDMARK_W / 2, WORDMARK_Y);

  const alphaData = mg.getImageData(0, 0, WORDMARK_W, WORDMARK_H).data;
  const total = WORDMARK_W * WORDMARK_H;
  const dist = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    dist[i] = alphaData[i * 4 + 3] > 127 ? 999 : 0;
  }

  const relax = (i: number, step: number) => {
    const a = dist[i - step] + 1;
    const b = dist[i - step * WORDMARK_W] + 1;
    const c = dist[i - step * WORDMARK_W - step] + 1.41;
    const d = dist[i - step * WORDMARK_W + step] + 1.41;
    dist[i] = Math.min(dist[i], a, b, c, d);
  };
  for (let i = WORDMARK_W + 1; i < total; i += 1) {
    relax(i, 1);
  }
  for (let i = total - WORDMARK_W - 2; i >= 0; i -= 1) {
    relax(i, -1);
  }

  const heightMap = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const q = 1 - Math.min(dist[i], WORDMARK_R) / WORDMARK_R;
    heightMap[i] = Math.sqrt(Math.max(0, 1 - q * q)) * WORDMARK_R;
  }

  for (let k = 0; k < 3; k += 1) {
    const copy = heightMap.slice();
    for (let i = WORDMARK_W + 1; i < total - WORDMARK_W - 1; i += 1) {
      heightMap[i] =
        (copy[i] * 2 + copy[i - 1] + copy[i + 1] + copy[i - WORDMARK_W] + copy[i + WORDMARK_W]) / 6;
    }
  }

  const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const mix = (p: readonly number[], q: readonly number[], t: number): [number, number, number] => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  const palette: ReadonlyArray<readonly [number, number, number]> = [
    [255, 120, 215], // Pink
    [196, 150, 255], // Lavender
    [120, 225, 245], // Cyan
    [120, 240, 205], // Mint
    [255, 224, 170], // Gold
  ];
  const samplePal = (t: number) => {
    const s = clamp01(t) * 3.999;
    const idx = s | 0;
    return mix(palette[idx], palette[idx + 1], s - idx);
  };

  const faceCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
  const fg = faceCanvas.getContext('2d');
  if (!fg) return null;
  const img = fg.createImageData(WORDMARK_W, WORDMARK_H);
  const topY = WORDMARK_Y - fontSize * 0.74;

  for (let y = 1; y < WORDMARK_H - 1; y += 1) {
    for (let x = 1; x < WORDMARK_W - 1; x += 1) {
      const i = y * WORDMARK_W + x;
      const alpha = alphaData[i * 4 + 3];
      if (!alpha) continue;

      let nx = (heightMap[i - 1] - heightMap[i + 1]) * 0.7;
      let ny = (heightMap[i - WORDMARK_W] - heightMap[i + WORDMARK_W]) * 0.7;
      const len = Math.hypot(nx, ny, 1);
      nx /= len;
      ny /= len;
      const nz = 1 / len;

      const t = (y - topY) / (fontSize * 0.76) + ny * 0.45 + nx * 0.12;
      const u = x / WORDMARK_W;
      const warpedX = x + nx * 55;
      const horizon =
        0.55 +
        0.07 * Math.sin(warpedX * 0.047) +
        0.045 * Math.sin(warpedX * 0.131 + 2) +
        0.025 * Math.sin(warpedX * 0.37);

      let color =
        t < horizon
          ? mix([250, 246, 255], samplePal(u + nx * 0.25), clamp01((t / horizon) * 1.15))
          : mix(
              [14, 16, 34],
              mix([40, 105, 125], samplePal(u), 0.3),
              clamp01((t - horizon - 0.08) * 1.7),
            );

      color = mix(
        color,
        samplePal(0.5 + 0.5 * Math.sin(Math.atan2(ny, nx) * 2 + u * 7)),
        clamp01((1 - nz) * 0.95),
      );
      if (dist[i] < 2.2) {
        color = mix(color, [238, 232, 255], 0.65);
      }
      const spec = Math.pow(clamp01(-nx * 0.45 - ny * 0.65 + nz * 0.61), 28);
      color = mix(color, [255, 255, 255], spec);

      img.data[i * 4] = color[0];
      img.data[i * 4 + 1] = color[1];
      img.data[i * 4 + 2] = color[2];
      img.data[i * 4 + 3] = alpha;
    }
  }
  fg.putImageData(img, 0, 0);

  const artCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
  const ag = artCanvas.getContext('2d');
  const sideCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
  const sg = sideCanvas.getContext('2d');
  if (!ag || !sg) return null;

  sg.drawImage(maskCanvas, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = '#3b2a66';
  sg.fillRect(0, 0, WORDMARK_W, WORDMARK_H);

  for (let k = 9; k > 0; k -= 1) {
    ag.drawImage(sideCanvas, k * 0.5, k * 0.8);
  }
  ag.drawImage(faceCanvas, 0, 0);

  cachedWordmark = {
    art: artCanvas,
    baseline: WORDMARK_Y + fontSize * 0.24,
    withFont,
  };
  return cachedWordmark;
}

export function resolveLoadingStatusCopy(params: {
  variant: MoraJawsLoadingVariant;
  statusText?: string;
  isOffline?: boolean;
  isTimeout?: boolean;
  error?: string | null;
}): string {
  const { variant, statusText, isOffline, isTimeout, error } = params;
  if (error) return error;
  if (isOffline) return OFFLINE_LOADING_MESSAGE;
  if (isTimeout) return TIMEOUT_LOADING_MESSAGE[variant];
  return statusText?.trim() || DEFAULT_STATUS_BY_VARIANT[variant];
}

function MoraJawsRocketMark({ uid }: { uid: string }) {
  const orbitId = `${uid}-orbit`;
  const flameId = `${uid}-flame`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      fill="none"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={orbitId} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#F5B8FF" />
          <stop offset="0.5" stopColor="#7136C8" />
          <stop offset="1" stopColor="#6EE7FF" />
        </linearGradient>
        <linearGradient id={flameId} x1="1" y1="0" x2="0" y2="1">
          <stop stopColor="#FFF6D6" />
          <stop offset="0.4" stopColor="#FFAE52" />
          <stop offset="1" stopColor="#FF6B9E" />
        </linearGradient>
      </defs>
      <path
        d="M16 70C9 60 19 42 40 31 56 23 73 20 82 26"
        stroke={`url(#${orbitId})`}
        strokeWidth="2.1"
      />
      <path
        d="M36.5 55.5C30 57 22 63 14.5 79.5 29 73 37.5 64 40 59Z"
        fill={`url(#${flameId})`}
      />
      <g transform="rotate(45 48 48)">
        <path d="M39 51 28 63q-.5 5 4 4l8-7ZM57 51l11 12q.5 5-4 4l-8-7Z" fill="#7136C8" />
        <path
          d="M48 16C39.5 25 37 39 38.5 56.5q.5 4.5 6 4.5h7q5.5 0 6-4.5C59 39 56.5 25 48 16Z"
          fill="#F2ECFF"
        />
        <path d="M48 16q-5 5-7.3 13.5 7.3-3 14.6 0Q53 21 48 16Z" fill="#8B5CF6" />
        <circle cx="48" cy="40.5" r="6" fill="#4B2FB8" stroke="#C9EEFF" />
      </g>
      <path
        d="M82 26c9 7 1 25-21 37S18 78 13 71q-3-4 3-11"
        stroke={`url(#${orbitId})`}
        strokeWidth="2.6"
      />
    </svg>
  );
}

export function MoraJawsLoadingScreen({
  variant,
  statusText,
  isOffline = false,
  isTimeout = false,
  error = null,
  retrying = false,
  onRetry,
  retryLabel = 'Coba Lagi',
  secondaryActionLabel,
  onSecondaryAction,
  secondaryActionDisabled = false,
}: MoraJawsLoadingScreenProps) {
  const reactUid = useId();
  const safeUid = useMemo(() => `mj-${reactUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [reactUid]);

  const cosmicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wordmarkCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [artworkFailed, setArtworkFailed] = useState(false);
  const [wordmarkFallback, setWordmarkFallback] = useState(false);
  const [isPaused, setIsPaused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  const effectiveStatus = resolveLoadingStatusCopy({
    variant,
    statusText,
    isOffline,
    isTimeout,
    error,
  });

  // 350ms status fade synchronized with CSS transition
  const [displayedStatus, setDisplayedStatus] = useState(effectiveStatus);
  const [statusVisible, setStatusVisible] = useState(true);

  useEffect(() => {
    if (effectiveStatus === displayedStatus) return;
    if (reducedMotion) {
      setDisplayedStatus(effectiveStatus);
      setStatusVisible(true);
      return;
    }
    setStatusVisible(false);
    const swapTimer = window.setTimeout(() => {
      setDisplayedStatus(effectiveStatus);
      setStatusVisible(true);
    }, 180);
    return () => window.clearTimeout(swapTimer);
  }, [displayedStatus, effectiveStatus, reducedMotion]);

  // Listen dynamically to prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // Layer 2: Light Theme Live Wallpaper Canvas (motes, pastel aurora, dark rocket silhouette, water ripples)
  useEffect(() => {
    const canvas = cosmicCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let disposed = false;
    let rafId: number | null = null;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let hidden = document.hidden;

    const buildParticles = (vw: number) => {
      const desktop = vw >= 768;
      const moteCount = desktop ? 44 : 34;
      const rippleCount = desktop ? 18 : 14;
      const createRng = (seedInit: number) => {
        let a = seedInit >>> 0;
        return () => {
          a |= 0;
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };

      const moteRng = createRng(0x4d4a2026);
      const motes = Array.from({ length: moteCount }, () => {
        const r1 = moteRng();
        const r2 = moteRng();
        const r3 = moteRng();
        const r4 = moteRng();
        return {
          x: r1,
          y: r2 * (desktop ? 0.64 : 0.65),
          r: 1.0 + r3 * (desktop ? 2.2 : 2.0),
          phase: r4 * Math.PI * 2,
          speed: 0.0007 + r3 * 0.0012,
        };
      });

      const rippleRng = createRng(0x9f3b71c5);
      const ripples = Array.from({ length: rippleCount }, (_, i) => {
        const rx = rippleRng();
        const rl = rippleRng();
        const rp = rippleRng();
        return {
          yFrac: (desktop ? 0.85 : 0.84) + (i / rippleCount) * (desktop ? 0.13 : 0.14),
          xFrac: (desktop ? 0.18 : 0.2) + rx * (desktop ? 0.64 : 0.6),
          len: (desktop ? 45 : 30) + rl * (desktop ? 110 : 70),
          phase: rp * Math.PI * 2,
          hue:
            i % 3 === 0
              ? 'rgba(255, 255, 255, 0.45)'
              : i % 3 === 1
                ? 'rgba(113, 54, 200, 0.18)'
                : 'rgba(255, 174, 82, 0.25)',
        };
      });

      return { motes, ripples, desktop };
    };

    let scene = buildParticles(window.innerWidth);

    const drawFrame = (now: number) => {
      if (disposed || width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      // A. Soft luminous daylight motes
      for (const mt of scene.motes) {
        const alpha = reducedMotion
          ? 0.48
          : 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(now * mt.speed + mt.phase));
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mt.x * width, mt.y * height, mt.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // B. Slow drifting pastel nebula & oil-cyan aurora glow
      const nebX = width * (0.5 + (reducedMotion ? 0 : (scene.desktop ? 0.07 : 0.08) * Math.sin(now * 0.00018)));
      const nebY = height * (0.28 + (reducedMotion ? 0 : 0.03 * Math.cos(now * 0.00022)));
      const nebGrad = ctx.createRadialGradient(
        nebX,
        nebY,
        scene.desktop ? 20 : 10,
        nebX,
        nebY,
        width * (scene.desktop ? 0.42 : 0.55),
      );
      nebGrad.addColorStop(0, 'rgba(245, 184, 255, 0.22)');
      nebGrad.addColorStop(0.5, 'rgba(110, 231, 255, 0.14)');
      nebGrad.addColorStop(1, 'rgba(251, 248, 255, 0)');
      ctx.fillStyle = nebGrad;
      ctx.fillRect(0, 0, width, height * 0.72);

      // C. Smooth upward rocket launch trajectory (12s seamless loop)
      const cycle = reducedMotion ? 0.58 : (now % 12000) / 12000;
      const rx = width * ((scene.desktop ? 0.78 : 0.76) - cycle * (scene.desktop ? 0.08 : 0.1));
      const ry = height * ((scene.desktop ? 0.72 : 0.73) - cycle * (scene.desktop ? 0.54 : 0.56));
      const rocketAlpha = cycle < 0.1 ? cycle / 0.1 : cycle > 0.85 ? (1 - cycle) / 0.15 : 1;

      if (rocketAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = rocketAlpha * 0.92;

        const trailGrad = ctx.createLinearGradient(
          rx,
          ry,
          rx + (scene.desktop ? 30 : 26),
          ry + (scene.desktop ? 155 : 135),
        );
        trailGrad.addColorStop(0, 'rgba(255, 174, 82, 0.92)');
        trailGrad.addColorStop(0.32, 'rgba(255, 107, 158, 0.62)');
        trailGrad.addColorStop(0.68, 'rgba(113, 54, 200, 0.26)');
        trailGrad.addColorStop(1, 'rgba(251, 248, 255, 0)');
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = scene.desktop ? 5 : 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rx, ry + (scene.desktop ? 7 : 6));
        ctx.lineTo(rx + (scene.desktop ? 26 : 22), ry + (scene.desktop ? 148 : 128));
        ctx.stroke();

        const bloomRadius = scene.desktop ? 30 : 26;
        const bloom = ctx.createRadialGradient(
          rx,
          ry + (scene.desktop ? 5 : 4),
          scene.desktop ? 2 : 1,
          rx,
          ry + (scene.desktop ? 5 : 4),
          bloomRadius,
        );
        bloom.addColorStop(0, 'rgba(255, 214, 158, 0.72)');
        bloom.addColorStop(0.45, 'rgba(255, 107, 158, 0.24)');
        bloom.addColorStop(1, 'rgba(251, 248, 255, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(rx, ry + (scene.desktop ? 5 : 4), bloomRadius, 0, Math.PI * 2);
        ctx.fill();

        // Dark violet silhouette for crisp contrast against the bright Cosmic Dawn sky
        ctx.translate(rx, ry);
        ctx.rotate(-0.17);
        ctx.fillStyle = '#2D1B5E';
        ctx.beginPath();
        ctx.moveTo(0, scene.desktop ? -12 : -10);
        ctx.quadraticCurveTo(scene.desktop ? 4.5 : 4, -2, scene.desktop ? 3.5 : 3, scene.desktop ? 8 : 7);
        ctx.lineTo(scene.desktop ? -3.5 : -3, scene.desktop ? 8 : 7);
        ctx.quadraticCurveTo(scene.desktop ? -4.5 : -4, -2, 0, scene.desktop ? -12 : -10);
        ctx.fill();
        ctx.restore();
      }

      // D. Reflective horizontal water ripples
      for (const rp of scene.ripples) {
        const shift = reducedMotion
          ? 0
          : Math.sin(now * 0.0012 + rp.phase) * (scene.desktop ? 18 : 14);
        const rxPos = rp.xFrac * width + shift;
        const ryPos = rp.yFrac * height;
        ctx.strokeStyle = rp.hue;
        ctx.lineWidth = scene.desktop ? 1.6 : 1.5;
        ctx.beginPath();
        ctx.moveTo(rxPos - rp.len * 0.5, ryPos);
        ctx.lineTo(rxPos + rp.len * 0.5, ryPos);
        ctx.stroke();
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (disposed || hidden || reducedMotion) {
        rafId = null;
        return;
      }
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || hidden || reducedMotion || rafId !== null) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene = buildParticles(width);
      drawFrame(performance.now());
    };

    const handleVisibility = () => {
      hidden = document.hidden;
      setIsPaused(hidden);
      if (hidden) {
        stopLoop();
      } else {
        drawFrame(performance.now());
        startLoop();
      }
    };

    handleResize();
    startLoop();
    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      stopLoop();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [reducedMotion]);

  // 3D Oil Slick Canvas Wordmark: distance-field bevel rasterized once, shimmer animated cleanly
  useEffect(() => {
    const outCanvas = wordmarkCanvasRef.current;
    if (!outCanvas) return;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      setWordmarkFallback(true);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let hidden = document.hidden;
    let artData: CachedWordmarkArt | null = null;
    const shimmerCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
    const shimmerCtx = shimmerCanvas.getContext('2d');
    if (!shimmerCtx) {
      setWordmarkFallback(true);
      return;
    }

    const drawWordmarkFrame = (now: number) => {
      if (cancelled || !artData) return;
      const { art, baseline } = artData;

      shimmerCtx.globalCompositeOperation = 'copy';
      shimmerCtx.drawImage(art, 0, 0);
      if (!reducedMotion) {
        const sweepX = ((now / 5200) % 1) * WORDMARK_W * 1.8 - WORDMARK_W * 0.4;
        const grad = shimmerCtx.createLinearGradient(sweepX, 0, sweepX + 150, 60);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        shimmerCtx.globalCompositeOperation = 'source-atop';
        shimmerCtx.fillStyle = grad;
        shimmerCtx.fillRect(0, 0, WORDMARK_W, WORDMARK_H);
      }

      outCtx.clearRect(0, 0, WORDMARK_W, WORDMARK_H);
      outCtx.save();
      outCtx.translate(0, 2 * baseline);
      outCtx.scale(1, -1);
      // Light Theme subtle mirror reflection alpha (0.24)
      outCtx.globalAlpha = 0.24;
      outCtx.filter = 'blur(3px)';
      outCtx.drawImage(shimmerCanvas, 0, 0);
      outCtx.restore();

      const maskGrad = outCtx.createLinearGradient(0, baseline, 0, WORDMARK_H);
      maskGrad.addColorStop(0, '#000');
      maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
      outCtx.globalCompositeOperation = 'destination-in';
      outCtx.fillStyle = maskGrad;
      outCtx.fillRect(0, 0, WORDMARK_W, WORDMARK_H);

      outCtx.globalCompositeOperation = 'source-over';
      outCtx.drawImage(shimmerCanvas, 0, 0);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (cancelled || hidden || reducedMotion || !artData) {
        rafId = null;
        return;
      }
      drawWordmarkFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (cancelled || hidden || reducedMotion || !artData || rafId !== null) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      hidden = document.hidden;
      if (hidden) {
        stopLoop();
      } else if (artData) {
        drawWordmarkFrame(performance.now());
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    const init = async () => {
      let fontReady = false;
      try {
        if (typeof document.fonts?.load === 'function') {
          const loaded = await document.fonts.load('800 100px Montserrat', 'MoraJaws');
          fontReady = Array.isArray(loaded) && loaded.length > 0;
        }
      } catch {
        fontReady = false;
      }
      if (cancelled) return;

      artData = buildWordmarkArt(fontReady);
      if (cancelled) return;
      if (!artData) {
        setWordmarkFallback(true);
        return;
      }

      setWordmarkFallback(false);
      drawWordmarkFrame(0);
      startLoop();
    };

    void init();

    return () => {
      cancelled = true;
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [reducedMotion]);

  const showRetryAction = Boolean(onRetry && (error || isTimeout || isOffline));
  const stopBars = Boolean(error || isOffline || isPaused || reducedMotion);

  return (
    <main
      className={`mj-cosmic-root relative min-h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-center mj-cosmic-safe-frame${
        isPaused ? ' mj-cosmic-paused' : ''
      }`}
      data-loading-variant={variant}
    >
      {/* Layer 0: Graceful CSS Cosmic Dawn Fallback + Self-Hosted Local Artwork */}
      <div aria-hidden="true" className="mj-cosmic-base-sky pointer-events-none fixed inset-0" />
      {!artworkFailed && (
        <picture aria-hidden="true" className="pointer-events-none select-none fixed inset-0 block w-full h-full">
          <source media="(min-width: 768px)" srcSet="/brand/cosmic-launch/desktop.webp" type="image/webp" />
          <source media="(min-width: 768px)" srcSet="/brand/cosmic-launch/desktop.jpg" type="image/jpeg" />
          <source srcSet="/brand/cosmic-launch/mobile.webp" type="image/webp" />
          <img
            src="/brand/cosmic-launch/mobile.jpg"
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            onError={() => setArtworkFailed(true)}
            className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-center"
          />
        </picture>
      )}

      {/* Layer 1: Soft Pearlescent Atmospheric Scrim for Crisp Typography */}
      <div aria-hidden="true" className="mj-cosmic-scrim pointer-events-none fixed inset-0" />

      {/* Layer 2: Live Wallpaper Canvas (Light Motes, Pastel Aurora, Rocket Launch, Water Ripples) */}
      <canvas
        ref={cosmicCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full"
      />

      {/* Layer 3: Soft Volumetric Daylight Solar Spotlight */}
      <div aria-hidden="true" className="mj-solar-rays pointer-events-none fixed inset-0" />

      {/* Layer 4: Minimal Frameless Brand Lockup + Real Status + 13 Pulse Bars */}
      <section
        aria-label={ARIA_LABEL_BY_VARIANT[variant]}
        className="relative z-10 flex flex-col items-center justify-center w-full max-w-sm md:max-w-xl text-center"
      >
        <div className="flex items-center justify-center gap-2 md:gap-4 w-full px-2 md:px-0">
          <div className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 lg:w-20 lg:h-20 -translate-y-[18%] drop-shadow-[0_4px_14px_rgba(88,17,175,0.28)] md:drop-shadow-[0_6px_18px_rgba(88,17,175,0.28)]">
            <MoraJawsRocketMark uid={safeUid} />
          </div>

          <h1
            aria-label="MoraJaws"
            data-component-id="typography-display"
            data-component-type="typography"
            data-component-variant="display"
            data-design-text-token="display-lg"
            className="m-0 w-[228px] min-[390px]:w-[240px] sm:w-[270px] md:w-[340px] lg:w-[380px] aspect-[960/330] shrink-0 leading-none flex items-center justify-center"
          >
            {wordmarkFallback ? (
              <span className="mj-cosmic-wordmark-fallback">MoraJaws</span>
            ) : (
              <>
                <span className="sr-only">MoraJaws</span>
                <canvas
                  ref={wordmarkCanvasRef}
                  width={WORDMARK_W}
                  height={WORDMARK_H}
                  aria-hidden="true"
                  className="w-full h-auto block"
                />
              </>
            )}
          </h1>
        </div>

        <p
          aria-live="polite"
          data-component-id="typography-body"
          data-component-type="typography"
          data-component-variant="body"
          data-design-text-token="body-md"
          className="mj-cosmic-status mt-4 mb-6 max-w-md px-2 text-pretty"
          style={{ opacity: statusVisible ? 1 : 0 }}
        >
          {displayedStatus}
        </p>

        {/* Sole Primary Loading Indicator: 13 vertical capsule pulse bars */}
        {!error && (
          <div
            role="progressbar"
            aria-label={PROGRESS_LABEL_BY_VARIANT[variant]}
            data-component-id="loading-pulse-bars"
            data-component-type="loading"
            data-component-variant="pulse-bars"
            data-testid="mj-pulse-bars"
            className="flex items-center justify-center gap-1 h-10 md:h-12"
          >
            {PULSE_BARS.map((bar, idx) => (
              <span
                key={idx}
                className={`mj-pulse-bar w-1 rounded-full ${bar.heightClass} ${bar.colorClass}${
                  stopBars ? ' mj-pulse-bar-stopped' : ''
                }`}
                style={{
                  animationDelay: `${bar.delayMs}ms`,
                  boxShadow: bar.glow,
                }}
              />
            ))}
          </div>
        )}

        {/* Frameless retry controls shown strictly on error, offline, or 15s timeout */}
        {showRetryAction && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="min-h-[44px] px-5 rounded-full bg-[#5811AF] text-white hover:bg-[#7136C8] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-bold tracking-[0.02em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5811AF]"
            >
              {retrying ? 'Mencoba lagi...' : retryLabel}
            </button>
            {secondaryActionLabel && onSecondaryAction && (
              <button
                type="button"
                onClick={onSecondaryAction}
                disabled={secondaryActionDisabled}
                className="min-h-[44px] px-4 rounded-full border border-[#7C7485]/70 bg-[#FBF8FF]/70 text-[#171A2F] hover:border-[#5811AF] hover:bg-[#E9DFF2]/80 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5811AF]"
              >
                {secondaryActionLabel}
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
