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
  DISPATCH_OUTCOME_BADGE_VARIANT,
  DISPATCH_OUTCOME_LABELS,
  DISPATCH_OUTCOME_VALUES,
  REPORT_KPI_PERIOD_OPTIONS,
  type DispatchOutcome,
  type DispatchOutcomeCounts,
  type ReportKpiPeriod,
  type ReportPeriodRange,
} from '../../lib/reportResultKpi';
import { computeProgressState } from '../../lib/kpiMotion';
import { formatDateWIB } from '../../lib/date';
import { AnimatedCount } from './AnimatedCount';
import { KpiProgressBar } from './KpiProgressBar';
import { KpiLiftBox } from './KpiLiftBox';

const OUTCOME_ICONS: Record<DispatchOutcome, LucideIcon> = {
  done: CheckCircle2,
  pending: PauseCircle,
  cancelled: XCircle,
  reschedule: CalendarClock,
};

interface ReportResultKpiSectionProps {
  period: ReportKpiPeriod;
  periodRange: ReportPeriodRange;
  counts: DispatchOutcomeCounts | null;
  loading: boolean;
  error: string | null;
  interactive?: boolean;
  onPeriodChange: (next: ReportKpiPeriod) => void;
  onSelectOutcome: (outcome: DispatchOutcome) => void;
  onRetry: () => void;
}

export function ReportResultKpiSection({
  period,
  periodRange,
  counts,
  loading,
  error,
  interactive = true,
  onPeriodChange,
  onSelectOutcome,
  onRetry,
}: ReportResultKpiSectionProps) {
  const rangeSummary =
    periodRange.from === periodRange.to
      ? formatDateWIB(periodRange.from)
      : `${formatDateWIB(periodRange.from)} – ${formatDateWIB(periodRange.to)}`;

  const totalAllOutcomes = counts
    ? counts.done + counts.pending + counts.cancelled + counts.reschedule
    : 0;

  return (
    <section
      aria-label={`Hasil Approval Dispatch (${periodRange.label}, ${rangeSummary} WIB)`}
      className="kpi-glass-section space-y-3"
    >
      {/* Header + Pemilih Periode WIB */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="font-display text-[14px] font-semibold text-[#27334D] leading-5">
            Hasil Approval Dispatch
          </h2>
          <p className="text-[12px] text-[#75829B] tabular-nums">
            Keputusan Dispatch per WO · {rangeSummary} WIB
          </p>
        </div>

        <div
          role="group"
          aria-label="Periode hasil approval dispatch"
          className="kpi-glass-period-track inline-flex items-center gap-1 p-1 rounded-[13px]"
        >
          {REPORT_KPI_PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPeriodChange(opt.id)}
                className={`btn-press min-h-[34px] md:min-h-[30px] px-3 rounded-[9px] text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'kpi-glass-period-active'
                    : 'text-[#75829B] hover:text-[#27334D] hover:bg-white/60 border border-transparent'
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
            className="btn-press inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[10px] border border-status-cancel-border bg-surface text-status-cancel text-[12px] font-semibold cursor-pointer hover:bg-hover shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Grid 2x2 di HP, 4 kolom di desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-3.5 items-stretch">
        {DISPATCH_OUTCOME_VALUES.map((outcome) => {
          const Icon = OUTCOME_ICONS[outcome];
          const label = DISPATCH_OUTCOME_LABELS[outcome];
          const neonVariant = DISPATCH_OUTCOME_BADGE_VARIANT[outcome];
          const rawValue = counts ? counts[outcome] : null;
          const showSkeleton = loading;
          const showErrorDash = !loading && Boolean(error);
          const { percent } = computeProgressState(rawValue ?? 0, totalAllOutcomes);
          const valueSuffix =
            showSkeleton || showErrorDash || rawValue === null
              ? ''
              : `, jumlah ${rawValue} (${percent}% dari total)`;

          return (
            <KpiLiftBox
              key={outcome}
              tone="tinted"
              disabled={!interactive}
              onClick={interactive ? () => onSelectOutcome(outcome) : undefined}
              aria-label={
                interactive
                  ? `Lihat Tiket WO keputusan Dispatch ${label}, periode ${periodRange.label}${valueSuffix}`
                  : `Hasil Approval Dispatch ${label}, periode ${periodRange.label}${valueSuffix}`
              }
              className={`${neonVariant} report-kpi-card group relative text-left flex flex-col justify-between gap-2.5 p-3.5 sm:p-4 rounded-[16px] md:rounded-[20px] ${
                interactive
                  ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-focus-outline'
                  : 'cursor-default'
              } overflow-visible min-w-0 min-h-[124px] md:min-h-[138px]`}
            >
              {/* Baris atas: Ikon + Label + Indikator klik */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--nb-border)] bg-white/75 text-[var(--nb-fg)] shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]"
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="font-display text-[12px] md:text-[13px] font-bold uppercase tracking-[0.06em] truncate text-[var(--nb-fg)]">
                    {label}
                  </span>
                </div>
                {interactive && (
                  <ArrowUpRight
                    className="report-kpi-arrow h-4 w-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                )}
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
                    className="text-[28px] leading-[32px] md:text-[34px] md:leading-[38px] font-bold tracking-tight text-[var(--nb-fg)]"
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

              {/* Baris bawah: Progress bar porsi terhadap total keempat keputusan Dispatch */}
              <KpiProgressBar
                value={rawValue ?? 0}
                total={totalAllOutcomes}
                variant={neonVariant}
                loading={showSkeleton}
                error={showErrorDash || rawValue === null}
                label={`Porsi keputusan Dispatch ${label}: ${rawValue ?? 0} dari ${totalAllOutcomes} WO`}
              />
            </KpiLiftBox>
          );
        })}
      </div>
    </section>
  );
}
