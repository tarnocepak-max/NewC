import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { prefersReducedMotion } from './ui/GlowButton';

const LIFT_SETTLE_MS = 140;
const ACTIVATION_DEDUPE_MS = 180;
const CANCEL_MOVE_THRESHOLD_PX = 10;

type SidebarButtonState = 'idle' | 'lifted';

export interface SidebarNeonButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Keeps the solid primary active look while lifted with the neon halo behind. */
  active?: boolean;
  /** Changing this value forces lifted/hover states back to idle (e.g. when sidebar closes). */
  resetKey?: string | number | boolean;
}

/**
 * Shared tactile button for sidebar navigation items, accordion headers,
 * submenu items, and the mobile close (X) button.
 * Lifts `translateY(-2px) scale(1.018)` with a restrained purple rim on pointerdown (140ms),
 * invokes `onClick` immediately on tap while letting the lift settle asynchronously
 * (with rapid-tap deduplication so double-taps never duplicate navigation),
 * clears reliably on pointerup, pointercancel, pointerleave, scroll, window blur, and sidebar close,
 * tracks mouse-only hover via `data-hovered` (never sticky on touch), and honors
 * `prefers-reduced-motion`.
 */
export const SidebarNeonButton = forwardRef<HTMLButtonElement, SidebarNeonButtonProps>(
  function SidebarNeonButton(
    {
      active = false,
      resetKey,
      disabled = false,
      type = 'button',
      className = '',
      onClick,
      onPointerEnter,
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
    const [visualState, setVisualState] = useState<SidebarButtonState>('idle');
    const [hovered, setHovered] = useState(false);
    const localRef = useRef<HTMLButtonElement | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const startPointRef = useRef<{ x: number; y: number } | null>(null);
    const cancelledRef = useRef(false);
    const handledByPointerRef = useRef(false);
    const actionTimerRef = useRef<number | null>(null);
    const dedupeTimerRef = useRef<number | null>(null);
    const activationLockedRef = useRef(false);
    const mountedRef = useRef(true);
    const onClickRef = useRef(onClick);
    onClickRef.current = onClick;

    const setMergedRef = useCallback(
      (node: HTMLButtonElement | null) => {
        localRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref],
    );

    const clearTimer = useCallback(() => {
      if (actionTimerRef.current !== null) {
        window.clearTimeout(actionTimerRef.current);
        actionTimerRef.current = null;
      }
    }, []);

    const clearDedupeTimer = useCallback(() => {
      if (dedupeTimerRef.current !== null) {
        window.clearTimeout(dedupeTimerRef.current);
        dedupeTimerRef.current = null;
      }
      activationLockedRef.current = false;
    }, []);

    const resetAllVisuals = useCallback(
      (blurTouch = false) => {
        activePointerIdRef.current = null;
        startPointRef.current = null;
        clearTimer();
        setVisualState('idle');
        setHovered(false);
        if (blurTouch) {
          localRef.current?.blur();
        }
      },
      [clearTimer],
    );

    const cancelInteraction = useCallback(() => {
      cancelledRef.current = true;
      resetAllVisuals(true);
    }, [resetAllVisuals]);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        clearTimer();
        clearDedupeTimer();
      };
    }, [clearDedupeTimer, clearTimer]);

    // Reset immediately whenever sidebar open/close state changes
    useEffect(() => {
      cancelledRef.current = false;
      handledByPointerRef.current = false;
      resetAllVisuals(true);
    }, [resetKey, resetAllVisuals]);

    // Global safety net: cancel lifted/hover state on any scroll, pointercancel,
    // pointerup outside button, or window blur (fixes stuck glow on touch/scroll).
    useEffect(() => {
      if (visualState !== 'lifted' && !hovered) return;

      const handleAnyScroll = () => {
        cancelInteraction();
      };
      const handleWindowPointerCancel = () => {
        cancelInteraction();
      };
      const handleWindowPointerUp = (e: PointerEvent) => {
        if (activePointerIdRef.current === e.pointerId) {
          // If pointerup happened outside the button, cancel cleanly without firing action
          if (!localRef.current?.contains(e.target as Node)) {
            cancelInteraction();
          }
        } else if (e.pointerType !== 'mouse' && visualState === 'lifted' && actionTimerRef.current === null) {
          resetAllVisuals(true);
        }
      };
      const handleWindowBlur = () => {
        cancelInteraction();
      };

      window.addEventListener('scroll', handleAnyScroll, { capture: true, passive: true });
      window.addEventListener('pointercancel', handleWindowPointerCancel, { passive: true });
      window.addEventListener('pointerup', handleWindowPointerUp, { passive: true });
      window.addEventListener('blur', handleWindowBlur);
      return () => {
        window.removeEventListener('scroll', handleAnyScroll, { capture: true });
        window.removeEventListener('pointercancel', handleWindowPointerCancel);
        window.removeEventListener('pointerup', handleWindowPointerUp);
        window.removeEventListener('blur', handleWindowBlur);
      };
    }, [visualState, hovered, cancelInteraction, resetAllVisuals]);

    const dispatchActionWithLift = useCallback(
      (event: ReactMouseEvent<HTMLButtonElement>, blurAfter = false) => {
        if (disabled || activationLockedRef.current) return;
        activationLockedRef.current = true;
        if (dedupeTimerRef.current !== null) {
          window.clearTimeout(dedupeTimerRef.current);
        }
        dedupeTimerRef.current = window.setTimeout(() => {
          dedupeTimerRef.current = null;
          activationLockedRef.current = false;
        }, ACTIVATION_DEDUPE_MS);

        clearTimer();
        setHovered(false);

        if (prefersReducedMotion()) {
          resetAllVisuals(blurAfter);
          onClickRef.current?.(event);
          return;
        }

        // Invoke navigation immediately so routing never waits on decorative lift animation.
        onClickRef.current?.(event);

        if (!mountedRef.current) return;
        setVisualState('lifted');
        if (blurAfter) {
          localRef.current?.blur();
        }
        actionTimerRef.current = window.setTimeout(() => {
          actionTimerRef.current = null;
          if (!mountedRef.current) return;
          setVisualState('idle');
          setHovered(false);
        }, LIFT_SETTLE_MS);
      },
      [clearTimer, disabled, resetAllVisuals],
    );

    const handlePointerEnter = (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerEnter?.(e);
      if (disabled) return;
      if (e.pointerType === 'mouse' && !prefersReducedMotion()) {
        setHovered(true);
      }
    };

    const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(e);
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      if (e.pointerType !== 'mouse') {
        setHovered(false);
      }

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
      cancelInteraction();
    };

    const handlePointerLeave = (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerLeave?.(e);
      setHovered(false);
      if (activePointerIdRef.current !== null || actionTimerRef.current === null) {
        if (activePointerIdRef.current !== null) {
          cancelInteraction();
        } else {
          setVisualState('idle');
        }
      }
    };

    const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerUp?.(e);
      if (activePointerIdRef.current !== e.pointerId) {
        setHovered(false);
        if (actionTimerRef.current === null) {
          setVisualState('idle');
        }
        return;
      }

      activePointerIdRef.current = null;
      startPointRef.current = null;
      const isTouch = e.pointerType !== 'mouse';

      if (cancelledRef.current || disabled) {
        resetAllVisuals(isTouch);
        return;
      }

      handledByPointerRef.current = true;
      const syntheticEvent = {
        ...e,
        currentTarget: e.currentTarget,
        target: e.target,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as ReactMouseEvent<HTMLButtonElement>;
      dispatchActionWithLift(syntheticEvent, isTouch);
    };

    const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
      if (disabled) {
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
      dispatchActionWithLift(e, false);
    };

    return (
      <button
        ref={setMergedRef}
        type={type}
        disabled={disabled}
        data-state={visualState}
        data-hovered={hovered ? 'true' : undefined}
        onPointerEnter={handlePointerEnter}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        className={`sidebar-neon-btn ${active ? 'sidebar-neon-btn-active' : ''} ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
