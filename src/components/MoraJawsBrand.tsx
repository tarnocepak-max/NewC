import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type MoraJawsBrandVariant = 'stacked' | 'horizontal';
export type MoraJawsBrandSize = 'loading' | 'login' | 'gate' | 'header' | 'sidebar';
export type MoraJawsBrandTone = 'light' | 'dark';

export interface MoraJawsBrandProps {
  /** Layout orientation matching demo-branding-morajaws.html */
  variant: MoraJawsBrandVariant;
  /** Preset scale aligned with loading, login, gate, header, and sidebar */
  size?: MoraJawsBrandSize;
  /** Surface behind the logo for crisp contrast in light and dark themes */
  tone?: MoraJawsBrandTone;
  /** Show blurred floor reflection under the wordmark (off by default on horizontal/header) */
  reflection?: boolean;
  /** Animate the specular shimmer sweep across the cached wordmark (off by default on horizontal/header) */
  animated?: boolean;
  /** Render wordmark wrapper as semantic <h1> (for primary loading/login screens) */
  asHeading?: boolean;
  /** Optional subtitle displayed below the wordmark in compact sidebar layouts */
  subtitle?: string;
  /** Optional extra CSS class on the outer brand wrapper */
  className?: string;
  /** Optional extra CSS class on the rocket wrapper */
  rocketClassName?: string;
  /** Accessible label for assistive tech (default: "MoraJaws") */
  ariaLabel?: string;
  /** Hide the wordmark visually on extra-small screens while keeping the rocket mark */
  hideTextOnXs?: boolean;
  /** Optional data-* attributes forwarded to the wordmark element */
  wordmarkDataAttrs?: Record<string, string>;
}

const BRAND_TEXT = 'MoraJaws';
const WORDMARK_W = 960;
const WORDMARK_H = 330;
const WORDMARK_Y = 190;
const WORDMARK_R = 15;
// Compact crop bounds (no floor reflection) for small headers & sidebars
const COMPACT_SRC_Y = 44;
const COMPACT_H = 186;

interface CachedWordmarkArt {
  art: HTMLCanvasElement;
  baseline: number;
  withFont: boolean;
}

let cachedWordmark: CachedWordmarkArt | null = null;

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Renders the 3D oil-slick "MoraJaws" wordmark once into an offscreen canvas
 * and caches it across mounts and variants. Upgrades the cache once if
 * Montserrat finishes loading after an initial fallback render.
 */
function buildWordmarkArt(withFont: boolean): CachedWordmarkArt | null {
  if (cachedWordmark && (cachedWordmark.withFont || !withFont)) {
    return cachedWordmark;
  }

  const maskCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
  const mg = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mg) return null;

  const fontSpec = (size: number) => `800 ${size}px Montserrat, Poppins, sans-serif`;
  mg.font = fontSpec(100);
  const measured = mg.measureText(BRAND_TEXT).width || 600;
  const fontSize = (100 * 900) / measured;
  mg.font = fontSpec(fontSize);
  mg.textAlign = 'center';
  mg.fillStyle = '#fff';
  mg.fillText(BRAND_TEXT, WORDMARK_W / 2, WORDMARK_Y);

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
    [255, 120, 215],
    [196, 150, 255],
    [120, 225, 245],
    [120, 240, 205],
    [255, 224, 170],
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

