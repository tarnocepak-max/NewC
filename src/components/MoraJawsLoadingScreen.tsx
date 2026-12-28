import { useEffect, useRef, useState } from 'react';
import {
  useOptionalThemePreference,
  type ThemePreference,
} from '../context/ThemePreferenceCore';
import { MoraJawsBrand } from './MoraJawsBrand';

export type MoraJawsLoadingVariant = 'session' | 'attendance';

export interface MoraJawsLoadingScreenProps {
  variant: MoraJawsLoadingVariant;
  theme?: ThemePreference;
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

// 13 luminous vertical capsule pulse bars adapted for Dark Theme Cosmic Night
const DARK_PULSE_BARS: readonly PulseBarSpec[] = [
  { heightClass: 'h-4', colorClass: 'bg-[#A380FE]', delayMs: 0, glow: '0 0 10px rgba(163,128,254,0.55)' },
  { heightClass: 'h-6', colorClass: 'bg-[#4DE8FF]', delayMs: 110, glow: '0 0 10px rgba(77,232,255,0.52)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#F472B6]', delayMs: 220, glow: '0 0 12px rgba(244,114,182,0.50)' },
  { heightClass: 'h-5', colorClass: 'bg-[#E9D5FF]', delayMs: 330, glow: '0 0 10px rgba(233,213,255,0.48)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#38BDF8]', delayMs: 440, glow: '0 0 12px rgba(56,189,248,0.55)' },
  { heightClass: 'h-7', colorClass: 'bg-[#C084FC]', delayMs: 550, glow: '0 0 12px rgba(192,132,252,0.52)' },
  { heightClass: 'h-10 md:h-12', colorClass: 'bg-[#FBF8FF]', delayMs: 660, glow: '0 0 14px rgba(218,185,255,0.62)' },
  { heightClass: 'h-7', colorClass: 'bg-[#4DE8FF]', delayMs: 770, glow: '0 0 12px rgba(77,232,255,0.52)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#F472B6]', delayMs: 880, glow: '0 0 12px rgba(244,114,182,0.50)' },
  { heightClass: 'h-5', colorClass: 'bg-[#E9D5FF]', delayMs: 990, glow: '0 0 10px rgba(233,213,255,0.48)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#38BDF8]', delayMs: 1100, glow: '0 0 12px rgba(56,189,248,0.55)' },
  { heightClass: 'h-6', colorClass: 'bg-[#A380FE]', delayMs: 1210, glow: '0 0 10px rgba(163,128,254,0.55)' },
  { heightClass: 'h-4', colorClass: 'bg-[#8B5CF6]', delayMs: 1320, glow: '0 0 10px rgba(139,92,246,0.52)' },
];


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


export function MoraJawsLoadingScreen({
  variant,
  theme,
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
  const themeCtx = useOptionalThemePreference();
  const resolvedTheme: ThemePreference = theme ?? themeCtx?.theme ?? 'light';
  const isDark = resolvedTheme === 'dark';

  const cosmicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDarkRef = useRef(isDark);
  const redrawCosmicRef = useRef<(() => void) | null>(null);

  isDarkRef.current = isDark;

  const [artworkFailed, setArtworkFailed] = useState(false);
  const [isPaused, setIsPaused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  // Reset fallback flag jika user mengganti tema saat loading berlangsung
  useEffect(() => {
    setArtworkFailed(false);
    redrawCosmicRef.current?.();
  }, [resolvedTheme]);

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
      const dark = isDarkRef.current;
      ctx.clearRect(0, 0, width, height);

      // A. Soft luminous daylight motes / starlight twinkling
      for (const mt of scene.motes) {
        const alpha = reducedMotion
          ? dark
            ? 0.56
            : 0.48
          : (dark ? 0.28 : 0.25) +
            (dark ? 0.58 : 0.45) * (0.5 + 0.5 * Math.sin(now * mt.speed + mt.phase));
        ctx.fillStyle = dark
          ? `rgba(235, 224, 255, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mt.x * width, mt.y * height, mt.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // B. Slow drifting nebula & cyan aurora glow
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
      if (dark) {
        nebGrad.addColorStop(0, 'rgba(163, 128, 254, 0.20)');
        nebGrad.addColorStop(0.5, 'rgba(77, 232, 255, 0.14)');
        nebGrad.addColorStop(1, 'rgba(11, 6, 26, 0)');
      } else {
        nebGrad.addColorStop(0, 'rgba(245, 184, 255, 0.22)');
        nebGrad.addColorStop(0.5, 'rgba(110, 231, 255, 0.14)');
        nebGrad.addColorStop(1, 'rgba(251, 248, 255, 0)');
      }
      ctx.fillStyle = nebGrad;
      ctx.fillRect(0, 0, width, height * 0.72);

      // C. Smooth upward rocket launch trajectory (12s seamless loop)
      const cycle = reducedMotion ? 0.58 : (now % 12000) / 12000;
      const rx = width * ((scene.desktop ? 0.78 : 0.76) - cycle * (scene.desktop ? 0.08 : 0.1));
      const ry = height * ((scene.desktop ? 0.72 : 0.73) - cycle * (scene.desktop ? 0.54 : 0.56));
      const rocketAlpha = cycle < 0.1 ? cycle / 0.1 : cycle > 0.85 ? (1 - cycle) / 0.15 : 1;

      if (rocketAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = rocketAlpha * (dark ? 0.96 : 0.92);

        const trailGrad = ctx.createLinearGradient(
          rx,
          ry,
          rx + (scene.desktop ? 30 : 26),
          ry + (scene.desktop ? 155 : 135),
        );
        if (dark) {
          trailGrad.addColorStop(0, 'rgba(255, 214, 158, 0.96)');
          trailGrad.addColorStop(0.32, 'rgba(244, 114, 182, 0.68)');
          trailGrad.addColorStop(0.68, 'rgba(163, 128, 254, 0.34)');
          trailGrad.addColorStop(1, 'rgba(11, 6, 26, 0)');
        } else {
          trailGrad.addColorStop(0, 'rgba(255, 174, 82, 0.92)');
          trailGrad.addColorStop(0.32, 'rgba(255, 107, 158, 0.62)');
          trailGrad.addColorStop(0.68, 'rgba(113, 54, 200, 0.26)');
          trailGrad.addColorStop(1, 'rgba(251, 248, 255, 0)');
        }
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
        if (dark) {
          bloom.addColorStop(0, 'rgba(255, 224, 172, 0.80)');
          bloom.addColorStop(0.45, 'rgba(163, 128, 254, 0.30)');
          bloom.addColorStop(1, 'rgba(11, 6, 26, 0)');
        } else {
          bloom.addColorStop(0, 'rgba(255, 214, 158, 0.72)');
          bloom.addColorStop(0.45, 'rgba(255, 107, 158, 0.24)');
          bloom.addColorStop(1, 'rgba(251, 248, 255, 0)');
        }
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(rx, ry + (scene.desktop ? 5 : 4), bloomRadius, 0, Math.PI * 2);
        ctx.fill();

        // Dark violet silhouette for Cosmic Dawn; luminous silver-lavender for Cosmic Night
        ctx.translate(rx, ry);
        ctx.rotate(-0.17);
        ctx.fillStyle = dark ? '#F3EEFF' : '#2D1B5E';
        ctx.beginPath();
        ctx.moveTo(0, scene.desktop ? -12 : -10);
        ctx.quadraticCurveTo(scene.desktop ? 4.5 : 4, -2, scene.desktop ? 3.5 : 3, scene.desktop ? 8 : 7);
        ctx.lineTo(scene.desktop ? -3.5 : -3, scene.desktop ? 8 : 7);
        ctx.quadraticCurveTo(scene.desktop ? -4.5 : -4, -2, 0, scene.desktop ? -12 : -10);
        ctx.fill();
        ctx.restore();
      }

      // D. Reflective horizontal water ripples
      for (let idx = 0; idx < scene.ripples.length; idx += 1) {
        const rp = scene.ripples[idx];
        const shift = reducedMotion
          ? 0
          : Math.sin(now * 0.0012 + rp.phase) * (scene.desktop ? 18 : 14);
        const rxPos = rp.xFrac * width + shift;
        const ryPos = rp.yFrac * height;
        ctx.strokeStyle = dark
          ? idx % 3 === 0
            ? 'rgba(77, 232, 255, 0.34)'
            : idx % 3 === 1
              ? 'rgba(163, 128, 254, 0.30)'
              : 'rgba(255, 194, 120, 0.24)'
          : rp.hue;
        ctx.lineWidth = scene.desktop ? 1.6 : 1.5;
        ctx.beginPath();
        ctx.moveTo(rxPos - rp.len * 0.5, ryPos);
        ctx.lineTo(rxPos + rp.len * 0.5, ryPos);
        ctx.stroke();
      }
    };

    redrawCosmicRef.current = () => {
      drawFrame(performance.now());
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
      redrawCosmicRef.current = null;
      stopLoop();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [reducedMotion]);



  const showRetryAction = Boolean(onRetry && (error || isTimeout || isOffline));
  const stopBars = Boolean(error || isOffline || isPaused || reducedMotion);
  const activePulseBars = isDark ? DARK_PULSE_BARS : PULSE_BARS;

  return (
    <main
      className={`mj-cosmic-root relative min-h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-center mj-cosmic-safe-frame${
        isPaused ? ' mj-cosmic-paused' : ''
      }`}
      data-loading-variant={variant}
      data-loading-theme={resolvedTheme}
    >
      {/* Layer 0: Graceful CSS Cosmic Fallback + Self-Hosted Local Artwork */}
      <div aria-hidden="true" className="mj-cosmic-base-sky pointer-events-none fixed inset-0" />
      {!artworkFailed && (
        <picture aria-hidden="true" className="pointer-events-none select-none fixed inset-0 block w-full h-full">
          {isDark ? (
            <>
              <source media="(min-width: 768px)" srcSet="/brand/cosmic-launch/desktop-dark.jpg" type="image/jpeg" />
              <img
                src="/brand/cosmic-launch/mobile-dark.jpg"
                alt=""
                aria-hidden="true"
                loading="eager"
                decoding="async"
                onError={() => setArtworkFailed(true)}
                className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-center"
              />
            </>
          ) : (
            <>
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
            </>
          )}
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
        <MoraJawsBrand
          variant="stacked"
          size="loading"
          tone={isDark ? 'dark' : 'light'}
          reflection
          animated
          asHeading
          wordmarkDataAttrs={{
            'data-component-id': 'typography-display',
            'data-component-type': 'typography',
            'data-component-variant': 'display',
            'data-design-text-token': 'display-lg',
          }}
        />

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
            {activePulseBars.map((bar, idx) => (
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
              className={
                isDark
                  ? 'min-h-[44px] px-5 rounded-full bg-[#7135B5] text-white hover:bg-[#8B5CF6] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-bold tracking-[0.02em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DAB9FF]'
                  : 'min-h-[44px] px-5 rounded-full bg-[#5811AF] text-white hover:bg-[#7136C8] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-bold tracking-[0.02em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5811AF]'
              }
            >
              {retrying ? 'Mencoba lagi...' : retryLabel}
            </button>
            {secondaryActionLabel && onSecondaryAction && (
              <button
                type="button"
                onClick={onSecondaryAction}
                disabled={secondaryActionDisabled}
                className={
                  isDark
                    ? 'min-h-[44px] px-4 rounded-full border border-[#DAB9FF]/45 bg-[#1B1233]/75 text-[#F7F3FF] hover:border-[#A380FE] hover:bg-[#2A1C4D]/85 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DAB9FF]'
                    : 'min-h-[44px] px-4 rounded-full border border-[#7C7485]/70 bg-[#FBF8FF]/70 text-[#171A2F] hover:border-[#5811AF] hover:bg-[#E9DFF2]/80 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5811AF]'
                }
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
