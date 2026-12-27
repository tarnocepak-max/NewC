import { useCallback, useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../lib/kpiMotion';

/**
 * Mengelola state expand/collapse satu kartu aktif per daftar (single-expanded).
 * Callback `toggle` stabil secara referensial sehingga kartu `React.memo` lain
 * di daftar yang sama tidak ikut re-render saat satu kartu dibuka/ditutup.
 */
export function useSingleExpanded(initialId: string | null = null) {
  const [expandedId, setExpandedId] = useState<string | null>(initialId);

  const toggle = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  }, []);

  const expand = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? prev : id));
  }, []);

  const collapse = useCallback(() => {
    setExpandedId((prev) => (prev === null ? null : null));
  }, []);

  return {
    expandedId,
    setExpandedId,
    toggle,
    expand,
    collapse,
  };
}

export interface LazyAccordionMotionState {
  /** Bernilai true setelah panel pernah dibuka minimal sekali (untuk lazy mount + preserve state) */
  hasOpened: boolean;
  /** Bernilai true hanya selama animasi buka/tutup berlangsung (untuk aktivasi will-change dinamis) */
  isAnimating: boolean;
  /** Bernilai true setelah animasi buka selesai (aman beralih ke overflow: visible bila dibutuhkan) */
  settledOpen: boolean;
  /** Handler opsional untuk event transitionend pada elemen grid panel */
  handleTransitionEnd: (propertyName: string, isCurrentTarget: boolean) => void;
}

/**
 * Mengelola siklus lazy-mount, preservasi state, status animasi aktif (will-change hanya saat transisi),
 * dan pengaman timeout agar status animasi tidak pernah macet pada tap cepat / reduced motion.
 */
export function useCollapsibleMotion(
  isOpen: boolean,
  options: {
    expandMs?: number;
    collapseMs?: number;
    lazyMount?: boolean;
  } = {},
): LazyAccordionMotionState {
  const expandMs = options.expandMs ?? 220;
  const collapseMs = options.collapseMs ?? 170;
  const lazyMount = options.lazyMount ?? true;

  const [hasOpened, setHasOpened] = useState(() => isOpen || !lazyMount);
  const [isAnimating, setIsAnimating] = useState(false);
  const [settledOpen, setSettledOpen] = useState(isOpen);
  const timerRef = useRef<number | null>(null);
  const prevOpenRef = useRef(isOpen);

  useEffect(() => {
    if (isOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [hasOpened, isOpen]);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const changed = prevOpenRef.current !== isOpen;
    prevOpenRef.current = isOpen;

    if (!changed) {
      if (isOpen && !settledOpen && !isAnimating) {
        setSettledOpen(true);
      } else if (!isOpen && settledOpen && !isAnimating) {
        setSettledOpen(false);
      }
      return;
    }

    if (prefersReducedMotion()) {
      setIsAnimating(false);
      setSettledOpen(isOpen);
      return;
    }

    setIsAnimating(true);
    if (!isOpen) {
      setSettledOpen(false);
    }

    const duration = isOpen ? expandMs : collapseMs;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsAnimating(false);
      setSettledOpen(isOpen);
    }, duration + 32);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [collapseMs, expandMs, isAnimating, isOpen, settledOpen]);

  const handleTransitionEnd = useCallback(
    (propertyName: string, isCurrentTarget: boolean) => {
      if (!isCurrentTarget) return;
      if (propertyName !== 'grid-template-rows' && propertyName !== 'height') return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsAnimating(false);
      setSettledOpen(prevOpenRef.current);
    },
    [],
  );

  return {
    hasOpened: hasOpened || isOpen,
    isAnimating,
    settledOpen,
    handleTransitionEnd,
  };
}
