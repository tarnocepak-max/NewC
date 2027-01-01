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
import { prefersReducedMotion } from './ui/GlowButton';
import { useOptionalThemePreference } from '../context/ThemePreferenceCore';
import { attachLiquidGlass } from './installer/liquidGlass';

const PRESS_DURATION_MS = 130;
const CANCEL_MOVE_THRESHOLD_PX = 10;
const GHOST_CLICK_GUARD_MS = 400;
const GHOST_CLICK_RADIUS_PX = 16;

type TopBarButtonState = 'idle' | 'lifted' | 'pressing';

let clearActiveGhostGuard: (() => void) | null = null;

function suppressNextTouchCompatEvents(x: number, y: number): void {
  clearActiveGhostGuard?.();
  if (typeof document === 'undefined') return;

  let timer: number | null = null;
  const cleanup = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    document.removeEventListener('mousedown', onCompatMouse, true);
    document.removeEventListener('mouseup', onCompatMouse, true);
    document.removeEventListener('click', onCompatMouse, true);
    document.removeEventListener('pointerdown', cleanup, true);
    if (clearActiveGhostGuard === cleanup) {
      clearActiveGhostGuard = null;
    }
  };

  const onCompatMouse = (ev: MouseEvent) => {
    // Only swallow compatibility mouse/click events from this touch tap; never block keyboard/AT clicks.
    if (ev.detail === 0) return;
    if (Math.hypot(ev.clientX - x, ev.clientY - y) > GHOST_CLICK_RADIUS_PX) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (ev.type === 'click') {
      cleanup();
    }
  };

  document.addEventListener('mousedown', onCompatMouse, true);
  document.addEventListener('mouseup', onCompatMouse, true);
  document.addEventListener('click', onCompatMouse, true);
  document.addEventListener('pointerdown', cleanup, true);
  timer = window.setTimeout(cleanup, GHOST_CLICK_GUARD_MS);
  clearActiveGhostGuard = cleanup;
}

function isDomDarkMode(el: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  if (root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark') {
    return true;
  }
  return Boolean(el?.closest('.dark, [data-theme="dark"]'));
}

export interface FloatingTopBarProps {
  children: ReactNode;
  /** Layout positioning: sticky inside normal flow (default) or fixed at viewport top. */
  position?: 'sticky' | 'fixed';
  /** Extra classes applied to the outer positioning wrapper. */
  wrapperClassName?: string;
  /** Extra classes applied to the floating pill header element. */
  className?: string;
  /** Accessible label for the header landmark. */
  ariaLabel?: string;
  /** Optional max width for the inner row inside the floating bar. */
  innerMaxWidthClassName?: string;
  /** Extra classes applied to the inner flex row. */
  innerClassName?: string;
}

/**
 * Shared floating, sticky top bar chrome used across all roles and pages.
 * Keeps `10px` horizontal margin, `8px + safe-area` top offset, `22px` radius,
 * `8px` padding, translucent white surface with `12px` backdrop blur,
 * border `#E6DEF7`, shadow `0 10px 28px rgba(76,29,149,0.18)`, and
 * `overflow: visible` so button neon glows are never clipped.
 */
export function FloatingTopBar({
  children,
  position = 'sticky',
  wrapperClassName = '',
  className = '',
  ariaLabel,
  innerMaxWidthClassName = '',
  innerClassName = '',
}: FloatingTopBarProps) {
  const headerRef = useRef<HTMLElement | null>(null);
  const themePref = useOptionalThemePreference();
  const [domDark, setDomDark] = useState<boolean>(false);
  const isDark = Boolean(themePref?.isDark) || domDark;

  useEffect(() => {
    const el = headerRef.current;
    if (typeof document === 'undefined' || !el) return;
    const sync = () => setDomDark(isDomDarkMode(el));
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || isDark) return;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius: 22 });
  }, [isDark]);

  const positionClasses =
    position === 'fixed'
      ? 'fixed top-0 left-0 right-0 z-app-chrome'
      : 'sticky top-0 z-chrome-popover';

  return (
    <div
      className={`${positionClasses} pt-[calc(8px+env(safe-area-inset-top))] px-[10px] pointer-events-none shrink-0 overflow-visible ${wrapperClassName}`}
    >
      <header
        ref={headerRef}
        aria-label={ariaLabel}
        data-topbar-theme={isDark ? 'dark' : 'light'}
        className={`floating-topbar pointer-events-auto relative overflow-visible w-full ${className}`}
      >
        {!isDark && (
          <div className="floating-topbar-fx" aria-hidden="true">
            <span className="floating-topbar-sheen" />
            <span className="floating-topbar-glow" />
          </div>
        )}
        <div
          className={`relative z-[1] flex items-center justify-between gap-2 overflow-visible ${innerMaxWidthClassName} ${innerClassName}`}
        >
          {children}
        </div>
      </header>
    </div>
  );
}

export interface TopBarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Allow button to widen past 44px when showing a desktop text label. */
  fitContent?: boolean;
  /** Active/selected visual hint (optional). */
  active?: boolean;
  /** Optional custom visual surface override (e.g., circular avatar badge). */
  bare?: boolean;
}

/**
 * Shared top bar button (44x44px, radius 14px) with dedicated neon purple
 * lift-on-touch & inward-press animation. Never wraps or stacks `GlowButton`.
 */
