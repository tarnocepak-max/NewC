import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';

export const GLOW_NEUTRAL_COLOR = '#CBD5E1';
export const GLOW_PRIMARY_COLOR = 'var(--color-primary)';
export const GLOW_SUCCESS_COLOR = '#15803D';
export const GLOW_WARNING_COLOR = '#B45309';
export const GLOW_DANGER_COLOR = '#BA1A1A';

/** @deprecated Alias kept for backwards compatibility; now resolves to a true neutral glow. */
export const GLOW_WHITE_COLOR = GLOW_NEUTRAL_COLOR;

export const GLOW_TOUCH_ON_DARK =
  'radial-gradient(circle, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.28) 45%, rgba(255, 255, 255, 0) 72%)';

export const GLOW_TOUCH_ON_LIGHT =
  'radial-gradient(circle, rgba(100, 116, 139, 0.26) 0%, rgba(100, 116, 139, 0.12) 45%, rgba(100, 116, 139, 0) 72%)';

export interface GlowBurstItem {
  id: number;
  x: number;
  y: number;
  outerDone: boolean;
  touchDone: boolean;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

/**
 * Reusable press-glow hook extracted from the "Simpan Approve" button animation.
 * Triggers an expanding outer glow and a radial touch-point glow on pointer down,
 * cleans up completed bursts, and honors `prefers-reduced-motion`.
 */
export function useGlowPress(disabled = false) {
  const [bursts, setBursts] = useState<GlowBurstItem[]>([]);
  const seqRef = useRef(0);
  const cleanupTimersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const removeBurst = useCallback((id: number) => {
    const timerId = cleanupTimersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      cleanupTimersRef.current.delete(id);
    }
    setBursts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const markPartDone = useCallback((id: number, part: 'outerDone' | 'touchDone') => {
    setBursts((prev) => {
      const target = prev.find((item) => item.id === id);
      if (!target) return prev;
      const nextItem = { ...target, [part]: true };
      if (nextItem.outerDone && nextItem.touchDone) {
        const timerId = cleanupTimersRef.current.get(id);
        if (timerId !== undefined) {
          window.clearTimeout(timerId);
          cleanupTimersRef.current.delete(id);
        }
        return prev.filter((item) => item.id !== id);
      }
      return prev.map((item) => (item.id === id ? nextItem : item));
    });
  }, []);

  const triggerGlow = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (disabled || prefersReducedMotion()) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const isZeroPoint = e.clientX === 0 && e.clientY === 0;
      const x = isZeroPoint ? rect.width / 2 : e.clientX - rect.left;
      const y = isZeroPoint ? rect.height / 2 : e.clientY - rect.top;
      const id = ++seqRef.current;
      setBursts((prev) => [...prev.slice(-3), { id, x, y, outerDone: false, touchDone: false }]);
      const fallbackTimer = window.setTimeout(() => removeBurst(id), 950);
      cleanupTimersRef.current.set(id, fallbackTimer);
    },
    [disabled, removeBurst],
  );

  return {
    bursts,
    triggerGlow,
    markPartDone,
    hasActiveBursts: bursts.length > 0,
  };
}

export interface GlowBurstLayersProps {
  bursts: GlowBurstItem[];
  outerGlowColor: string;
  touchGlowGradient: string;
  markPartDone: (id: number, part: 'outerDone' | 'touchDone') => void;
}

export function GlowBurstLayers({
  bursts,
  outerGlowColor,
  touchGlowGradient,
  markPartDone,
}: GlowBurstLayersProps) {
  if (bursts.length === 0) return null;
  const hasPendingTouch = bursts.some((b) => !b.touchDone);

  return (
    <>
      {bursts.map((b) =>
        b.outerDone ? null : (
          <span
            key={`outer-${b.id}`}
            aria-hidden="true"
            onAnimationEnd={() => markPartDone(b.id, 'outerDone')}
            className="glow-btn-outer"
            style={{ ['--glow-btn-color' as string]: outerGlowColor }}
          />
        ),
      )}
      {hasPendingTouch && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]"
        >
          {bursts.map((b) =>
            b.touchDone ? null : (
              <span
                key={`touch-${b.id}`}
                onAnimationEnd={() => markPartDone(b.id, 'touchDone')}
                className="glow-btn-touch"
                style={{
                  left: b.x,
                  top: b.y,
                  background: touchGlowGradient,
                }}
              />
            ),
          )}
        </span>
      )}
    </>
  );
}

export interface GlowButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Outer glow color. Defaults to neutral slate-white (#CBD5E1). */
  outerGlowColor?: string;
  /** Radial gradient for touch-point glow. */
  touchGlowGradient?: string;
  /** Set true for white/light surface buttons when no custom touchGlowGradient is given. */
  isLightSurface?: boolean;
  /** Explicit async loading state (shows spinner and locks clicks). */
  loading?: boolean;
  /** Optional label displayed next to spinner when loading. */
  loadingText?: string;
  /** Automatically show spinner and lock clicks when onClick returns a Promise. */
  trackAsync?: boolean;
  /** Inner content wrapper class (ensures label/icons stay above the glow layer). */
  contentClassName?: string;
  /** Optional clipped visual overlay rendered beneath content (z-index <= 1). */
  overlay?: ReactNode;
  /** Optional override to keep children un-wrapped when a caller already handles z-index. */
  children?: ReactNode;
}

export const GlowButton = forwardRef<HTMLButtonElement, GlowButtonProps>(function GlowButton(
  {
    outerGlowColor = GLOW_NEUTRAL_COLOR,
    touchGlowGradient,
    isLightSurface = false,
    loading = false,
    loadingText,
    trackAsync = false,
    contentClassName = 'relative z-[2] inline-flex items-center justify-center gap-1.5',
    overlay,
    className = '',
    children,
    onPointerDown,
    onClick,
    disabled,
    type = 'button',
    'aria-busy': ariaBusy,
    ...rest
  },
  ref,
) {
  const [asyncPending, setAsyncPending] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isLoading = Boolean(loading || asyncPending);
  const isDisabled = Boolean(disabled || isLoading);
  const resolvedTouchGlow =
    touchGlowGradient ?? (isLightSurface ? GLOW_TOUCH_ON_LIGHT : GLOW_TOUCH_ON_DARK);

  const { bursts, triggerGlow, markPartDone, hasActiveBursts } = useGlowPress(isDisabled);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (isDisabled || inFlightRef.current) return;
    triggerGlow(e);
  };

  const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (isDisabled || inFlightRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const result: unknown = onClick?.(e);
    if (isPromiseLike(result)) {
      inFlightRef.current = true;
      if (trackAsync) setAsyncPending(true);
      Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
        if (trackAsync && mountedRef.current) {
          setAsyncPending(false);
        }
      });
    }
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading ? true : ariaBusy}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={`glow-btn ${hasActiveBursts ? 'z-[2]' : 'z-0'} ${className}`}
      {...rest}
    >
      <GlowBurstLayers
        bursts={bursts}
        outerGlowColor={outerGlowColor}
        touchGlowGradient={resolvedTouchGlow}
        markPartDone={markPartDone}
      />
      {overlay}
      <span className={contentClassName}>
        {isLoading && loadingText !== undefined ? (
          <>
            <Loader2
              className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>{loadingText}</span>
          </>
        ) : isLoading && !loading && trackAsync ? (
          <>
            <Loader2
              className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            {children}
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
});
