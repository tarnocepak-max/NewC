import { useEffect, useState } from 'react';
import { computeProgressState, prefersReducedMotion } from '../../lib/kpiMotion';
import type { NeonBadgeVariant } from '../ui/Badge';

export interface KpiProgressBarProps {
  value: number;
  total: number;
  variant: NeonBadgeVariant;
  label: string;
  loading?: boolean;
  error?: boolean;
  className?: string;
}

export function KpiProgressBar({
  value,
  total,
  variant,
  label,
  loading = false,
  error = false,
  className = '',
}: KpiProgressBarProps) {
  const { ratio, percent, safeValue, safeTotal, isZeroDenominator } = computeProgressState(
    value,
    total,
  );
  const targetRatio = error ? 0 : ratio;

  const [visualRatio, setVisualRatio] = useState<number>(() =>
    loading || error || !prefersReducedMotion() ? 0 : targetRatio,
  );

  useEffect(() => {
    if (loading || error) {
      setVisualRatio(0);
      return;
    }

    if (prefersReducedMotion()) {
      setVisualRatio(targetRatio);
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      setVisualRatio(targetRatio);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [error, loading, targetRatio]);

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className={`h-1.5 w-full rounded-full skeleton-shimmer ${className}`}
      />
    );
  }

  const ariaMax = isZeroDenominator ? 100 : safeTotal;
  const ariaNow = error ? 0 : isZeroDenominator ? 0 : Math.min(safeValue, safeTotal);
  const valueText = error
    ? 'Data tidak tersedia'
    : isZeroDenominator
      ? '0%'
      : `${percent}% (${safeValue.toLocaleString('id-ID')} dari ${safeTotal.toLocaleString('id-ID')})`;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={ariaMax}
      aria-valuenow={ariaNow}
      aria-valuetext={valueText}
      className={`h-1.5 w-full overflow-hidden rounded-full bg-[var(--progress-track)] ${className}`}
    >
      <div
        className={`kpi-progress-fill ${variant} h-full w-full origin-left rounded-full`}
        style={{
          backgroundColor: 'var(--nb-dot)',
          transform: `scaleX(${visualRatio})`,
        }}
      />
    </div>
  );
}