export const TopBarButton = forwardRef<HTMLButtonElement, TopBarButtonProps>(function TopBarButton(
  {
    fitContent = false,
    active = false,
    bare = false,
    disabled = false,
    type = 'button',
    className = '',
    onClick,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    children,
    ...rest
  },
  ref,
) {
  const [visualState, setVisualState] = useState<TopBarButtonState>('idle');
  const activePointerIdRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const cancelledRef = useRef(false);
  const handledByPointerRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  const clearTimers = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const invokeAction = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    if (inFlightRef.current) return;
    const handler = onClickRef.current;
    if (!handler) return;
    const result: unknown = handler(event);
    if (
      result !== null &&
      (typeof result === 'object' || typeof result === 'function') &&
      typeof (result as { then?: unknown }).then === 'function'
    ) {
      inFlightRef.current = true;
      Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
      });
    }
  }, []);

  const releaseCapture = useCallback((el: HTMLButtonElement | null, pointerId: number | null) => {
    if (!el || pointerId === null) return;
    try {
      if (typeof el.releasePointerCapture === 'function') {
        if (typeof el.hasPointerCapture !== 'function' || el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      }
    } catch {
      // Ignore if pointer capture is unavailable or already released.
    }
  }, []);

  const cancelInteraction = useCallback(
    (el?: HTMLButtonElement | null) => {
      const pointerId = activePointerIdRef.current;
      activePointerIdRef.current = null;
      startPointRef.current = null;
      handledByPointerRef.current = false;
      cancelledRef.current = true;
      releaseCapture(el ?? null, pointerId);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      setVisualState('idle');
    },
    [releaseCapture],
  );

  const startPressVisual = useCallback(() => {
    clearTimers();
    if (prefersReducedMotion()) {
      setVisualState('idle');
    } else {
      setVisualState('pressing');
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        if (mountedRef.current) {
          setVisualState('idle');
        }
      }, PRESS_DURATION_MS);
    }
  }, [clearTimers]);

  const triggerPressAndAction = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (disabled || inFlightRef.current) return;
      startPressVisual();

      // Action runs immediately; tactile press settles independently.
      invokeAction(event);
    },
    [disabled, invokeAction, startPressVisual],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (disabled || inFlightRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      releaseCapture(e.currentTarget, activePointerIdRef.current);
    }

    cancelledRef.current = false;
    handledByPointerRef.current = false;
    activePointerIdRef.current = e.pointerId;
    startPointRef.current = { x: e.clientX, y: e.clientY };

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable or rejected (e.g. synthetic events).
    }

    if (!prefersReducedMotion()) {
      setVisualState('lifted');
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(e);
    if (activePointerIdRef.current !== e.pointerId || !startPointRef.current) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;
    if (Math.hypot(dx, dy) > CANCEL_MOVE_THRESHOLD_PX) {
      cancelInteraction(e.currentTarget);
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerCancel?.(e);
    if (activePointerIdRef.current === e.pointerId) {
      cancelInteraction(e.currentTarget);
    }
  };

  const handlePointerLeave = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(e);
    // Do not cancel an active interaction on pointerleave; CSS lift or slight edge jitter
    // can fire pointerleave before pointerup. Drag (>10px) and pointercancel handle cancellation.
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerUp?.(e);
    if (activePointerIdRef.current !== e.pointerId) return;

    const pointerId = activePointerIdRef.current;
    activePointerIdRef.current = null;
    startPointRef.current = null;
    releaseCapture(e.currentTarget, pointerId);

    if (cancelledRef.current || disabled || inFlightRef.current) {
      cancelledRef.current = false;
      handledByPointerRef.current = false;
      setVisualState('idle');
      return;
    }

    // For touch/pen, guard the follow-up compatibility mousedown/mouseup/click so unmounting
    // the Search trigger inside pointerup cannot immediately click the newly mounted Close button.
    if (e.pointerType !== 'mouse') {
      suppressNextTouchCompatEvents(e.clientX, e.clientY);
    }

    // Execute right on pointerup so action & tactile feedback start with zero delay,
    // and mark handledByPointerRef so any follow-up synthetic click is suppressed.
    handledByPointerRef.current = true;
    const syntheticEvent = {
      ...e,
      currentTarget: e.currentTarget,
      target: e.target,
      preventDefault: () => {},
      stopPropagation: () => {},
    } as unknown as ReactMouseEvent<HTMLButtonElement>;
    triggerPressAndAction(syntheticEvent);
  };

  const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (disabled || inFlightRef.current) {
      cancelledRef.current = false;
      handledByPointerRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const isPointerClick = e.detail > 0;

    if (cancelledRef.current) {
      cancelledRef.current = false;
      handledByPointerRef.current = false;
      if (isPointerClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    if (handledByPointerRef.current) {
      handledByPointerRef.current = false;
      if (isPointerClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    // Keyboard activation (Enter / Space), assistive tech click, or touch/pen tap click.
    e.preventDefault();
    triggerPressAndAction(e);
  };

  const sizeClasses = fitContent
    ? 'h-[44px] min-h-[44px] min-w-[44px]'
    : 'w-[44px] h-[44px] min-w-[44px] min-h-[44px]';

  const surfaceClasses = bare
    ? 'topbar-btn topbar-btn-bare'
    : `topbar-btn ${active ? 'topbar-btn-active' : ''}`;

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      data-state={visualState}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      className={`${surfaceClasses} ${sizeClasses} rounded-[14px] inline-flex items-center justify-center shrink-0 select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});
