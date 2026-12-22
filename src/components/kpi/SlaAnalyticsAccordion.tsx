import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, ShieldCheck } from 'lucide-react';
import { DEFAULT_SLA_HOURS_FALLBACK, isWoCompleted } from '../../lib/leaderOps';
import {
  evaluateWoSla,
  fetchDoneReportsTimestampMap,
  type SlaWoRow,
} from '../../lib/reportsAndSla';
import type { AppRole, WorkOrderRow } from '../../types/app';

interface SlaAnalyticsAccordionProps {
  role: AppRole;
  workOrders: WorkOrderRow[];
  slaHours: number;
  parentLoading: boolean;
  onOpenSlaPage: () => void;
}

const ALLOWED_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader']);

export function SlaAnalyticsAccordion({
  role,
  workOrders,
  slaHours,
  parentLoading,
  onOpenSlaPage,
}: SlaAnalyticsAccordionProps) {
  const [open, setOpen] = useState(false);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [doneReportsMap, setDoneReportsMap] = useState<Map<string, string>>(new Map());
  const [loadedSignature, setLoadedSignature] = useState<string>('');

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
      return;
    }
    setLoadingReports(true);
    setReportError(null);
    const res = await fetchDoneReportsTimestampMap(approvedIds);
    setDoneReportsMap(res.map);
    setReportError(res.error);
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
      return { ...counts, compliancePct: 0 };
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

  const isBusy = parentLoading || loadingReports;

  return (
    <section className="tactile-card rounded-[14px] md:rounded-[18px] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full px-4 md:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-hover/70 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-secondary border border-lilac-soft/70 text-primary">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <span className="block font-display text-[13px] md:text-[14px] font-semibold text-ink truncate">
              Analitik SLA Hari Ini
            </span>
            <span className="block text-[11.5px] text-ink-muted truncate">
              Batas target <span className="font-code tabular-nums">{effectiveSlaHours}</span> jam · klik untuk {open ? 'menutup' : 'melihat'} ringkasan
            </span>
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ${
            open ? 'rotate-180 text-primary' : ''
          }`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div className="animate-panel-in border-t border-border px-4 md:px-5 py-4 space-y-3.5 bg-background/50">
          {reportError && (
            <div className="rounded-[10px] border border-status-cancel-border bg-status-cancel-bg px-3 py-2 text-[12px] text-status-cancel">
              {reportError}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 md:gap-3">
            {[
              {
                key: 'tepat',
                label: 'Tepat Waktu',
                value: summary.tepatWaktu,
                tone: 'text-status-done',
                bg: 'bg-status-done-bg border-status-done-border',
              },
              {
                key: 'dalam',
                label: 'Dalam Batas',
                value: summary.dalamBatas,
                tone: 'text-status-info',
                bg: 'bg-status-info-bg border-status-info-border',
              },
              {
                key: 'dekat',
                label: 'Mendekati Batas',
                value: summary.mendekatiBatas,
                tone: 'text-status-pending',
                bg: 'bg-status-pending-bg border-status-pending-border',
              },
              {
                key: 'terlambat',
                label: 'Terlambat',
                value: summary.terlambat,
                tone: 'text-status-cancel',
                bg: 'bg-status-cancel-bg border-status-cancel-border',
              },
              {
                key: 'noreport',
                label: 'Tanpa Report',
                value: summary.noReport,
                tone: 'text-status-neutral',
                bg: 'bg-status-neutral-bg border-status-neutral-border',
              },
            ].map((item) => (
              <div
                key={item.key}
                className={`rounded-[12px] border px-3 py-2.5 ${item.bg}`}
              >
                <span className="block text-[11px] font-medium text-ink-secondary truncate">
                  {item.label}
                </span>
                {isBusy ? (
                  <span
                    aria-hidden="true"
                    className="mt-1 inline-block h-6 w-12 rounded-md skeleton-shimmer"
                  />
                ) : (
                  <span className={`mt-0.5 block font-code text-[20px] font-bold leading-6 tabular-nums ${item.tone}`}>
                    {item.value.toLocaleString('id-ID')}
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex-1 min-w-[200px] space-y-1">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-ink-secondary font-medium">
                  Kepatuhan SLA (Tepat Waktu vs Terlambat)
                </span>
                <span className="font-code font-semibold text-ink tabular-nums">
                  {isBusy ? '—' : `${summary.compliancePct}%`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-secondary overflow-hidden border border-border">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{ width: isBusy ? '0%' : `${summary.compliancePct}%` }}
                />
              </div>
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
      )}
    </section>
  );
}
