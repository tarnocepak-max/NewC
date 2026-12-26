import type { MonitoringStatusFilter, MonitoringSummary, MonitoringTabId } from '../../lib/installerMonitoring';
import { KpiLiftBox } from '../kpi/KpiLiftBox';

interface MonitoringSummaryStripProps {
  summary: MonitoringSummary;
  activeStatus: MonitoringStatusFilter;
  activeTab: MonitoringTabId;
  onSelectStatus: (status: MonitoringStatusFilter, targetTab?: MonitoringTabId) => void;
}

interface SummaryCell {
  id: string;
  label: string;
  value: string | number;
  helper?: string;
  tone: string;
  statusTarget: MonitoringStatusFilter;
  tabTarget?: MonitoringTabId;
}

export function MonitoringSummaryStrip({
  summary,
  activeStatus,
  onSelectStatus,
}: MonitoringSummaryStripProps) {
  const cells: SummaryCell[] = [
    {
      id: 'total_wo',
      label: 'Total WO',
      value: summary.totalWo,
      helper: `${summary.avgCompletionPct}% selesai`,
      tone: 'text-ink',
      statusTarget: 'all',
    },
    {
      id: 'proses',
      label: 'Proses / Verifikasi',
      value: summary.proses + summary.waitingVerification,
      helper: `${summary.proses} jalan · ${summary.waitingVerification} verif`,
      tone: 'text-primary',
      statusTarget: 'all',
    },
    {
      id: 'revisi',
      label: 'Revisi',
      value: summary.revisi,
      helper: summary.revisi > 0 ? 'Perlu perbaikan' : 'Tidak ada revisi',
      tone: summary.revisi > 0 ? 'text-status-cancel' : 'text-ink-muted',
      statusTarget: 'revision',
    },
    {
      id: 'selesai',
      label: 'Selesai',
      value: summary.selesai,
      helper: `${summary.batal} batal`,
      tone: 'text-status-done',
      statusTarget: 'all',
    },
    {
      id: 'overdue',
      label: 'Overdue',
      value: summary.overdue,
      helper: summary.overdue > 0 ? 'Melewati jadwal' : 'Aman',
      tone: summary.overdue > 0 ? 'text-status-cancel' : 'text-ink-muted',
      statusTarget: 'overdue',
    },
    {
      id: 'online',
      label: 'Online Sekarang',
      value: summary.onlineCount,
      helper: `${summary.activeInstallers} aktif`,
      tone: 'text-status-done',
      statusTarget: 'online',
    },
    {
      id: 'present',
      label: 'Hadir',
      value: summary.presentCount,
      helper: `${summary.clockedOutCount} pulang`,
      tone: 'text-primary',
      statusTarget: 'present',
    },
    {
      id: 'absent',
      label: 'Belum Absen',
      value: summary.absentCount,
      helper: `${summary.leaveCount} cuti`,
      tone: summary.absentCount > 0 ? 'text-status-pending' : 'text-ink-muted',
      statusTarget: 'absent',
    },
  ];

  return (
    <section
      aria-label="Ringkasan Monitoring Installer"
      className="tactile-card kpi-lift-strip rounded-[16px] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 divide-x divide-border"
    >
      {cells.map((cell, idx) => {
        const isActive =
          cell.statusTarget !== 'all' && activeStatus === cell.statusTarget;
        const cornerClass =
          idx === 0
            ? 'rounded-tl-[15px] lg:rounded-l-[15px]'
            : idx === 1
              ? 'rounded-tr-[15px] sm:rounded-tr-none'
              : idx === 3
                ? 'sm:rounded-tr-[15px] lg:rounded-tr-none'
                : idx === 4
                  ? 'sm:rounded-bl-[15px] lg:rounded-bl-none'
                  : idx === 6
                    ? 'rounded-bl-[15px] sm:rounded-bl-none'
                    : idx === 7
                      ? 'rounded-br-[15px] lg:rounded-r-[15px]'
                      : '';
        return (
          <KpiLiftBox
            key={cell.id}
            tone="surface"
            stripCell
            onClick={() =>
              onSelectStatus(
                isActive ? 'all' : cell.statusTarget,
                cell.tabTarget,
              )
            }
            className={`text-left px-3.5 py-3 transition-colors cursor-pointer min-h-[68px] flex flex-col justify-between ${cornerClass} ${
              isActive ? 'bg-selected' : 'bg-surface hover:bg-hover'
            }`}
          >
            <span className="text-[11.5px] text-ink-muted whitespace-nowrap truncate">
              {cell.label}
            </span>
            <span
              className={`font-display text-[20px] font-semibold tabular-nums leading-tight mt-1 ${cell.tone}`}
            >
              {cell.value}
            </span>
            {cell.helper && (
              <span className="text-[11px] text-ink-muted tabular-nums truncate mt-0.5">
                {cell.helper}
              </span>
            )}
          </KpiLiftBox>
        );
      })}
    </section>
  );
}
