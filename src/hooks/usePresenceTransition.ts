import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../lib/kpiMotion';

export interface PresenceTransitionState {
  shouldRender: boolean;
  isExiting: boolean;
  dataState: 'open' | 'exiting';
}

/**
 * Mengelola siklus hidup render komponen overlay/dropdown agar animasi keluar
 * berjalan penuh sebelum elemen dilepas dari DOM tanpa menunda callback aksi.
 * Pada `prefers-reduced-motion: reduce`, pelepasan terjadi seketika.
 */
export function usePresenceTransition(
  open: boolean,
  exitDurationMs = 220,
): PresenceTransitionState {
  const [rendered, setRendered] = useState(open);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (open) {
      setRendered(true);
      return;
    }

    if (!rendered) return;

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setRendered(false);
      return;
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setRendered(false);
    }, exitDurationMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [exitDurationMs, open, rendered]);

  const isExiting = !open && rendered;
  return {
    shouldRender: open || rendered,
    isExiting,
    dataState: isExiting ? 'exiting' : 'open',
  };
}

/**
 * Menjaga referensi nilai non-null terakhir selama animasi keluar drawer/panel
 * yang dikendalikan oleh objek state (mis. `row | null` atau `order | null`).
 */
export function useDelayedUnmountValue<T>(
  value: T | null,
  exitDurationMs = 220,
): {
  renderedValue: T | null;
  isExiting: boolean;
  dataState: 'open' | 'exiting';
} {
  const [cachedValue, setCachedValue] = useState<T | null>(value);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (value !== null) {
      setCachedValue(value);
      return;
    }

    if (cachedValue === null) return;

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setCachedValue(null);
      return;
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCachedValue(null);
    }, exitDurationMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [cachedValue, exitDurationMs, value]);

  const isExiting = value === null && cachedValue !== null;
  return {
    renderedValue: value ?? cachedValue,
    isExiting,
    dataState: isExiting ? 'exiting' : 'open',
  };
}
