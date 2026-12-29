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
const ACTION_DELAY_MS = 180;
const CANCEL_MOVE_THRESHOLD_PX = 10;

type TopBarButtonState = 'idle' | 'lifted' | 'pressing';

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
  const actionTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  const clearTimers = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (actionTimerRef.current !== null) {
      window.clearTimeout(actionTimerRef.current);
      actionTimerRef.current = null;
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

  const cancelInteraction = useCallback(() => {
    activePointerIdRef.current = null;
    startPointRef.current = null;
    cancelledRef.current = true;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setVisualState('idle');
  }, []);

  const schedulePressAndAction = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (disabled || inFlightRef.current) return;
      clearTimers();

      if (prefersReducedMotion()) {
        setVisualState('idle');
        invokeAction(event);
        return;
      }

      setVisualState('pressing');
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        if (mountedRef.current) {
          setVisualState('idle');
        }
      }, PRESS_DURATION_MS);

      actionTimerRef.current = window.setTimeout(() => {
        actionTimerRef.current = null;
        if (mountedRef.current) {
          invokeAction(event);
        }
      }, ACTION_DELAY_MS);
    },
    [clearTimers, disabled, invokeAction],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (disabled || inFlightRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    cancelledRef.current = false;
    handledByPointerRef.current = false;
    activePointerIdRef.current = e.pointerId;
    startPointRef.current = { x: e.clientX, y: e.clientY };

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
      cancelInteraction();
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerCancel?.(e);
    if (activePointerIdRef.current === e.pointerId || activePointerIdRef.current !== null) {
      cancelInteraction();
    }
  };

  const handlePointerLeave = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(e);
    if (activePointerIdRef.current === e.pointerId || activePointerIdRef.current !== null) {
      cancelInteraction();
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    onPointerUp?.(e);
    if (activePointerIdRef.current !== e.pointerId) return;

    activePointerIdRef.current = null;
    startPointRef.current = null;

    if (cancelledRef.current || disabled || inFlightRef.current) {
      setVisualState('idle');
      return;
    }

    // Wait for the browser's click event? On mobile touch + mouse we schedule right on
    // pointerup so the 130ms press + 180ms action sequence starts immediately with zero lag,
    // and mark handledByPointerRef so the follow-up synthetic click is suppressed.
    handledByPointerRef.current = true;
    const syntheticEvent = {
      ...e,
      currentTarget: e.currentTarget,
      target: e.target,
      preventDefault: () => {},
      stopPropagation: () => {},
    } as unknown as ReactMouseEvent<HTMLButtonElement>;
    schedulePressAndAction(syntheticEvent);
  };

  const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (disabled || inFlightRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (cancelledRef.current) {
      cancelledRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (handledByPointerRef.current) {
      handledByPointerRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Keyboard activation (Enter / Space) or assistive tech click
    e.preventDefault();
    schedulePressAndAction(e);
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
