import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../lib/kpiMotion';

export interface SlidingTabItem<T extends string> {
  id: T;
  label: ReactNode;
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
 * Tidak bergantung pada library eksternal dan menghormati prefers-reduced-motion.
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

  const reduceMotion = prefersReducedMotion();

  const isPill = variant === 'pill';
  const containerClass = isPill
    ? 'relative inline-flex items-center gap-1 p-1 rounded-[12px] bg-secondary border border-border overflow-x-auto max-w-full'
    : 'relative flex items-center gap-5 sm:gap-6 overflow-x-auto max-w-full';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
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
            ? 'px-3.5 min-h-[40px] rounded-[10px] text-[12.5px] font-medium'
            : 'px-3.5 min-h-[44px] rounded-[10px] text-[13px] font-medium'
          : size === 'sm'
            ? 'min-h-[44px] text-[13px] font-medium'
            : 'min-h-[44px] md:min-h-0 py-2.5 text-[13px] font-display font-semibold';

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
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center justify-center whitespace-nowrap cursor-pointer shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${
              active
                ? 'text-primary'
                : isPill
                  ? 'text-ink-secondary hover:text-ink'
                  : 'text-ink-muted hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
