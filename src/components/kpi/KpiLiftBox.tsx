import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { prefersReducedMotion } from '../../lib/kpiMotion';

const MIN_LIFT_HOLD_MS = 180;
const CANCEL_MOVE_THRESHOLD_PX = 10;
const NESTED_INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';

export type KpiLiftState = 'idle' | 'lifted';
export type KpiLiftTone = 'surface' | 'tinted';

export interface UseKpiLiftOptions {
  /** Disables lift & hover behavior (e.g. when a button is disabled). */
  disabled?: boolean;
  /** Minimum visible lift duration on a quick tap (ms). Defaults to 180ms. */
  minHoldMs?: number;
  /** When true, ignores pointer events starting on nested interactive controls. */
  ignoreNestedInteractive?: boolean;
}

export interface UseKpiLiftResult<T extends HTMLElement> {
  ref: (node: T | null) => void;
  liftState: KpiLiftState;
  hovered: boolean;
  dataAttrs: {
    'data-kpi-state': KpiLiftState;
    'data-kpi-hovered'?: 'true';
  };
  handlers: {
    onPointerEnter: (e: ReactPointerEvent<T>) => void;
    onPointerDown: (e: ReactPointerEvent<T>) => void;
    onPointerMove: (e: ReactPointerEvent<T>) => void;
    onPointerUp: (e: ReactPointerEvent<T>) => void;
    onPointerCancel: (e: ReactPointerEvent<T>) => void;
    onPointerLeave: (e: ReactPointerEvent<T>) => void;
  };
}

function isNestedInteractiveTarget(container: HTMLElement | null, target: EventTarget | null): boolean {
  if (!container || !(target instanceof Element)) return false;
  const closest = target.closest(NESTED_INTERACTIVE_SELECTOR);
  return closest !== null && closest !== container && container.contains(closest);
}

/**
 * Shared pointer-driven lift state hook for all KPI cards and summary boxes.
 * - Immediately lifts on `pointerdown`
 * - Quick tap keeps lifted until at least `minHoldMs` (180ms) have elapsed after `pointerdown`
 * - Long hold stays lifted until released
 * - Cancels immediately on `pointercancel`, `pointerleave`, move > 10px, scroll, or blur
 * - Mouse-only hover via `data-kpi-hovered` (never sticky on touch)
 * - Never delays existing `onClick` handlers
 * - Honors `prefers-reduced-motion`
 */
export function useKpiLift<T extends HTMLElement = HTMLElement>({
  disabled = false,
  minHoldMs = MIN_LIFT_HOLD_MS,
  ignoreNestedInteractive = false,
}: UseKpiLiftOptions = {}): UseKpiLiftResult<T> {
  const [liftState, setLiftState] = useState<KpiLiftState>('idle');
  const [hovered, setHovered] = useState(false);

  const nodeRef = useRef<T | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const pointerDownAtRef = useRef<number>(0);
  const releaseTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const clearReleaseTimer = useCallback(() => {
    if (releaseTimerRef.current !== null) {
      window.clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
  }, []);

  const resetImmediately = useCallback(() => {
    activePointerIdRef.current = null;
    startPointRef.current = null;
    pointerDownAtRef.current = 0;
    clearReleaseTimer();
    setLiftState('idle');
    setHovered(false);
  }, [clearReleaseTimer]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearReleaseTimer();
    };
  }, [clearReleaseTimer]);

  useEffect(() => {
    if (disabled) {
      resetImmediately();
    }
  }, [disabled, resetImmediately]);

  // Safety net: ensure lift/hover never stay stuck after scroll, blur, or outside cancel/up.
  useEffect(() => {
    if (liftState !== 'lifted' && !hovered) return;

    const handleScroll = () => {
      resetImmediately();
    };
    const handleWindowBlur = () => {
      resetImmediately();
    };
    const handleWindowPointerCancel = () => {
      resetImmediately();
    };
    const handleWindowPointerUp = (e: PointerEvent) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      if (nodeRef.current && !nodeRef.current.contains(e.target as Node)) {
        resetImmediately();
      }
    };

    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pointercancel', handleWindowPointerCancel, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('pointerup', handleWindowPointerUp);
    };
  }, [liftState, hovered, resetImmediately]);

  const setRef = useCallback((node: T | null) => {
    nodeRef.current = node;
  }, []);

  const onPointerEnter = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (disabled || prefersReducedMotion()) return;
      if (e.pointerType === 'mouse') {
        if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
          return;
        }
        setHovered(true);
      }
    },
    [disabled, ignoreNestedInteractive],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
        return;
      }

      if (e.pointerType !== 'mouse') {
        setHovered(false);
      }

      if (prefersReducedMotion()) {
        resetImmediately();
        return;
      }

      clearReleaseTimer();
      activePointerIdRef.current = e.pointerId;
      startPointRef.current = { x: e.clientX, y: e.clientY };
      pointerDownAtRef.current = performance.now();
      setLiftState('lifted');
    },
    [clearReleaseTimer, disabled, ignoreNestedInteractive, resetImmediately],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
        setHovered(false);
      } else if (e.pointerType === 'mouse' && !disabled && !prefersReducedMotion()) {
        setHovered(true);
      }

      if (activePointerIdRef.current !== e.pointerId || !startPointRef.current) return;
      const dx = e.clientX - startPointRef.current.x;
      const dy = e.clientY - startPointRef.current.y;
      if (Math.hypot(dx, dy) > CANCEL_MOVE_THRESHOLD_PX) {
        resetImmediately();
      }
    },
    [disabled, ignoreNestedInteractive, resetImmediately],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId) {
        if (releaseTimerRef.current === null) {
          setLiftState('idle');
        }
        if (e.pointerType !== 'mouse') {
          setHovered(false);
        }
        return;
      }

      const elapsed = performance.now() - pointerDownAtRef.current;
      activePointerIdRef.current = null;
      startPointRef.current = null;
      pointerDownAtRef.current = 0;

      if (e.pointerType !== 'mouse') {
        setHovered(false);
      }

      if (prefersReducedMotion()) {
        clearReleaseTimer();
        setLiftState('idle');
        return;
      }

      const remaining = minHoldMs - elapsed;
      if (remaining > 0) {
        clearReleaseTimer();
        releaseTimerRef.current = window.setTimeout(() => {
          releaseTimerRef.current = null;
          if (!mountedRef.current) return;
          setLiftState('idle');
        }, remaining);
      } else {
        clearReleaseTimer();
        setLiftState('idle');
      }
    },
    [clearReleaseTimer, minHoldMs],
  );

  const onPointerCancel = useCallback(() => {
    resetImmediately();
  }, [resetImmediately]);

  const onPointerLeave = useCallback(() => {
    resetImmediately();
  }, [resetImmediately]);

  return {
    ref: setRef,
    liftState,
    hovered,
    dataAttrs: {
      'data-kpi-state': liftState,
      ...(hovered ? { 'data-kpi-hovered': 'true' as const } : {}),
    },
    handlers: {
      onPointerEnter,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
    },
  };
}

