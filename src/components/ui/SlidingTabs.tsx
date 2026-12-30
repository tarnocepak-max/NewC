import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { prefersReducedMotion } from '../../lib/kpiMotion';

export interface SlidingTabItem<T extends string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  count?: number | ReactNode;
  disabled?: boolean;
}

export interface SlidingTabsProps<T extends string> {
  items: ReadonlyArray<SlidingTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  variant?: 'underline' | 'pill';
  size?: 'sm' | 'md';
  className?: string;
}

interface IndicatorMetrics {
  left: number;
  width: number;
  ready: boolean;
}

/**
 * Tab bar ringan dengan indikator aktif bergeser memakai transform/opacity.
 * Mendukung navigasi keyboard (ArrowLeft/ArrowRight/Home/End), ikon, counter,
 * serta menghormati prefers-reduced-motion.
 */
export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'underline',
  size = 'md',
  className = '',
}: SlidingTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<IndicatorMetrics>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeBtn = buttonRefs.current.get(value);
    if (!container || !activeBtn) return;

    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: true },
    );
  }, [value]);

  useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    return () => observer.disconnect();
  }, [items.length, measure]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const enabledItems = items.filter((item) => !item.disabled);
    if (enabledItems.length === 0) return;

    const currentIndex = enabledItems.findIndex((item) => item.id === value);
    let nextItem: SlidingTabItem<T> | undefined;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextItem = enabledItems[(currentIndex + 1 + enabledItems.length) % enabledItems.length];
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextItem = enabledItems[(currentIndex - 1 + enabledItems.length) % enabledItems.length];
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextItem = enabledItems[0];
    } else if (e.key === 'End') {
      e.preventDefault();
      nextItem = enabledItems[enabledItems.length - 1];
    }

    if (nextItem) {
      onChange(nextItem.id);
      buttonRefs.current.get(nextItem.id)?.focus();
    }
  };

  const reduceMotion = prefersReducedMotion();

  const isPill = variant === 'pill';
  const containerClass = isPill
    ? 'sliding-tab-track-pill relative inline-flex items-center gap-1 overflow-x-auto max-w-full'
    : 'relative flex items-center gap-5 sm:gap-6 overflow-x-auto max-w-full';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`${containerClass} ${className}`}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          data-reduced-motion={reduceMotion ? 'true' : 'false'}
          className={
            isPill
              ? 'sliding-tab-indicator sliding-tab-indicator-pill'
              : 'sliding-tab-indicator sliding-tab-indicator-underline'
          }
          style={{
            transform: `translate3d(${indicator.left}px, 0, 0)`,
            width: `${indicator.width}px`,
          }}
        />
      )}

      {items.map((item) => {
        const active = item.id === value;
        const sizeClass = isPill
          ? size === 'sm'
            ? 'px-3.5 min-h-[44px] sm:min-h-[38px] rounded-[12px] text-[12.5px] font-semibold gap-1.5'
            : 'px-4 min-h-[44px] rounded-[12px] text-[13px] font-semibold gap-2'
          : size === 'sm'
            ? 'min-h-[44px] text-[13px] font-semibold gap-1.5'
            : 'min-h-[44px] md:min-h-0 py-2.5 text-[13px] font-display font-semibold gap-2';

        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) buttonRefs.current.set(item.id, el);
              else buttonRefs.current.delete(item.id);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center justify-center whitespace-nowrap cursor-pointer shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-outline disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${
              active
                ? isPill
                  ? 'text-white'
                  : 'text-[var(--color-accent-text)]'
                : isPill
                  ? 'text-ink-secondary hover:text-ink'
                  : 'text-ink-muted hover:text-ink'
            }`}
          >
            {item.icon && <span className="inline-flex shrink-0">{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-bold tabular-nums leading-none ${
                  active
                    ? isPill
                      ? 'bg-white/20 text-white'
                      : 'bg-primary-soft text-[var(--color-accent-text)]'
                    : 'bg-ink/6 text-ink-secondary'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