/** Exact rocket logo mark extracted from demo-branding-morajaws.html with unique gradient IDs. */
function MoraJawsDemoRocket({ uid, className = '' }: { uid: string; className?: string }) {
  const orbitId = `${uid}-orbit`;
  const flameId = `${uid}-flame`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className={`w-full h-full block ${className}`.trim()}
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

const ROCKET_SIZE_CLASSES: Record<MoraJawsBrandSize, string> = {
  loading: 'w-[76px] h-[76px] md:w-[88px] md:h-[88px]',
  login: 'w-[56px] h-[56px]',
  gate: 'w-[44px] h-[44px]',
  header: 'w-[30px] h-[30px] sm:w-[34px] sm:h-[34px]',
  sidebar: 'w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] lg:w-[30px] lg:h-[30px]',
};

const WORDMARK_SIZE_CLASSES: Record<MoraJawsBrandSize, string> = {
  loading: 'w-[min(88vw,340px)] md:w-[380px]',
  login: 'w-[min(76%,268px)]',
  gate: 'w-[180px]',
  header: 'w-[112px] sm:w-[126px]',
  sidebar: 'w-full max-w-[120px] min-w-0',
};

export function MoraJawsBrand({
  variant,
  size,
  tone = 'light',
  reflection,
  animated,
  asHeading = false,
  subtitle,
  className = '',
  rocketClassName = '',
  ariaLabel = BRAND_TEXT,
  hideTextOnXs = false,
  wordmarkDataAttrs,
}: MoraJawsBrandProps) {
  const isStacked = variant === 'stacked';
  const resolvedSize: MoraJawsBrandSize = size ?? (isStacked ? 'loading' : 'header');
  const showReflection = reflection ?? isStacked;
  const shouldAnimate = animated ?? isStacked;
  const isDarkTone = tone === 'dark';

  const reactUid = useId();
  const safeUid = useMemo(() => `mj-brand-${reactUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [reactUid]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toneRef = useRef(isDarkTone);
  const redrawRef = useRef<(() => void) | null>(null);
  toneRef.current = isDarkTone;

  const [wordmarkFallback, setWordmarkFallback] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  // Respect dynamic prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // Re-composite reflection opacity immediately if tone changes
  useEffect(() => {
    redrawRef.current?.();
  }, [isDarkTone]);

  // Draw cached oil-slick wordmark; animate ONLY sheen sweep when enabled
  useEffect(() => {
    const outCanvas = canvasRef.current;
    if (!outCanvas) return;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      setWordmarkFallback(true);
      return;
    }

    const canvasHeight = showReflection ? WORDMARK_H : COMPACT_H;
    const animateLoop = shouldAnimate && !reducedMotion;

    let cancelled = false;
    let rafId: number | null = null;
    let hidden = typeof document !== 'undefined' ? document.hidden : false;
    let artData: CachedWordmarkArt | null = null;
    let shimmerCanvas: HTMLCanvasElement | null = null;
    let shimmerCtx: CanvasRenderingContext2D | null = null;

    if (animateLoop) {
      shimmerCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
      shimmerCtx = shimmerCanvas.getContext('2d');
    }

    const drawFrame = (now: number) => {
      if (cancelled || !artData) return;
      const { art, baseline } = artData;

      outCtx.clearRect(0, 0, WORDMARK_W, canvasHeight);

      if (!showReflection) {
        // Static compact crop for small headers & sidebars (no floor reflection)
        outCtx.globalCompositeOperation = 'source-over';
        outCtx.drawImage(
          art,
          0,
          COMPACT_SRC_Y,
          WORDMARK_W,
          COMPACT_H,
          0,
          0,
          WORDMARK_W,
          COMPACT_H,
        );
        return;
      }

      let source: HTMLCanvasElement = art;
      if (animateLoop && shimmerCanvas && shimmerCtx) {
        shimmerCtx.globalCompositeOperation = 'copy';
        shimmerCtx.drawImage(art, 0, 0);
        const sweepX = ((now / 5200) % 1) * WORDMARK_W * 1.8 - WORDMARK_W * 0.4;
        const grad = shimmerCtx.createLinearGradient(sweepX, 0, sweepX + 150, 60);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        shimmerCtx.globalCompositeOperation = 'source-atop';
        shimmerCtx.fillStyle = grad;
        shimmerCtx.fillRect(0, 0, WORDMARK_W, WORDMARK_H);
        source = shimmerCanvas;
      }

      // Mirror floor reflection
      outCtx.save();
      outCtx.translate(0, 2 * baseline);
      outCtx.scale(1, -1);
      outCtx.globalAlpha = toneRef.current ? 0.42 : 0.24;
      outCtx.filter = 'blur(3px)';
      outCtx.drawImage(source, 0, 0);
      outCtx.restore();

      const maskGrad = outCtx.createLinearGradient(0, baseline, 0, WORDMARK_H - 16);
      maskGrad.addColorStop(0, '#000');
      maskGrad.addColorStop(0.85, 'rgba(0,0,0,0.08)');
      maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
      outCtx.globalCompositeOperation = 'destination-in';
      outCtx.fillStyle = maskGrad;
      outCtx.fillRect(0, 0, WORDMARK_W, WORDMARK_H);

      outCtx.globalCompositeOperation = 'source-over';
      outCtx.drawImage(source, 0, 0);
    };

    redrawRef.current = () => {
      drawFrame(typeof performance !== 'undefined' ? performance.now() : 0);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (cancelled || hidden || !animateLoop || !artData) {
        rafId = null;
        return;
      }
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (cancelled || hidden || !animateLoop || !artData || rafId !== null) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      hidden = document.hidden;
      if (hidden) {
        stopLoop();
      } else if (artData) {
        drawFrame(performance.now());
        startLoop();
      }
    };

    if (animateLoop) {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    const init = async () => {
      let fontReady = false;
      try {
        if (typeof document !== 'undefined' && typeof document.fonts?.load === 'function') {
          const loaded = await document.fonts.load('800 100px Montserrat', BRAND_TEXT);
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
      drawFrame(0);
      startLoop();
    };

    void init();

    return () => {
      cancelled = true;
      redrawRef.current = null;
      stopLoop();
      if (animateLoop) {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [reducedMotion, shouldAnimate, showReflection]);

  const canvasHeight = showReflection ? WORDMARK_H : COMPACT_H;
  const aspectClass = showReflection ? 'aspect-[960/330]' : 'aspect-[960/186]';

  // Ensure crisp legibility of the pastel upper bevel on light surfaces
  const wordmarkFilterClass = isDarkTone
    ? 'drop-shadow-[0_4px_18px_rgba(113,54,200,0.28)]'
    : 'drop-shadow-[0_1px_1.5px_rgba(38,18,78,0.52)]';

  const rocketFilterClass = isDarkTone
    ? 'drop-shadow-[0_4px_14px_rgba(163,128,254,0.34)]'
    : 'drop-shadow-[0_2px_6px_rgba(59,42,102,0.26)]';

  const fallbackClass = isDarkTone
    ? 'text-[#f2ecff] font-extrabold tracking-[-0.02em]'
    : 'text-[#3b2a66] font-extrabold tracking-[-0.02em]';

  const isSidebar = resolvedSize === 'sidebar';
  const wordmarkInner = wordmarkFallback ? (
    <span
      className={`${
        resolvedSize === 'loading'
          ? 'mj-cosmic-wordmark-fallback'
          : `${fallbackClass} ${
              isStacked
                ? 'text-[clamp(24px,6vw,34px)]'
                : isSidebar
                  ? 'text-[clamp(11px,3.2vw,15px)] truncate'
                  : 'text-[16px] sm:text-[18px]'
            } leading-none`
      }`}
    >
      {BRAND_TEXT}
    </span>
  ) : (
    <>
      <span className="sr-only">{ariaLabel}</span>
      <canvas
        ref={canvasRef}
        width={WORDMARK_W}
        height={canvasHeight}
        aria-hidden="true"
        className={`w-full max-w-full h-auto block ${wordmarkFilterClass}`}
      />
    </>
  );

  const wordmarkClasses = isSidebar
    ? `m-0 ${WORDMARK_SIZE_CLASSES[resolvedSize]} ${aspectClass} flex-1 min-w-0 leading-none flex items-center justify-start`
    : `m-0 ${WORDMARK_SIZE_CLASSES[resolvedSize]} ${aspectClass} shrink-0 leading-none flex items-center justify-center${
        isStacked ? (resolvedSize === 'login' ? ' -mt-3' : ' -mt-4') : ''
      }${hideTextOnXs ? ' hidden sm:flex' : ''}`;

  const wordmarkNode = asHeading ? (
    <h1
      aria-label={ariaLabel}
      className={wordmarkClasses}
      {...wordmarkDataAttrs}
    >
      {wordmarkInner}
    </h1>
  ) : (
    <span
      aria-hidden="true"
      className={wordmarkClasses}
      {...wordmarkDataAttrs}
    >
      {wordmarkInner}
    </span>
  );

  if (isStacked) {
    return (
      <div
        className={`flex flex-col items-center ${className}`.trim()}
        {...(!asHeading ? { role: 'img', 'aria-label': ariaLabel } : {})}
      >
        <div
          className={`shrink-0 ${ROCKET_SIZE_CLASSES[resolvedSize]} ${rocketFilterClass} ${rocketClassName}`.trim()}
        >
          <MoraJawsDemoRocket uid={safeUid} />
        </div>
        {wordmarkNode}
      </div>
    );
  }

  if (subtitle) {
    return (
      <div
        className={`${
          isSidebar ? 'flex w-full' : 'inline-flex'
        } items-center gap-1.5 min-w-0 ${isSidebar ? 'flex-1' : ''} ${className}`.trim()}
      >
        <div
          className={`shrink-0 ${ROCKET_SIZE_CLASSES[resolvedSize]} ${rocketFilterClass} ${rocketClassName}`.trim()}
          aria-hidden="true"
        >
          <MoraJawsDemoRocket uid={safeUid} />
        </div>
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <div
            className="w-full min-w-0 flex items-center"
            {...(!asHeading ? { role: 'img', 'aria-label': ariaLabel } : {})}
          >
            {wordmarkNode}
          </div>
          <span
            className={`hidden md:block text-[10.5px] font-medium leading-tight truncate -mt-0.5 pl-0.5 ${
              isDarkTone ? 'text-[#d5c9ee]' : 'text-[#5b6680]'
            }`}
          >
            {subtitle}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${
        isSidebar ? 'flex w-full flex-1' : 'inline-flex'
      } items-center gap-1.5 min-w-0 ${className}`.trim()}
      {...(!asHeading ? { role: 'img', 'aria-label': ariaLabel } : {})}
    >
      <div
        className={`shrink-0 ${ROCKET_SIZE_CLASSES[resolvedSize]} ${rocketFilterClass} ${rocketClassName}`.trim()}
      >
        <MoraJawsDemoRocket uid={safeUid} />
      </div>
      {wordmarkNode}
    </div>
  );
}
