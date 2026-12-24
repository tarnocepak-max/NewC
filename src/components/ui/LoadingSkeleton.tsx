export type LoadingSkeletonVariant = 'card' | 'list' | 'block' | 'line';

export interface LoadingSkeletonProps {
  variant?: LoadingSkeletonVariant;
  count?: number;
  heightClass?: string;
  className?: string;
  ariaLabel?: string;
}

export function LoadingSkeleton({
  variant = 'card',
  count = 3,
  heightClass,
  className = '',
  ariaLabel = 'Memuat data...',
}: LoadingSkeletonProps) {
  if (variant === 'line') {
    return (
      <div role="status" aria-label={ariaLabel} className={`space-y-2 ${className}`}>
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className={`${heightClass || 'h-4'} rounded-[8px] skeleton-shimmer ${
              idx === count - 1 && count > 1 ? 'w-3/4' : 'w-full'
            }`}
          />
        ))}
      </div>
    );
  }

  if (variant === 'block') {
    return (
      <div
        role="status"
        aria-label={ariaLabel}
        className={`${heightClass || 'h-[120px]'} w-full rounded-[14px] skeleton-shimmer ${className}`}
      />
    );
  }

  if (variant === 'list') {
    return (
      <div role="status" aria-label={ariaLabel} className={`space-y-2 ${className}`}>
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="tactile-card rounded-[14px] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="h-4 w-32 rounded-[6px] skeleton-shimmer" />
              <div className="h-6 w-20 rounded-[8px] skeleton-shimmer" />
            </div>
            <div className="h-4 w-48 rounded-[6px] skeleton-shimmer" />
            <div className="h-3.5 w-36 rounded-[6px] skeleton-shimmer" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div role="status" aria-label={ariaLabel} className={`space-y-2.5 ${className}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`${heightClass || 'h-[112px]'} w-full rounded-[14px] skeleton-shimmer border border-border/60`}
        />
      ))}
    </div>
  );
}
