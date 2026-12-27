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

// 13 capsule vertical pulse bars matching morajaws_cosmic_launch_design_system.md
const PULSE_BARS: readonly PulseBarSpec[] = [
  { heightClass: 'h-4', colorClass: 'bg-[#D5BAFF]', delayMs: 0, glow: '0 0 8px rgba(213,186,255,0.45)' },
  { heightClass: 'h-6', colorClass: 'bg-[#5BD6EE]', delayMs: 110, glow: '0 0 10px rgba(91,214,238,0.5)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#F5B8FF]', delayMs: 220, glow: '0 0 12px rgba(245,184,255,0.55)' },
  { heightClass: 'h-5', colorClass: 'bg-[#DFE0FE]', delayMs: 330, glow: '0 0 10px rgba(223,224,254,0.5)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#6EE7FF]', delayMs: 440, glow: '0 0 14px rgba(110,231,255,0.6)' },
  { heightClass: 'h-7', colorClass: 'bg-[#D5BAFF]', delayMs: 550, glow: '0 0 12px rgba(213,186,255,0.55)' },
  { heightClass: 'h-10 md:h-12', colorClass: 'bg-[#DFE0FE]', delayMs: 660, glow: '0 0 14px rgba(255,255,255,0.65)' },
  { heightClass: 'h-7', colorClass: 'bg-[#5BD6EE]', delayMs: 770, glow: '0 0 12px rgba(91,214,238,0.55)' },
  { heightClass: 'h-9 md:h-10', colorClass: 'bg-[#F5B8FF]', delayMs: 880, glow: '0 0 14px rgba(245,184,255,0.6)' },
  { heightClass: 'h-5', colorClass: 'bg-[#DFE0FE]', delayMs: 990, glow: '0 0 10px rgba(223,224,254,0.5)' },
  { heightClass: 'h-8 md:h-9', colorClass: 'bg-[#6EE7FF]', delayMs: 1100, glow: '0 0 12px rgba(110,231,255,0.55)' },
  { heightClass: 'h-6', colorClass: 'bg-[#D5BAFF]', delayMs: 1210, glow: '0 0 10px rgba(213,186,255,0.5)' },
  { heightClass: 'h-4', colorClass: 'bg-[#5BD6EE]', delayMs: 1320, glow: '0 0 8px rgba(91,214,238,0.45)' },
];

// Futuristic city skyline towers (normalized viewBox 1440 x 260)
const FAR_TOWERS =
  'M0 260V212h42v-28h28v28h36v-46h18v-24h6v24h16v46h40v-32h32v32h34v-58h24v-18h14v18h18v58h30v-26h26v26h44v-74h22v-14h16v14h18v74h34v-40h28v40h46v-52h26v52h32v-34h26v34h40v-86h18v-28h4v-18h4v18h6v28h18v86h38v-42h24v42h34v-66h28v-12h16v12h18v66h38v-30h26v30h34v-54h26v54h38v-68h22v-20h6v20h20v68h32v-36h28v36h44v-48h26v48h34v-24h36v24h42v-58h24v58h20v-18h40v18H1440V260Z';

const NEAR_TOWERS =
  'M0 260V226h58v-44h34v44h28v-18h48v-64h26v-16h12v16h14v64h46v-26h30v-38h24v38h26v26h52v-96h20v-32h5v32h19v96h42v-32h32v-22h28v22h26v32h48v-54h34v-18h16v18h14v54h56v-112h16v-26h4v-24h4v24h6v26h16v112h48v-44h28v-24h26v24h22v44h48v-78h24v-14h14v14h16v78h44v-36h32v-30h26v30h24v36h46v-64h30v64h42v-48h32v-16h14v16h16v48h52v-28h36v28H1440V260Z';