type CommonProps = {
  /** 'surface' turns white (#fff) when lifted; 'tinted' keeps its existing colored background. */
  tone?: KpiLiftTone;
  /** Marks a cell inside a combined strip card so it gets z-index/radius isolation cleanly. */
  stripCell?: boolean;
  /** Disable lift feedback. */
  disabled?: boolean;
  /** Skip lift when pressing nested interactive controls (e.g. inline reload button). */
  ignoreNestedInteractive?: boolean;
  className?: string;
  children?: ReactNode;
};

export type KpiLiftBoxProps = CommonProps &
  (
    | ({ onClick: ButtonHTMLAttributes<HTMLButtonElement>['onClick'] } & Omit<
        ButtonHTMLAttributes<HTMLButtonElement>,
        keyof CommonProps | 'onClick'
      >)
    | ({ onClick?: undefined } & Omit<HTMLAttributes<HTMLDivElement>, keyof CommonProps>)
  );

/**
 * Shared wrapper for KPI cards and summary boxes across all pages and roles.
 * Renders a `<button type="button">` ONLY when `onClick` is provided; otherwise renders a `<div>`
 * without adding any click handler or tab stop.
 */
export const KpiLiftBox = forwardRef<HTMLElement, KpiLiftBoxProps>(function KpiLiftBox(
  {
    tone = 'surface',
    stripCell = false,
    disabled = false,
    ignoreNestedInteractive = false,
    className = '',
    children,
    ...rest
  },
  forwardedRef,
) {
  const isButton = typeof (rest as { onClick?: unknown }).onClick === 'function';
  const lift = useKpiLift<HTMLElement>({
    disabled,
    ignoreNestedInteractive: ignoreNestedInteractive || !isButton,
  });

  const mergedRef = useCallback(
    (node: HTMLElement | null) => {
      lift.ref(node);
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef, lift],
  );

  const toneClass = tone === 'tinted' ? 'kpi-lift-tinted' : 'kpi-lift-surface';
  const cellClass = stripCell ? 'kpi-lift-cell' : '';
  const combinedClassName = `kpi-lift ${toneClass} ${cellClass} ${className}`.trim();

  if (isButton) {
    const {
      type = 'button',
      onPointerEnter,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      ...buttonRest
    } = rest as ButtonHTMLAttributes<HTMLButtonElement>;

    return (
      <button
        ref={mergedRef as (node: HTMLButtonElement | null) => void}
        type={type}
        disabled={disabled}
        data-kpi-tone={tone}
        {...lift.dataAttrs}
        onPointerEnter={(e) => {
          onPointerEnter?.(e);
          lift.handlers.onPointerEnter(e);
        }}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          lift.handlers.onPointerDown(e);
        }}
        onPointerMove={(e) => {
          onPointerMove?.(e);
          lift.handlers.onPointerMove(e);
        }}
        onPointerUp={(e) => {
          onPointerUp?.(e);
          lift.handlers.onPointerUp(e);
        }}
        onPointerCancel={(e) => {
          onPointerCancel?.(e);
          lift.handlers.onPointerCancel(e);
        }}
        onPointerLeave={(e) => {
          onPointerLeave?.(e);
          lift.handlers.onPointerLeave(e);
        }}
        className={combinedClassName}
        {...buttonRest}
      >
        {children}
      </button>
    );
  }

  const {
    onPointerEnter,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    ...divRest
  } = rest as HTMLAttributes<HTMLDivElement>;

  return (
    <div
      ref={mergedRef as (node: HTMLDivElement | null) => void}
      data-kpi-tone={tone}
      {...lift.dataAttrs}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        lift.handlers.onPointerEnter(e);
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        lift.handlers.onPointerDown(e);
      }}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        lift.handlers.onPointerMove(e);
      }}
      onPointerUp={(e) => {
        onPointerUp?.(e);
        lift.handlers.onPointerUp(e);
      }}
      onPointerCancel={(e) => {
        onPointerCancel?.(e);
        lift.handlers.onPointerCancel(e);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        lift.handlers.onPointerLeave(e);
      }}
      className={combinedClassName}
      {...divRest}
    >
      {children}
    </div>
  );
});
