import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { DEFAULT_SLA_HOURS_FALLBACK, isWoCompleted } from '../../lib/leaderOps';
import {
  evaluateWoSla,
  fetchDoneReportsTimestampMap,
  type SlaWoRow,
} from '../../lib/reportsAndSla';
import type { NeonBadgeVariant } from '../ui/Badge';
import { AnimatedCount } from './AnimatedCount';
import { KpiProgressBar } from './KpiProgressBar';
import { KpiLiftBox } from './KpiLiftBox';
import type { AppRole, WorkOrderRow } from '../../types/app';

interface SlaAnalyticsAccordionProps {
  role: AppRole;
  workOrders: WorkOrderRow[];
  slaHours: number;
  parentLoading: boolean;
  parentError?: boolean;
  onOpenSlaPage: () => void;
}

const ALLOWED_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader']);

function resolveComplianceVariant(compliancePct: number, measurable: number): NeonBadgeVariant {
  if (measurable <= 0) return 'neon-neutral';
  if (compliancePct >= 90) return 'neon-success';
  if (compliancePct >= 70) return 'neon-warning';
  return 'neon-danger';
}

export function SlaAnalyticsAccordion({
  role,
  workOrders,
  slaHours,
  parentLoading,
  parentError = false,
  onOpenSlaPage,
}: SlaAnalyticsAccordionProps) {
  const [open, setOpen] = useState(false);
  const [settledOpen, setSettledOpen] = useState(false);
  const [loadingReports, setLoadingReports] = useState(false);
  const [hasLoadedReportsOnce, setHasLoadedReportsOnce] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [doneReportsMap, setDoneReportsMap] = useState<Map<string, string>>(new Map());
  const [loadedSignature, setLoadedSignature] = useState<string>('');
  const reqSeqRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setSettledOpen(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSettledOpen(true);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [open]);

  const allowed = ALLOWED_ROLES.has(role);

  const effectiveSlaHours =
    Number.isFinite(slaHours) && slaHours > 0 ? slaHours : DEFAULT_SLA_HOURS_FALLBACK;

  const approvedIds = useMemo(
    () => workOrders.filter((w) => isWoCompleted(w.status)).map((w) => w.id),
    [workOrders],
  );

  const signature = useMemo(() => approvedIds.join(','), [approvedIds]);

  const loadReportsIfNeeded = useCallback(async () => {
    if (!allowed || approvedIds.length === 0) {
      setDoneReportsMap(new Map());
      setReportError(null);
      setLoadedSignature(signature);
      setHasLoadedReportsOnce(true);
      return;
    }
    const seq = ++reqSeqRef.current;
    setLoadingReports(true);
    setReportError(null);
    const res = await fetchDoneReportsTimestampMap(approvedIds);
    if (seq !== reqSeqRef.current) return;
    if (res.error) {
      setReportError(res.error);
    } else {
      setDoneReportsMap(res.map);
      setReportError(null);
      setHasLoadedReportsOnce(true);
    }
    setLoadedSignature(signature);
    setLoadingReports(false);
  }, [allowed, approvedIds, signature]);

  useEffect(() => {
    if (open && !parentLoading && loadedSignature !== signature) {
      void loadReportsIfNeeded();
    }
  }, [loadReportsIfNeeded, loadedSignature, open, parentLoading, signature]);

  const summary = useMemo(() => {
    const nowMs = Date.now();
    const counts = {
      total: 0,
      tepatWaktu: 0,
      dalamBatas: 0,
      mendekatiBatas: 0,
      terlambat: 0,
      noReport: 0,
    };

    if (!allowed) {
      return { ...counts, compliancePct: 0, measurable: 0 };
    }

    for (const wo of workOrders) {
      const evaluated: SlaWoRow | null = evaluateWoSla({
        order: wo,
        slaHours: effectiveSlaHours,
        doneReportCreatedAt: doneReportsMap.get(wo.id) ?? null,
        nowMs,
      });
      if (!evaluated) continue;
      counts.total += 1;
      if (evaluated.slaStatus === 'tepat_waktu') counts.tepatWaktu += 1;
      else if (evaluated.slaStatus === 'dalam_batas') counts.dalamBatas += 1;
      else if (evaluated.slaStatus === 'mendekati_batas') counts.mendekatiBatas += 1;
      else if (evaluated.slaStatus === 'terlambat') counts.terlambat += 1;
      else counts.noReport += 1;
    }

    const measurable = counts.tepatWaktu + counts.terlambat;
    const compliancePct = measurable > 0 ? Math.round((counts.tepatWaktu / measurable) * 100) : 0;
    return { ...counts, compliancePct, measurable };
  }, [allowed, doneReportsMap, effectiveSlaHours, workOrders]);

  if (!allowed) return null;

  // Skeleton hanya saat muat awal; refresh otomatis tetap menampilkan nilai lama
  const isBusy = parentLoading || (loadingReports && !hasLoadedReportsOnce);
  const showErrorDash = !isBusy && (parentError || (Boolean(reportError) && !hasLoadedReportsOnce));
  const complianceVariant = resolveComplianceVariant(summary.compliancePct, summary.measurable);

  const statusItems: Array<{
    key: string;
    label: string;
    value: number;
    tone: string;
    bg: string;
    variant: NeonBadgeVariant;
  }> = [
    {
      key: 'tepat',
      label: 'Tepat Waktu',
      value: summary.tepatWaktu,
      tone: 'text-status-done',
      bg: 'bg-status-done-bg border-status-done-border',
      variant: 'neon-success',
    },
    {
      key: 'dalam',
      label: 'Dalam Batas',
      value: summary.dalamBatas,
      tone: 'text-status-info',
      bg: 'bg-status-info-bg border-status-info-border',
      variant: 'neon-info',
    },
    {
      key: 'dekat',
      label: 'Mendekati Batas',
      value: summary.mendekatiBatas,
      tone: 'text-status-pending',
      bg: 'bg-status-pending-bg border-status-pending-border',
      variant: 'neon-warning',
    },
    {
      key: 'terlambat',
      label: 'Terlambat',
      value: summary.terlambat,
      tone: 'text-status-cancel',
      bg: 'bg-status-cancel-bg border-status-cancel-border',
      variant: 'neon-danger',
    },
    {
      key: 'noreport',
      label: 'Tanpa Report',
      value: summary.noReport,
      tone: 'text-status-neutral',
      bg: 'bg-status-neutral-bg border-status-neutral-border',
      variant: 'neon-neutral',
    },
  ];

  const allowOverflow = settledOpen;

  return (
    <section
      className={`kpi-glass-accordion rounded-[16px] md:rounded-[20px] ${
        allowOverflow ? 'overflow-visible' : 'overflow-hidden'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`w-full px-4 md:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#EEF4FF]/55 transition-colors cursor-pointer ${
          open ? 'rounded-t-[16px] md:rounded-t-[20px]' : 'rounded-[16px] md:rounded-[20px]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#EEF4FF]/90 border border-[#527BFF]/25 text-[#527BFF] shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <span className="block font-display text-[13px] md:text-[14px] font-semibold text-[#27334D] truncate">
              Analitik SLA Hari Ini
            </span>
            <span className="block text-[11.5px] text-[#75829B] truncate">
              Batas target <span className="font-code tabular-nums">{effectiveSlaHours}</span> jam · klik untuk {open ? 'menutup' : 'melihat'} ringkasan
            </span>
          </div>
        </div>

        <ChevronDown
          data-open={open ? 'true' : 'false'}
          className={`accordion-chevron h-4 w-4 shrink-0 ${
            open ? 'text-[#527BFF]' : 'text-[#75829B]'
          }`}
          strokeWidth={2}
        />
      </button>

      <div
        data-open={open ? 'true' : 'false'}
        aria-hidden={!open}
        className="accordion-panel"
      >
        <div className={`accordion-panel-inner ${allowOverflow ? 'accordion-panel-inner-visible' : ''}`}>
          <div className="border-t border-[#527BFF]/12 px-4 md:px-5 py-4 space-y-3.5 bg-[#F8FAFF]/45 rounded-b-[16px] md:rounded-b-[20px]">
          {reportError && (
            <div
              role="alert"
              className="rounded-[10px] border border-status-cancel-border bg-status-cancel-bg px-3 py-2 text-[12px] text-status-cancel flex flex-wrap items-center justify-between gap-2.5"
            >
              <span className="min-w-0 flex-1">{reportError}</span>
              <button
                type="button"
                onClick={() => void loadReportsIfNeeded()}
                className="btn-press inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-[8px] border border-status-cancel-border bg-surface text-status-cancel text-[11.5px] font-semibold cursor-pointer hover:bg-hover shrink-0"
              >
                <RefreshCw className="w-3 h-3" strokeWidth={2} />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 md:gap-3">
            {statusItems.map((item) => (
              <KpiLiftBox
                key={item.key}
                tone="tinted"
                className={`rounded-[12px] border px-3 py-2.5 flex flex-col gap-1.5 min-h-[82px] justify-between ${item.bg}`}
              >
                <span className="block text-[11px] font-medium text-ink-secondary truncate">
                  {item.label}
                </span>
                <div className="min-h-[24px] flex items-center">
                  {isBusy ? (
                    <span
                      aria-hidden="true"
                      className="inline-block h-6 w-12 rounded-md skeleton-shimmer"
                    />
                  ) : showErrorDash ? (
                    <span className="font-code text-[20px] font-bold leading-6 text-ink-muted tabular-nums">
                      —
                    </span>
                  ) : (
                    <AnimatedCount
                      value={item.value}
                      className={`text-[20px] font-bold leading-6 ${item.tone}`}
                    />
                  )}
                </div>
                <KpiProgressBar
                  value={item.value}
                  total={summary.total}
                  variant={item.variant}
                  loading={isBusy}
                  error={showErrorDash}
                  label={`Proporsi SLA ${item.label}: ${item.value} dari ${summary.total} WO`}
                />
              </KpiLiftBox>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex-1 min-w-[200px] space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-ink-secondary font-medium">
                  Kepatuhan SLA (Tepat Waktu vs Terlambat)
                </span>
                {isBusy ? (
                  <span
                    aria-hidden="true"
                    className="inline-block h-3.5 w-10 rounded-md skeleton-shimmer"
                  />
                ) : showErrorDash || summary.measurable <= 0 ? (
                  <span className="font-code font-semibold text-ink-muted tabular-nums">—</span>
                ) : (
                  <AnimatedCount
                    value={summary.compliancePct}
                    suffix="%"
                    className="font-semibold text-ink"
                  />
                )}
              </div>
              <KpiProgressBar
                value={summary.measurable > 0 ? summary.compliancePct : 0}
                total={summary.measurable > 0 ? 100 : 0}
                variant={complianceVariant}
                loading={isBusy}
                error={showErrorDash}
                label={
                  summary.measurable > 0
                    ? `Kepatuhan SLA: ${summary.compliancePct}%`
                    : 'Kepatuhan SLA: belum ada WO yang dapat diukur'
                }
                className="h-2"
              />
            </div>

            <button
              type="button"
              onClick={onOpenSlaPage}
              className="tactile-control inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-display font-semibold text-primary cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Buka Halaman SLA</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}
