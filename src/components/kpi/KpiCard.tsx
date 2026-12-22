import type { ReactNode } from 'react';
import { AnimatedCount } from './AnimatedCount';
import { KpiFreshnessBadge } from './KpiFreshnessBadge';
import { getKpiIconConfig } from './kpiIconMap';

export interface KpiComparison {
  text: string;
  tone: 'up' | 'down' | 'flat';
}

interface KpiCardProps {
  id: string;
  label: string;
  value: number | null;
  loading?: boolean;
  active?: boolean;
  helperText?: string | null;
  comparison?: KpiComparison | null;
  supportingSlot?: ReactNode;
  updatedAtIso: string | null;
  freshnessLabelOverride?: string;
  donutSlot?: ReactNode;
  className?: string;
  onClick: () => void;
}

export function KpiCard({
  id,
  label,
  value,
  loading = false,
  active = false,
  helperText = null,
  comparison = null,
  supportingSlot,
  updatedAtIso,
  freshnessLabelOverride,
  donutSlot,
  className = '',
  onClick,
}: KpiCardProps) {
  const { Icon, iconBgClass, iconTextClass, valueTextClass } = getKpiIconConfig(id);

  const comparisonToneClass =
    comparison?.tone === 'up'
      ? 'text-status-done'
      : comparison?.tone === 'down'
        ? 'text-status-cancel'
        : 'text-ink-secondary';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group relative text-left flex flex-col justify-between gap-2.5 p-3 sm:p-3.5 md:p-4 lg:p-5 rounded-[14px] md:rounded-[18px] cursor-pointer overflow-hidden min-w-0 min-h-[132px] md:min-h-[150px] ${
        active ? 'tactile-card-selected' : 'tactile-card-interactive'
      } ${className}`}
    >
      {/* Selected indicator bar */}
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px] bg-primary"
        />
      )}

      {/* 1. Ikon + nama */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`inline-flex h-8 w-8 md:h-9 md:w-9 shrink-0 items-center justify-center rounded-[10px] border transition-colors ${iconBgClass} ${iconTextClass}`}
        >
          <Icon className="h-4 w-4 md:h-[18px] md:w-[18px]" strokeWidth={1.9} />
        </span>
        <span className="font-display text-[12px] md:text-[13px] font-semibold leading-4 text-ink-secondary group-hover:text-ink truncate">
          {label}
        </span>
      </div>

      {/* 2. Angka besar (+ optional donut indicator on Total WO) */}
      <div className="flex items-center justify-between gap-2.5 min-w-0">
        {loading || value === null ? (
          <div
            aria-hidden="true"
            className="h-[30px] md:h-[38px] w-20 rounded-lg skeleton-shimmer"
          />
        ) : (
          <AnimatedCount
            value={value}
            className={`text-[26px] leading-[30px] md:text-[32px] md:leading-[38px] font-bold tracking-tight ${valueTextClass}`}
          />
        )}

        {donutSlot && (
          <div className="shrink-0">
            {loading ? (
              <div
                aria-hidden="true"
                className="h-12 w-12 rounded-full skeleton-shimmer"
              />
            ) : (
              donutSlot
            )}
          </div>
        )}
      </div>

      {/* 3. Info pendukung */}
      <div className="min-h-[18px] flex flex-col gap-1.5 text-[11.5px] leading-4 w-full">
        {loading ? (
          <span
            aria-hidden="true"
            className="inline-block h-3.5 w-28 rounded-md skeleton-shimmer"
          />
        ) : (
          <>
            {comparison ? (
              <span className={`font-code font-medium tabular-nums truncate ${comparisonToneClass}`}>
                {comparison.text}
              </span>
            ) : helperText ? (
              <span className="text-ink-secondary truncate">{helperText}</span>
            ) : (
              <span className="text-ink-muted">—</span>
            )}
            {supportingSlot}
          </>
        )}
      </div>

      {/* 4. Freshness */}
      <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-2 min-w-0 w-full">
        <KpiFreshnessBadge
          updatedAtIso={updatedAtIso}
          loading={loading}
          labelOverride={freshnessLabelOverride}
        />
      </div>
    </button>
  );
}