const TOWER_WINDOWS: ReadonlyArray<{ x: number; y: number; w: number; h: number; c: string; o: number }> = [
  { x: 174, y: 158, w: 3, h: 12, c: '#6EE7FF', o: 0.45 },
  { x: 184, y: 174, w: 3, h: 10, c: '#F5B8FF', o: 0.4 },
  { x: 204, y: 154, w: 2, h: 18, c: '#DFE0FE', o: 0.35 },
  { x: 406, y: 146, w: 2, h: 24, c: '#FFAE52', o: 0.48 },
  { x: 416, y: 162, w: 3, h: 12, c: '#F5B8FF', o: 0.42 },
  { x: 432, y: 138, w: 2, h: 30, c: '#6EE7FF', o: 0.42 },
  { x: 642, y: 188, w: 4, h: 10, c: '#FFAE52', o: 0.42 },
  { x: 662, y: 176, w: 2, h: 18, c: '#DFE0FE', o: 0.35 },
  { x: 750, y: 132, w: 2, h: 38, c: '#FFB1C6', o: 0.5 },
  { x: 760, y: 148, w: 3, h: 26, c: '#6EE7FF', o: 0.48 },
  { x: 770, y: 126, w: 2, h: 32, c: '#F5B8FF', o: 0.45 },
  { x: 966, y: 152, w: 3, h: 20, c: '#FFAE52', o: 0.4 },
  { x: 980, y: 164, w: 2, h: 16, c: '#6EE7FF', o: 0.42 },
  { x: 1184, y: 178, w: 3, h: 14, c: '#F5B8FF', o: 0.38 },
  { x: 1200, y: 168, w: 2, h: 20, c: '#DFE0FE', o: 0.34 },
  { x: 1280, y: 174, w: 3, h: 16, c: '#6EE7FF', o: 0.4 },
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
    const m = Math.min(dist[i], a, b, c, d);
    dist[i] = m;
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

      color = mix(color, samplePal(0.5 + 0.5 * Math.sin(Math.atan2(ny, nx) * 2 + u * 7)), clamp01((1 - nz) * 0.95));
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
  const ids = useMemo(
    () => ({
      body: `${uid}-body`,
      shade: `${uid}-body-shade`,
      nose: `${uid}-nose`,
      fin: `${uid}-fin`,
      porthole: `${uid}-porthole`,
      flame: `${uid}-flame`,
      orbit: `${uid}-orbit`,
      glow: `${uid}-glow`,
    }),
    [uid],
  );

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      fill="none"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={ids.body} x1="28" y1="68" x2="72" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D9CCFF" />
          <stop offset="48%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F2ECFF" />
        </linearGradient>
        <linearGradient id={ids.shade} x1="44" y1="48" x2="72" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C4B0FF" stopOpacity="0" />
          <stop offset="100%" stopColor="#7B4CE0" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={ids.nose} x1="56" y1="22" x2="76" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7136C8" />
          <stop offset="55%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#398BFF" />
        </linearGradient>
        <linearGradient id={ids.fin} x1="24" y1="64" x2="54" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4A1F91" />
          <stop offset="60%" stopColor="#7136C8" />
          <stop offset="100%" stopColor="#A380FE" />
        </linearGradient>
        <linearGradient id={ids.porthole} x1="48" y1="36" x2="62" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#398BFF" />
          <stop offset="55%" stopColor="#4B2FB8" />
          <stop offset="100%" stopColor="#1E1148" />
        </linearGradient>
        <linearGradient id={ids.flame} x1="36" y1="58" x2="14" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF6D6" />
          <stop offset="32%" stopColor="#FFAE52" />
          <stop offset="68%" stopColor="#FF6B9E" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={ids.orbit} x1="6" y1="74" x2="86" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5B8FF" />
          <stop offset="28%" stopColor="#B69AFF" />
          <stop offset="60%" stopColor="#7136C8" />
          <stop offset="86%" stopColor="#398BFF" />
          <stop offset="100%" stopColor="#6EE7FF" />
        </linearGradient>
        <filter id={ids.glow} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <path
        d="M16 70C9 60 19 42 40 31C56 23 73 20 82 26"
        stroke={`url(#${ids.orbit})`}
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.72"
      />

      <path
        d="M36.5 55.5C30 57 22 63 14.5 79.5C29 73 37.5 64 40 59Z"
        fill={`url(#${ids.flame})`}
        filter={`url(#${ids.glow})`}
      />
      <path
        d="M37.5 56.5C32.5 58 27 62.5 22.5 71.5C31.5 67 36.5 61.5 39 58.2Z"
        fill="#FFF8DF"
        opacity="0.95"
      />

      <g transform="rotate(45 48 48)">
        <path d="M39 51L28 63C27.5 66 29.5 68 32 67L40 60Z" fill={`url(#${ids.fin})`} />
        <path d="M57 51L68 63C68.5 66 66.5 68 64 67L56 60Z" fill={`url(#${ids.fin})`} />
        <rect x="41.5" y="59.5" width="13" height="5" rx="2" fill="#2B145B" />
        <path
          d="M48 16C39.5 25 37 39 38.5 56.5C39 59.5 41.2 61 44.5 61H51.5C54.8 61 57 59.5 57.5 56.5C59 39 56.5 25 48 16Z"
          fill={`url(#${ids.body})`}
        />
        <path
          d="M48 16C39.5 25 37 39 38.5 56.5C39 59.5 41.2 61 44.5 61H51.5C54.8 61 57 59.5 57.5 56.5C59 39 56.5 25 48 16Z"
          fill={`url(#${ids.shade})`}
        />
        <path
          d="M48 16C44.5 19.8 42.1 24.4 40.7 29.5C45.3 27.6 50.7 27.6 55.3 29.5C53.9 24.4 51.5 19.8 48 16Z"
          fill={`url(#${ids.nose})`}
        />
        <circle cx="48" cy="40.5" r="6.8" fill="#5B34C7" opacity="0.92" />
        <circle cx="48" cy="40.5" r="5.1" fill={`url(#${ids.porthole})`} />
        <ellipse
          cx="46.2"
          cy="38.7"
          rx="2"
          ry="1.15"
          transform="rotate(-25 46.2 38.7)"
          fill="#C9EEFF"
          opacity="0.88"
        />
        <path d="M48 51C46.3 53.5 46 60 48 66C50 60 49.7 53.5 48 51Z" fill="#7136C8" />
        <path d="M48 52.5C47.1 54.5 47 59.5 48 63.5Z" fill="#C4B0FF" opacity="0.7" />
      </g>

      <path
        d="M82 26C91 33 83 51 61 63C38 75 18 78 13 71C11 68 12.5 64 16 60"
        stroke={`url(#${ids.orbit})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        filter={`url(#${ids.glow})`}
      />
      <circle cx="15" cy="72" r="2.2" fill="#FFFFFF" filter={`url(#${ids.glow})`} />
    </svg>
  );
}

function FuturisticCityLayer({ uid }: { uid: string }) {
  const skyGradId = `${uid}-city-sky`;
  const rimGradId = `${uid}-city-rim`;
  const waterGradId = `${uid}-city-water`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none fixed inset-x-0 bottom-0 h-[34dvh] min-h-[180px] max-h-[340px] flex flex-col justify-end overflow-hidden"
    >
      {/* Above-water dark futuristic city skyline */}
      <svg
        viewBox="0 0 1440 260"
        preserveAspectRatio="xMidYMax slice"
        className="w-full h-[64%] block"
        fill="none"
      >
        <defs>
          <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B1E42" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#090C21" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={rimGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6EE7FF" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#FFB1C6" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#F5B8FF" stopOpacity="0.22" />
          </linearGradient>
        </defs>
        <path d={FAR_TOWERS} fill={`url(#${skyGradId})`} />
        <path d={NEAR_TOWERS} fill="#080B1D" />
        <path d={NEAR_TOWERS} stroke={`url(#${rimGradId})`} strokeWidth="1" fill="none" />
        {TOWER_WINDOWS.map((win, idx) => (
          <rect
            key={idx}
            x={win.x}
            y={win.y}
            width={win.w}
            height={win.h}
            rx="0.5"
            fill={win.c}
            opacity={win.o}
          />
        ))}
      </svg>

      {/* Horizon shimmer line & reflective water body */}
      <div className="relative w-full h-[36%] mj-cosmic-water-glow overflow-hidden">
        <div
          className="absolute inset-x-0 top-0 h-[1.5px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(110,231,255,0.12) 0%, rgba(255,174,82,0.52) 48%, rgba(245,184,255,0.34) 72%, rgba(110,231,255,0.12) 100%)',
          }}
        />
        <svg
          viewBox="0 0 1440 260"
          preserveAspectRatio="xMidYMin slice"
          className="w-full h-full block opacity-35"
          style={{ transform: 'scaleY(-1)', filter: 'blur(2px)' }}
          fill="none"
        >
          <defs>
            <linearGradient id={waterGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B1E42" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#090C21" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <path d={NEAR_TOWERS} fill={`url(#${waterGradId})`} />
        </svg>
      </div>
    </div>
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

  // Live animation controller: stops cleanly on hidden tab, resumes cleanly when visible again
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
      const starCount = desktop ? 64 : 48;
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
      const starRng = createRng(0x4d4a2026);
      const stars = Array.from({ length: starCount }, () => {
        const r1 = starRng();
        const r2 = starRng();
        const r3 = starRng();
        const r4 = starRng();
        return {
          x: r1,
          y: Math.pow(r2, 1.15) * (desktop ? 0.66 : 0.64),
          r: (desktop ? 0.65 : 0.55) + r3 * 1.45,
          phase: r4 * Math.PI * 2,
          speed: 0.0007 + r3 * 0.0014,
        };
      });
      const rippleRng = createRng(0x9f3b71c5);
      const ripples = Array.from({ length: rippleCount }, (_, i) => {
        const rx = rippleRng();
        const rl = rippleRng();
        const rp = rippleRng();
        return {
          yFrac: (desktop ? 0.895 : 0.885) + (i / rippleCount) * 0.095,
          xFrac: 0.1 + rx * 0.8,
          len: (desktop ? 48 : 30) + rl * (desktop ? 110 : 72),
          phase: rp * Math.PI * 2,
          hue:
            i % 3 === 0
              ? 'rgba(255, 174, 82, 0.28)'
              : i % 3 === 1
                ? 'rgba(245, 184, 255, 0.24)'
                : 'rgba(110, 231, 255, 0.2)',
        };
      });
      return { stars, ripples, desktop };
    };

    let scene = buildParticles(window.innerWidth);

    const drawFrame = (now: number) => {
      if (disposed || width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      // A. Twinkling stars
      for (const st of scene.stars) {
        const alpha = reducedMotion
          ? 0.65
          : 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(now * st.speed + st.phase));
        ctx.fillStyle = `rgba(235, 232, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(st.x * width, st.y * height, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // B. Multi-depth drifting nebula glows
      const neb1X = width * (0.48 + (reducedMotion ? 0 : 0.08 * Math.sin(now * 0.00018)));
      const neb1Y = height * (0.3 + (reducedMotion ? 0 : 0.03 * Math.cos(now * 0.00022)));
      const neb1 = ctx.createRadialGradient(
        neb1X,
        neb1Y,
        12,
        neb1X,
        neb1Y,
        width * (scene.desktop ? 0.44 : 0.58),
      );
      neb1.addColorStop(0, 'rgba(196, 110, 255, 0.16)');
      neb1.addColorStop(0.5, 'rgba(113, 54, 200, 0.09)');
      neb1.addColorStop(1, 'rgba(9, 12, 33, 0)');
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, width, height * 0.74);

      const neb2X = width * (0.28 + (reducedMotion ? 0 : 0.06 * Math.cos(now * 0.00015)));
      const neb2Y = height * (0.22 + (reducedMotion ? 0 : 0.025 * Math.sin(now * 0.00019)));
      const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 8, neb2X, neb2Y, width * 0.34);
      neb2.addColorStop(0, 'rgba(91, 214, 238, 0.1)');
      neb2.addColorStop(0.55, 'rgba(113, 54, 200, 0.04)');
      neb2.addColorStop(1, 'rgba(9, 12, 33, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, width, height * 0.65);

      // C. Smooth upward rocket launch trajectory (12s seamless loop)
      const cycle = reducedMotion ? 0.58 : (now % 12000) / 12000;
      const rx = width * ((scene.desktop ? 0.78 : 0.76) - cycle * (scene.desktop ? 0.08 : 0.1));
      const ry = height * (0.72 - cycle * 0.55);
      const rocketAlpha = cycle < 0.1 ? cycle / 0.1 : cycle > 0.85 ? (1 - cycle) / 0.15 : 1;

      if (rocketAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = rocketAlpha * 0.92;

        const trailLen = scene.desktop ? 152 : 132;
        const trailGrad = ctx.createLinearGradient(rx, ry, rx + 28, ry + trailLen);
        trailGrad.addColorStop(0, 'rgba(255, 246, 214, 0.95)');
        trailGrad.addColorStop(0.28, 'rgba(255, 174, 82, 0.68)');
        trailGrad.addColorStop(0.62, 'rgba(245, 184, 255, 0.3)');
        trailGrad.addColorStop(1, 'rgba(110, 231, 255, 0)');
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = scene.desktop ? 5 : 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rx, ry + 7);
        ctx.lineTo(rx + (scene.desktop ? 26 : 22), ry + trailLen - 6);
        ctx.stroke();

        const bloomRadius = scene.desktop ? 32 : 28;
        const bloom = ctx.createRadialGradient(rx, ry + 5, 1, rx, ry + 5, bloomRadius);
        bloom.addColorStop(0, 'rgba(255, 232, 190, 0.68)');
        bloom.addColorStop(0.45, 'rgba(255, 107, 158, 0.24)');
        bloom.addColorStop(1, 'rgba(113, 54, 200, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(rx, ry + 5, bloomRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(rx, ry);
        ctx.rotate(-0.17);
        ctx.fillStyle = '#F2ECFF';
        ctx.beginPath();
        ctx.moveTo(0, scene.desktop ? -12 : -10);
        ctx.quadraticCurveTo(4.5, -2, 3.5, scene.desktop ? 8 : 7);
        ctx.lineTo(-3.5, scene.desktop ? 8 : 7);
        ctx.quadraticCurveTo(-4.5, -2, 0, scene.desktop ? -12 : -10);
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
        ctx.lineWidth = scene.desktop ? 1.6 : 1.4;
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
    if (!outCtx) return;

    let cancelled = false;
    let rafId: number | null = null;
    let hidden = document.hidden;
    let artData: CachedWordmarkArt | null = null;
    const shimmerCanvas = createOffscreenCanvas(WORDMARK_W, WORDMARK_H);
    const shimmerCtx = shimmerCanvas.getContext('2d');
    if (!shimmerCtx) return;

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
      outCtx.globalAlpha = 0.34;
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
      if (cancelled || !artData) return;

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
      {/* Layer 0: Pure CSS Deep Cosmic Navy & Nebula Atmosphere */}
      <div aria-hidden="true" className="mj-cosmic-base-sky pointer-events-none fixed inset-0" />

      {/* Layer 1: Atmospheric Depth Scrim */}
      <div aria-hidden="true" className="mj-cosmic-scrim pointer-events-none fixed inset-0" />

      {/* Layer 2: Live Cosmic Canvas (Stars, Nebula Drift, Rocket Launch, Water Ripples) */}
      <canvas
        ref={cosmicCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full"
      />

      {/* Layer 3: Dark Futuristic City Silhouette & Reflective Horizon */}
      <FuturisticCityLayer uid={safeUid} />

      {/* Layer 4: Medium-Intensity Volumetric Solar Spotlight */}
      <div aria-hidden="true" className="mj-solar-rays pointer-events-none fixed inset-0" />

      {/* Layer 5: Frameless Brand Lockup + Real Status + 13 Pulse Bars (no card/glass container) */}
      <section
        aria-label={ARIA_LABEL_BY_VARIANT[variant]}
        className="relative z-10 flex flex-col items-center justify-center w-full max-w-sm md:max-w-xl text-center"
      >
        <div className="flex items-center justify-center gap-2 md:gap-4 w-full px-1">
          <div className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 lg:w-20 lg:h-20 -translate-y-[18%] drop-shadow-[0_4px_18px_rgba(245,184,255,0.42)] md:drop-shadow-[0_6px_24px_rgba(245,184,255,0.45)]">
            <MoraJawsRocketMark uid={safeUid} />
          </div>

          <h1
            aria-label="MoraJaws"
            className="m-0 w-[220px] sm:w-[260px] md:w-[340px] lg:w-[380px] aspect-[960/330] shrink-0 leading-none"
          >
            <span className="sr-only">MoraJaws</span>
            <canvas
              ref={wordmarkCanvasRef}
              width={WORDMARK_W}
              height={WORDMARK_H}
              aria-hidden="true"
              className="w-full h-auto block"
            />
          </h1>
        </div>

        <p
          aria-live="polite"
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
              className="min-h-[40px] px-5 rounded-full bg-[#D5BAFF] text-[#42008A] hover:bg-[#DFC9FF] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-bold tracking-[0.02em] transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6EE7FF]"
            >
              {retrying ? 'Mencoba lagi...' : retryLabel}
            </button>
            {secondaryActionLabel && onSecondaryAction && (
              <button
                type="button"
                onClick={onSecondaryAction}
                disabled={secondaryActionDisabled}
                className="min-h-[40px] px-4 rounded-full border border-[#968D9F]/60 text-[#DFE0FE] hover:border-[#D5BAFF] hover:text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6EE7FF]"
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
