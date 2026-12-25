import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  REPORT_KPI_PERIOD_OPTIONS,
  REPORT_RESULT_BADGE_VARIANT,
  REPORT_RESULT_LABELS,
  REPORT_RESULT_VALUES,
  type ReportKpiPeriod,
  type ReportPeriodRange,
  type ReportResultCounts,
} from '../../lib/reportResultKpi';
import { computeProgressState } from '../../lib/kpiMotion';
import { formatDateWIB } from '../../lib/date';
import { AnimatedCount } from './AnimatedCount';
import { KpiProgressBar } from './KpiProgressBar';
import type { ReportResultType } from '../../types/app';

const RESULT_ICONS: Record<ReportResultType, LucideIcon> = {
  done: CheckCircle2,
  pending: PauseCircle,
  cancel: XCircle,
  reschedule: CalendarClock,
};

interface ReportResultKpiSectionProps {
  period: ReportKpiPeriod;
  periodRange: ReportPeriodRange;
  counts: ReportResultCounts | null;
  loading: boolean;
  error: string | null;
  onPeriodChange: (next: ReportKpiPeriod) => void;
  onSelectResult: (result: ReportResultType) => void;
  onRetry: () => void;
}

export function ReportResultKpiSection({
  period,
  periodRange,
  counts,
  loading,
  error,
  onPeriodChange,
  onSelectResult,
  onRetry,
}: ReportResultKpiSectionProps) {
  const rangeSummary =
    periodRange.from === periodRange.to
      ? formatDateWIB(periodRange.from)
      : `${formatDateWIB(periodRange.from)} – ${formatDateWIB(periodRange.to)}`;

  const totalAllResults = counts
    ? counts.done + counts.pending + counts.cancel + counts.reschedule
    : 0;

  return (
    <section
      aria-label={`Hasil report installer (${periodRange.label}, ${rangeSummary} WIB)`}
      className="space-y-3"
    >
      {/* Header + Pemilih Periode WIB */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-[14px] font-semibold text-ink leading-5">
            Hasil Report
          </h2>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Report terbaru per WO · {rangeSummary} WIB
          </p>
        </div>

        <div
          role="group"
          aria-label="Periode hasil report"
          className="inline-flex items-center gap-1 p-1 rounded-[12px] border border-border bg-surface shadow-[var(--shadow-tactile-control)]"
        >
          {REPORT_KPI_PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPeriodChange(opt.id)}
                className={`min-h-[34px] md:min-h-[30px] px-3 rounded-[9px] text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'tactile-control-active'
                    : 'text-ink-secondary hover:text-ink hover:bg-hover/60 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error state (fail-closed: tidak menampilkan angka 0 palsu) */}
      {error && (
        <div
          role="alert"
          className="tactile-card rounded-[14px] border-status-cancel-border bg-status-cancel-bg px-4 py-3 text-[13px] text-status-cancel flex flex-wrap items-center justify-between gap-3"
        >
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[10px] border border-status-cancel-border bg-surface text-status-cancel text-[12px] font-semibold cursor-pointer hover:bg-hover shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Grid 2x2 di HP, 4 kolom di desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-3.5 items-stretch">
        {REPORT_RESULT_VALUES.map((result) => {
          const Icon = RESULT_ICONS[result];
          const label = REPORT_RESULT_LABELS[result];
          const neonVariant = REPORT_RESULT_BADGE_VARIANT[result];
          const rawValue = counts ? counts[result] : null;
          const showSkeleton = loading;
          const showErrorDash = !loading && Boolean(error);
          const { percent } = computeProgressState(rawValue ?? 0, totalAllResults);

          return (
            <button
              key={result}
              type="button"
              onClick={() => onSelectResult(result)}
              aria-label={`Lihat Tiket WO hasil report ${label}, periode ${periodRange.label}${
                showSkeleton || showErrorDash || rawValue === null
                  ? ''
                  : `, jumlah ${rawValue} (${percent}% dari total)`
              }`}
              className={`${neonVariant} group relative text-left flex flex-col justify-between gap-2.5 p-3.5 sm:p-4 rounded-[14px] md:rounded-[18px] border border-[var(--nb-border)] bg-[var(--nb-bg)] text-[var(--nb-fg)] shadow-[inset_0_1px_0_0_var(--nb-inner),0_2px_10px_-3px_var(--nb-glow)] backdrop-blur-[6px] cursor-pointer overflow-hidden min-w-0 min-h-[124px] md:min-h-[138px] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_0_var(--nb-inner),0_8px_18px_-5px_var(--nb-glow)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-primary`}
            >
              {/* Baris atas: Ikon + Label + Indikator klik */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--nb-border)] bg-[var(--nb-inner)] text-[var(--nb-fg)]"
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="font-display text-[12px] md:text-[13px] font-bold uppercase tracking-[0.06em] truncate text-[var(--nb-fg)]">
                    {label}
                  </span>
                </div>
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 opacity-60 transition-transform duration-150 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </div>

              {/* Baris tengah: Angka utama + persen porsi */}
              <div className="flex items-baseline justify-between gap-2 min-w-0 min-h-[34px] md:min-h-[40px]">
                {showSkeleton ? (
                  <div
                    aria-hidden="true"
                    className="h-[32px] md:h-[38px] w-16 rounded-lg skeleton-shimmer"
                  />
                ) : showErrorDash || rawValue === null ? (
                  <span className="font-code text-[28px] leading-[32px] md:text-[34px] md:leading-[38px] font-bold tabular-nums opacity-70">
                    —
                  </span>
                ) : (
                  <AnimatedCount
                    value={rawValue}
                    className="text-[28px] leading-[32px] md:text-[34px] md:leading-[38px] font-bold tracking-tight text-[var(--nb-fg)] [text-shadow:var(--nb-text-glow)]"
                  />
                )}

                {showSkeleton ? (
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-10 rounded-md skeleton-shimmer hidden sm:inline-block"
                  />
                ) : showErrorDash || rawValue === null ? (
                  <span className="text-[11px] font-code font-semibold opacity-60 hidden sm:inline">
                    —
                  </span>
                ) : (
                  <AnimatedCount
                    value={percent}
                    suffix="%"
                    className="text-[11px] font-semibold opacity-80 hidden sm:inline"
                  />
                )}
              </div>

              {/* Baris bawah: Progress bar porsi terhadap total keempat hasil report */}
              <KpiProgressBar
                value={rawValue ?? 0}
                total={totalAllResults}
                variant={neonVariant}
                loading={showSkeleton}
                error={showErrorDash || rawValue === null}
                label={`Porsi hasil report ${label}: ${rawValue ?? 0} dari ${totalAllResults} report`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
