import type { ReactNode } from 'react';
import type { NeonBadgeVariant } from '../ui/Badge';
import { AnimatedCount } from './AnimatedCount';
import { KpiFreshnessBadge } from './KpiFreshnessBadge';
import { KpiProgressBar } from './KpiProgressBar';
import { KpiLiftBox } from './KpiLiftBox';
import { getKpiIconConfig } from './kpiIconMap';

export interface KpiComparison {
  text: string;
  tone: 'up' | 'down' | 'flat';
}

export interface KpiCardProgress {
  value: number;
  total: number;
  variant: NeonBadgeVariant;
  label: string;
}

interface KpiCardProps {
  id: string;
  label: string;
  value: number | null;
  loading?: boolean;
  error?: boolean;
  active?: boolean;
  helperText?: string | null;
  comparison?: KpiComparison | null;
  progress?: KpiCardProgress | null;
  supportingSlot?: ReactNode;
  updatedAtIso: string | null;
  freshnessLabelOverride?: string;
  donutSlot?: ReactNode;
  className?: string;
  onClick?: () => void;
}

export function KpiCard({
  id,
  label,
  value,
  loading = false,
  error = false,
  active = false,
  helperText = null,
  comparison = null,
  progress = null,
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

  const showErrorDash = !loading && (error || value === null);

  const cardClassName = `kpi-glass-card group relative text-left flex flex-col justify-between gap-2.5 p-3 sm:p-3.5 md:p-4 lg:p-5 rounded-[16px] md:rounded-[20px] overflow-visible min-w-0 min-h-[144px] md:min-h-[164px] ${
    onClick ? 'cursor-pointer' : 'cursor-default'
  } ${active ? 'tactile-card-selected' : 'tactile-card-interactive'} ${className}`;

  const content = (
    <>
      {/* Selected indicator bar — luminous hardware light-catch */}
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px] rounded-t-[16px] md:rounded-t-[20px] bg-gradient-to-r from-[#527BFF] via-[#8060E8] to-[#65DDF5]"
        />
      )}

      {/* 1. Ikon + nama */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`inline-flex h-8 w-8 md:h-9 md:w-9 shrink-0 items-center justify-center rounded-[11px] border shadow-[inset_0_1px_0_rgba(255,255,255,0.88),0_2px_8px_-2px_rgba(39,51,77,0.08)] transition-colors ${iconBgClass} ${iconTextClass}`}
        >
          <Icon className="h-4 w-4 md:h-[18px] md:w-[18px]" strokeWidth={1.9} />
        </span>
        <span className="font-display text-[12px] md:text-[13px] font-semibold leading-4 text-[#75829B] group-hover:text-[#27334D] truncate">
          {label}
        </span>
      </div>

      {/* 2. Angka besar (+ optional donut indicator on Total WO) */}
      <div className="flex items-center justify-between gap-2.5 min-w-0 min-h-[34px] md:min-h-[42px]">
        {loading ? (
          <div
            aria-hidden="true"
            className="h-[30px] md:h-[38px] w-20 rounded-lg skeleton-shimmer"
          />
        ) : error || value === null ? (
          <span className="font-display text-[26px] leading-[30px] md:text-[32px] md:leading-[38px] font-extrabold tracking-tight text-ink-muted tabular-nums">
            —
          </span>
        ) : (
          <AnimatedCount
            value={value}
            className={`text-[26px] leading-[30px] md:text-[32px] md:leading-[38px] font-extrabold tracking-tight ${valueTextClass}`}
          />
        )}

        {donutSlot && (
          <div className="shrink-0">
            {loading ? (
              <div
                aria-hidden="true"
                className="h-[50px] w-[50px] rounded-full skeleton-shimmer"
              />
            ) : error ? (
              <div
                aria-hidden="true"
                className="h-[50px] w-[50px] rounded-full border-4 border-border/70 bg-transparent flex items-center justify-center text-[10px] font-code text-ink-muted"
              >
                —
              </div>
            ) : (
              donutSlot
            )}
          </div>
        )}
      </div>

      {/* 3. Info pendukung (+ optional progress bar berbasis token Badge) */}
      <div className="min-h-[18px] flex flex-col gap-1.5 text-[11.5px] leading-4 w-full">
        {loading ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block h-4 w-28 rounded-md skeleton-shimmer"
            />
            {progress && (
              <KpiProgressBar
                value={0}
                total={0}
                variant={progress.variant}
                label={progress.label}
                loading
              />
            )}
          </>
        ) : showErrorDash ? (
          <>
            <span className="text-ink-muted truncate">Data gagal dimuat</span>
            {progress && (
              <KpiProgressBar
                value={0}
                total={0}
                variant={progress.variant}
                label={progress.label}
                error
              />
            )}
          </>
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
            {progress && (
              <KpiProgressBar
                value={progress.value}
                total={progress.total}
                variant={progress.variant}
                label={progress.label}
              />
            )}
            {supportingSlot}
          </>
        )}
      </div>

      {/* 4. Freshness */}
      <div className="pt-2 border-t border-[#527BFF]/12 flex items-center justify-between gap-2 min-w-0 w-full">
        <KpiFreshnessBadge
          updatedAtIso={updatedAtIso}
          loading={loading}
          labelOverride={freshnessLabelOverride}
        />
      </div>
    </>
  );

  if (!onClick) {
    return (
      <KpiLiftBox tone="surface" className={cardClassName}>
        {content}
      </KpiLiftBox>
    );
  }

  return (
    <KpiLiftBox
      tone="surface"
      onClick={onClick}
      aria-pressed={active}
      className={cardClassName}
    >
      {content}
    </KpiLiftBox>
  );
}
