import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react';
import { getBadgeCountForMenu, type BadgeCounts } from '../../hooks/useBadgeCounts';
import { useVirtualKeyboardOpen } from '../../lib/useVirtualKeyboard';
import { MenuBadge, MenuNeonDot } from '../MenuBadge';
import type { AppRole, MenuItem } from '../../types/app';
import { useOptionalThemePreference } from '../../context/ThemePreferenceCore';
import { attachLiquidGlass } from './liquidGlass';
import './liquid-glass.css';

const CANCEL_MOVE_THRESHOLD_PX = 12;
const SPRING_STIFFNESS_FACTOR = 0.14;
const SPRING_DAMPING_FACTOR = 0.72;
const SPRING_EPSILON = 0.001;
const MAX_SQUASH_STRETCH = 0.22;

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function playReleaseSpring(el: HTMLElement | null, from: number, still: boolean): void {
  if (!el || still || typeof el.animate !== 'function') return;
  el.animate(
    [
      { transform: `scale(${from})` },
      { transform: 'scale(1.09)', offset: 0.55 },
      { transform: 'scale(.97)', offset: 0.8 },
      { transform: 'scale(1)' },
    ],
    { duration: 420, easing: 'ease-out' },
  );
}

export interface InstallerFloatingGlassNavProps {
  items: MenuItem[];
  activePath: string;
  role: AppRole;
  badgeCounts: BadgeCounts;
  shortLabels: Record<string, string>;
  onSelect: (path: string) => void;
  /** Attached to the non-animated outer safe-area wrapper so ResizeObserver reads a steady height. */
  measureRef?: Ref<HTMLElement>;
}

/**
 * Liquid glass floating bottom navigation strictly for the Installer Portal.
 * Attaches edge refraction + RGB dispersion on Chromium via liquidGlass.js
 * and animates the active lens & press bounce strictly via transforms (zero re-renders per frame).
 */
