import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { TABLE_BREAKPOINT_PX, TABLE_MOBILE_MEDIA_QUERY } from '../lib/tableBreakpoint';

export interface FullscreenCounter {
  acquire: () => () => void;
  getCount: () => number;
  reset: () => void;
}

/**
 * Penghitung referensi murni untuk mode fullscreen chrome.
 * Setiap `acquire()` mengembalikan fungsi `release()` idempoten agar
 * double-cleanup (StrictMode / race unmount) tidak pernah menyebabkan underflow.
 */
export function createFullscreenCounter(
  onChange?: (nextCount: number) => void,
): FullscreenCounter {
  let count = 0;

  const acquire = () => {
    let released = false;
    count += 1;
    onChange?.(count);
    return () => {
      if (released) return;
      released = true;
      count = Math.max(0, count - 1);
      onChange?.(count);
    };
  };

  return {
    acquire,
    getCount: () => count,
    reset: () => {
      count = 0;
      onChange?.(0);
    },
  };
}

export interface FullscreenChromeContextValue {
  /** Jumlah overlay fullscreen yang sedang aktif */
  fullscreenCount: number;
  /** True bila minimal satu overlay fullscreen aktif */
  isFullscreen: boolean;
  /** True bila viewport saat ini HP (<768px) */
  isMobileViewport: boolean;
  /** True bila mode fullscreen sedang menyembunyikan chrome AppShell (khusus HP <768px) */
  isMobileFullscreen: boolean;
  /** Tinggi navigasi bawah yang sedang tampil (px) agar bilah aksi & FAB di >=768px tidak bertumpuk */
  bottomNavHeightPx: number;
  /** Minta mode fullscreen; wajib panggil fungsi cleanup yang dikembalikan */
  acquireFullscreen: () => () => void;
  /** Perbarui tinggi aktual navigasi bawah yang sedang dirender AppShell */
  setBottomNavHeightPx: (heightPx: number) => void;
}

const noopRelease = () => {};
const noopAcquire = () => noopRelease;
const noopSetHeight = () => {};

const DEFAULT_CONTEXT: FullscreenChromeContextValue = {
  fullscreenCount: 0,
  isFullscreen: false,
  isMobileViewport: false,
  isMobileFullscreen: false,
  bottomNavHeightPx: 0,
  acquireFullscreen: noopAcquire,
  setBottomNavHeightPx: noopSetHeight,
};

const FullscreenChromeContext = createContext<FullscreenChromeContextValue>(DEFAULT_CONTEXT);

export function readIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(TABLE_MOBILE_MEDIA_QUERY).matches;
  }
  return window.innerWidth < TABLE_BREAKPOINT_PX;
}

export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(readIsMobileViewport);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFallback = () => setIsMobile(readIsMobileViewport());
    if (typeof window.matchMedia !== 'function') {
      syncFallback();
      window.addEventListener('resize', syncFallback);
      return () => window.removeEventListener('resize', syncFallback);
    }
    const mq = window.matchMedia(TABLE_MOBILE_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export function FullscreenChromeProvider({ children }: { children: ReactNode }) {
  const [fullscreenCount, setFullscreenCount] = useState(0);
  const [bottomNavHeightPx, setBottomNavHeightState] = useState(0);
  const isMobileViewport = useIsMobileViewport();

  const acquireFullscreen = useCallback(() => {
    let released = false;
    setFullscreenCount((prev) => prev + 1);
    return () => {
      if (released) return;
      released = true;
      setFullscreenCount((prev) => Math.max(0, prev - 1));
    };
  }, []);

  const setBottomNavHeightPx = useCallback((heightPx: number) => {
    const safe = Math.max(0, Math.round(heightPx));
    setBottomNavHeightState((prev) => (prev === safe ? prev : safe));
  }, []);

  const value = useMemo<FullscreenChromeContextValue>(() => {
    const isFullscreen = fullscreenCount > 0;
    const isMobileFullscreen = isFullscreen && isMobileViewport;
    return {
      fullscreenCount,
      isFullscreen,
      isMobileViewport,
      isMobileFullscreen,
      bottomNavHeightPx: isMobileFullscreen ? 0 : bottomNavHeightPx,
      acquireFullscreen,
      setBottomNavHeightPx,
    };
  }, [acquireFullscreen, bottomNavHeightPx, fullscreenCount, isMobileViewport, setBottomNavHeightPx]);

  return (
    <FullscreenChromeContext.Provider value={value}>
      {children}
    </FullscreenChromeContext.Provider>
  );
}

export function useFullscreenChromeContext(): FullscreenChromeContextValue {
  return useContext(FullscreenChromeContext);
}

/**
 * Mengaktifkan mode fullscreen chrome bersama milik AppShell selama `active === true`.
 * Cleanup `useEffect` selalu melepas token (ditutup, tombol Kembali, pindah rute, logout).
 */
export function useFullscreenChrome(active: boolean): void {
  const { acquireFullscreen } = useContext(FullscreenChromeContext);

  useEffect(() => {
    if (!active) return;
    const release = acquireFullscreen();
    return () => {
      release();
    };
  }, [active, acquireFullscreen]);
}