export function InstallerFloatingGlassNav({
  items,
  activePath,
  role,
  badgeCounts,
  shortLabels,
  onSelect,
  measureRef,
}: InstallerFloatingGlassNavProps) {
  const keyboardOpen = useVirtualKeyboardOpen();
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  const navRef = useRef<HTMLElement | null>(null);
  const indRef = useRef<HTMLDivElement | null>(null);
  const contentRefs = useRef<Map<string, HTMLSpanElement>>(new Map());

  const activeIndex = useMemo(
    () => items.findIndex((item) => item.path === activePath),
    [activePath, items],
  );

  // Refs for zero-rerender spring motion (matches demo-nav-kaca.html)
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const lensInitializedRef = useRef(false);
  const posRef = useRef(activeIndex >= 0 ? activeIndex : 0);
  const velRef = useRef(0);
  const targetRef = useRef(activeIndex >= 0 ? activeIndex : 0);
  const rafRef = useRef<number>(0);

  // Pointer interaction guard (prevents stuck pressed states & duplicate clicks)
  const activePointerRef = useRef<{
    id: number;
    itemId: string;
    path: string;
    startX: number;
    startY: number;
    cancelled: boolean;
    down: boolean;
  } | null>(null);
  const handledByPointerPathRef = useRef<string | null>(null);
  const resetHandledTimerRef = useRef<number | null>(null);

  const themePref = useOptionalThemePreference();
  const [domDark, setDomDark] = useState<boolean>(false);
  const isDark = Boolean(themePref?.isDark) || domDark;

  useEffect(() => {
    const el = navRef.current;
    if (typeof document === 'undefined' || !el) return;
    const sync = () => {
      const root = document.documentElement;
      const dark =
        root.classList.contains('dark') ||
        root.getAttribute('data-theme') === 'dark' ||
        Boolean(el.closest('.dark, [data-theme="dark"]'));
      setDomDark(dark);
    };
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  // Attach liquid glass refraction/dispersion strictly in light mode & clean up on unmount or theme switch
  useEffect(() => {
    const el = navRef.current;
    if (!el || isDark) return;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius: 37 });
  }, [isDark]);

  const stopLoop = useCallback(() => {
    if (rafRef.current && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const drawLens = useCallback(() => {
    const ind = indRef.current;
    if (!ind) return;
    const w = ind.offsetWidth;
    if (!w) return;
    const s = Math.min(Math.abs(velRef.current) * 1.6, MAX_SQUASH_STRETCH);
    ind.style.transform = `translateX(${posRef.current * w}px) scale(${1 + s},${1 - s * 0.5})`;
  }, []);

  const stepLens = useCallback(() => {
    velRef.current =
      (velRef.current + (targetRef.current - posRef.current) * SPRING_STIFFNESS_FACTOR) *
      SPRING_DAMPING_FACTOR;
    posRef.current += velRef.current;
    drawLens();

    if (
      Math.abs(velRef.current) > SPRING_EPSILON ||
      Math.abs(targetRef.current - posRef.current) > SPRING_EPSILON
    ) {
      rafRef.current = window.requestAnimationFrame(stepLens);
    } else {
      rafRef.current = 0;
      posRef.current = targetRef.current;
      velRef.current = 0;
      drawLens();
    }
  }, [drawLens]);

  // React to OS reduced-motion preference changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
      reducedMotionRef.current = event.matches;
      if (event.matches) {
        stopLoop();
        posRef.current = targetRef.current;
        velRef.current = 0;
        drawLens();
      }
    };
    setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [drawLens, stopLoop]);

  // Animate lens via transform-only spring whenever active index changes
  useLayoutEffect(() => {
    if (activeIndex < 0) return;
    targetRef.current = activeIndex;

    if (!lensInitializedRef.current || reducedMotionRef.current) {
      lensInitializedRef.current = true;
      stopLoop();
      posRef.current = activeIndex;
      velRef.current = 0;
      drawLens();
      return;
    }

    if (!rafRef.current && typeof window !== 'undefined') {
      rafRef.current = window.requestAnimationFrame(stepLens);
    }
  }, [activeIndex, items.length, drawLens, stepLens, stopLoop]);

  // Keep lens locked accurately on resize / orientation changes
  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    const onResize = () => drawLens();
    window.addEventListener('resize', onResize, { passive: true });
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', onResize);
    }
    const ro = new ResizeObserver(onResize);
    ro.observe(navEl);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [drawLens]);

  const releaseVisualPress = useCallback((itemId: string) => {
    const contentEl = contentRefs.current.get(itemId);
    if (!contentEl) return;
    contentEl.style.transform = '';
    playReleaseSpring(contentEl, 0.86, reducedMotionRef.current);
  }, []);

  const cancelActivePress = useCallback(() => {
    const active = activePointerRef.current;
    if (!active) return;
    if (active.down) {
      active.down = false;
      releaseVisualPress(active.itemId);
    }
    active.cancelled = true;
    activePointerRef.current = null;
  }, [releaseVisualPress]);

  // Global cancellation guard so touch/scroll/blur never leaves pressed state stuck
  useEffect(() => {
    const handleScroll = () => cancelActivePress();
    const handleWindowBlur = () => cancelActivePress();
    const handleWindowPointerCancel = () => cancelActivePress();

    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pointercancel', handleWindowPointerCancel, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
    };
  }, [cancelActivePress]);

  // Cleanup animation frame & timers on unmount
  useEffect(() => {
    return () => {
      stopLoop();
      if (resetHandledTimerRef.current !== null) {
        window.clearTimeout(resetHandledTimerRef.current);
        resetHandledTimerRef.current = null;
      }
    };
  }, [stopLoop]);

  const handleTabPointerDown = (item: MenuItem, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    activePointerRef.current = {
      id: event.pointerId,
      itemId: item.id,
      path: item.path,
      startX: event.clientX,
      startY: event.clientY,
      cancelled: false,
      down: true,
    };
    handledByPointerPathRef.current = null;
    if (!reducedMotionRef.current) {
      const contentEl = contentRefs.current.get(item.id);
      if (contentEl) {
        contentEl.style.transform = 'scale(.86) translateY(2px)';
      }
    }
  };

  const handleTabPointerMove = (item: MenuItem, event: ReactPointerEvent<HTMLButtonElement>) => {
    const active = activePointerRef.current;
    if (!active || active.id !== event.pointerId || active.itemId !== item.id) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (Math.hypot(dx, dy) > CANCEL_MOVE_THRESHOLD_PX) {
      cancelActivePress();
    }
  };

  const handleTabPointerUp = (item: MenuItem, event: ReactPointerEvent<HTMLButtonElement>) => {
    const active = activePointerRef.current;
    if (!active || active.id !== event.pointerId) return;
    const shouldNavigate = !active.cancelled && active.itemId === item.id;
    if (active.down) {
      active.down = false;
      releaseVisualPress(active.itemId);
    }
    activePointerRef.current = null;

    if (!shouldNavigate) return;

    handledByPointerPathRef.current = item.path;
    if (resetHandledTimerRef.current !== null) {
      window.clearTimeout(resetHandledTimerRef.current);
    }
    resetHandledTimerRef.current = window.setTimeout(() => {
      handledByPointerPathRef.current = null;
      resetHandledTimerRef.current = null;
    }, 350);

    onSelectRef.current(item.path);
  };

  const handleTabPointerLeave = (item: MenuItem) => {
    const active = activePointerRef.current;
    if (!active || active.itemId !== item.id) return;
    cancelActivePress();
  };

  const handleTabClick = (item: MenuItem, event: ReactMouseEvent<HTMLButtonElement>) => {
    if (handledByPointerPathRef.current === item.path) {
      handledByPointerPathRef.current = null;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onSelectRef.current(item.path);
  };

  const columnCount = Math.max(1, items.length);

  return (
    <div
      ref={measureRef as Ref<HTMLDivElement>}
      data-keyboard-hidden={keyboardOpen ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-testid="installer-floating-glass-nav"
      className="mj-installer-glass-nav-wrap fixed bottom-0 left-0 right-0 z-app-chrome pointer-events-none flex justify-center px-[14px] pt-2 pb-[calc(14px+env(safe-area-inset-bottom,0px))]"
    >
      <nav
        ref={navRef}
        aria-label="Navigasi bawah installer"
        data-glass-theme={isDark ? 'dark' : 'light'}
        className="mj-installer-glass-capsule liquid-glass pointer-events-auto"
        style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
      >
        {/* Sliding specular highlight driven by --x from liquidGlass.js */}
        {!isDark && (
          <div className="mj-installer-glass-glow" aria-hidden="true">
            <i />
          </div>
        )}

        {/* Active indicator pill with spring transform */}
        <div
          ref={indRef}
          aria-hidden="true"
          className="mj-installer-glass-lens liquid-glass-lens"
          style={{
            width: `calc((100% - 14px) / ${columnCount})`,
            opacity: activeIndex >= 0 ? 1 : 0,
          }}
        />

        {items.map((item) => {
          const active = activePath === item.path;
          const Icon = item.icon;
          const badgeCount = getBadgeCountForMenu(role, item.id, badgeCounts);
          const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
          const label = shortLabels[item.id] ?? item.label;

          return (
            <button
              key={item.id}
              type="button"
              data-active={active ? 'true' : 'false'}
              aria-current={active ? 'page' : undefined}
              onPointerDown={(e) => handleTabPointerDown(item, e)}
              onPointerMove={(e) => handleTabPointerMove(item, e)}
              onPointerUp={(e) => handleTabPointerUp(item, e)}
              onPointerCancel={cancelActivePress}
              onPointerLeave={() => handleTabPointerLeave(item)}
              onClick={(e) => handleTabClick(item, e)}
              className="mj-installer-glass-tab"
            >
              <span
                ref={(node) => {
                  if (node) {
                    contentRefs.current.set(item.id, node);
                  } else {
                    contentRefs.current.delete(item.id);
                  }
                }}
                className="mj-installer-glass-btn-inner"
              >
                <span className="mj-installer-glass-icon-wrap">
                  <Icon
                    className="mj-installer-glass-icon w-[22px] h-[22px] shrink-0"
                    strokeWidth={active ? 2.15 : 1.9}
                    aria-hidden="true"
                  />
                  {showVerifDot && (
                    <MenuNeonDot visible={showVerifDot} className="-top-1 -left-1 right-auto" />
                  )}
                  <MenuBadge count={badgeCount} placement="bottom-nav" />
                </span>
                <span className="mj-installer-glass-label">{label}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
