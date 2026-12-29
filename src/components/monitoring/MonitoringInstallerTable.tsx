import { MessageCircle } from 'lucide-react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../../lib/tableBreakpoint';
import { formatDateTimeWIB, formatDateWIB } from '../../lib/date';
import {
  formatMinutesAsClockWIB,
  formatMinutesAsDuration,
  getAttendanceStatusLabel,
  type InstallerMonitoringRow,
  type MonitoringTabId,
} from '../../lib/installerMonitoring';
import { buildTaskListWhatsAppMessage, buildWhatsAppUrl } from '../../lib/whatsapp';
import type { WaTemplateItem } from '../../types/app';
import { Badge, GlowButton, type NeonBadgeVariant } from '../ui';

interface MonitoringInstallerTableProps {
  tab: MonitoringTabId;
  rows: InstallerMonitoringRow[];
  targetDate: string;
  dateFrom: string;
  dateTo: string;
  waTemplates: Array<string | WaTemplateItem>;
  loading: boolean;
  onSelectRow: (row: InstallerMonitoringRow) => void;
  onResetFilters?: () => void;
}

function renderAttendanceCell(row: InstallerMonitoringRow) {
  const statusLabel = getAttendanceStatusLabel(row);
  let variant: NeonBadgeVariant = 'neon-pending';
  let showDot = false;
  if (row.attendance?.outAt) {
    variant = 'neon-neutral';
  } else if (row.attendance?.inAt) {
    variant = 'neon-success';
    showDot = true;
  } else if (row.activeLeave) {
    variant = 'neon-info';
  }

  return (
    <div className="min-w-0 space-y-1">
      <Badge variant={variant} size="compact" dot={showDot}>
        {statusLabel}
      </Badge>
      <div className="text-[11px] text-ink-muted tabular-nums">
        {row.attendance?.inAt
          ? formatDateTimeWIB(row.attendance.inAt)
          : row.isOnline
            ? 'Aktif sekarang'
            : 'Offline'}
      </div>
    </div>
  );
}

function renderInstallerIdentity(row: InstallerMonitoringRow) {
  const name = row.installer.fullName || row.installer.email || row.installer.id;
  const metaParts: string[] = [];
  if (row.installer.contractorName) metaParts.push(row.installer.contractorName);
  if (row.installer.area) metaParts.push(row.installer.area);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-ink truncate">{name}</span>
        {row.isOnline && (
          <Badge variant="neon-success" size="compact" dot>
            Online
          </Badge>
        )}
        {!row.installer.active && (
          <Badge variant="neon-neutral" size="compact">
            Nonaktif
          </Badge>
        )}
      </div>
      <div className="text-[11.5px] text-ink-muted truncate mt-0.5">
        {metaParts.length > 0 ? metaParts.join(' · ') : '—'}
      </div>
    </div>
  );
}

export function MonitoringInstallerTable({
  tab,
  rows,
  targetDate,
  dateFrom,
  dateTo,
  waTemplates,
  loading,
  onSelectRow,
  onResetFilters,
}: MonitoringInstallerTableProps) {
  const isRange = dateFrom !== dateTo;
  const headerSubtitle = isRange
    ? `${formatDateWIB(dateFrom)} – ${formatDateWIB(dateTo)}`
    : formatDateWIB(targetDate);

  const colSpan = tab === 'progress' ? 11 : 10;

  return (
    <section className="wo-table-shell neu-table-raised neu-mobile-seamless">
      <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary">
        <span className="font-display font-semibold text-ink">
          {tab === 'progress'
            ? 'Monitoring Progres & Kehadiran'
            : 'Rekap Absensi & Performa Installer'}
        </span>
        <span className="tabular-nums text-ink-muted">
          {rows.length} installer · {headerSubtitle}
        </span>
      </div>

      {/* Desktop Table */}
      <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead className="wo-table-thead text-[11.5px] text-ink-secondary">
            {tab === 'progress' ? (
              <tr>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Installer</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Absensi</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Beban / Kuota
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Menunggu</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Proses</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Revisi</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Verifikasi
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Selesai</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Overdue</th>
                <th className="py-2.5 px-3 font-semibold min-w-[130px] whitespace-nowrap">
                  % Selesai
                </th>
                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">WA</th>
              </tr>
            ) : (
              <tr>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Installer</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Hari Hadir
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Hari Pulang
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Hari Cuti
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Rata-rata Masuk
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Total Jam Kerja
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Total WO</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Selesai</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Revisi / Overdue
                </th>
                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">
                  Rasio Selesai
                </th>
              </tr>
            )}
          </thead>
          <tbody className="divide-y divide-border">
            {loading && rows.length === 0 ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={`skel-${idx}`} className="h-[52px]">
                  <td colSpan={colSpan} className="px-4 py-3">
                    <div className="h-4 w-full rounded-[8px] skeleton-shimmer" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="py-12 px-4 text-center">
                  <p className="text-[13px] font-medium text-ink">
                    Tidak ada data installer untuk filter ini.
                  </p>
                  <p className="text-[12px] text-ink-muted mt-1">
                    Coba ubah rentang tanggal atau hapus filter pencarian untuk melihat semua installer.
                  </p>
                  {onResetFilters && (
                    <GlowButton
                      type="button"
                      isLightSurface
                      outerGlowColor="#9D5CFF"
                      onClick={onResetFilters}
                      className="mt-3 tactile-control min-h-[44px] px-4 rounded-[10px] text-[12px] font-medium text-ink inline-flex items-center justify-center cursor-pointer"
                    >
                      Reset Filter
                    </GlowButton>
                  )}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                if (tab === 'recap') {
                  return (
                    <tr
                      key={row.installer.id}
                      onClick={() => onSelectRow(row)}
                      className="wo-table-row cursor-pointer"
                    >
                      <td className="py-2.5 px-3.5 max-w-[260px]">
                        {renderInstallerIdentity(row)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-primary">
                        {row.presentDays}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                        {row.completedDays}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-info">
                        {row.leaveDays}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary whitespace-nowrap">
                        {formatMinutesAsClockWIB(row.avgClockInMinutes)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink font-medium whitespace-nowrap">
                        {formatMinutesAsDuration(row.totalWorkMinutes)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink">
                        {row.totalWo}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-status-done">
                        {row.selesai}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        <span className={row.revisi > 0 ? 'text-status-cancel font-medium' : 'text-ink-muted'}>
                          {row.revisi}
                        </span>
                        <span className="mx-1 text-ink-muted">/</span>
                        <span className={row.overdue > 0 ? 'text-status-cancel font-medium' : 'text-ink-muted'}>
                          {row.overdue}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right tabular-nums font-medium text-ink">
                        {row.completionPct}%
                      </td>
                    </tr>
                  );
                }

                const waMessage = buildTaskListWhatsAppMessage({
                  installer: row.installer,
                  workOrders: row.workOrders,
                  targetDate,
                  templates: waTemplates,
                });
                const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);

                return (
                  <tr
                    key={row.installer.id}
                    onClick={() => onSelectRow(row)}
                    className="wo-table-row cursor-pointer"
                  >
                    <td className="py-2.5 px-3.5 max-w-[240px]">
                      {renderInstallerIdentity(row)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {renderAttendanceCell(row)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px]">
                      <div className="font-medium text-ink">
                        {row.loadToday} / {row.effectiveQuota}
                      </div>
                      <div
                        className={
                          row.remainingQuota <= 0
                            ? 'text-status-cancel'
                            : row.remainingQuota === 1
                              ? 'text-status-pending'
                              : 'text-status-done'
                        }
                      >
                        Sisa {Math.max(0, row.remainingQuota)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                      {row.menunggu}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                      {row.proses}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right tabular-nums ${
                        row.revisi > 0 ? 'text-status-cancel font-semibold' : 'text-ink-muted'
                      }`}
                    >
                      {row.revisi}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                      {row.waitingVerification}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-medium text-status-done">
                      {row.selesai}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right tabular-nums ${
                        row.overdue > 0 ? 'text-status-cancel font-semibold' : 'text-ink-muted'
                      }`}
                    >
                      {row.overdue}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-secondary rounded-[2px] overflow-hidden border border-border">
                          <div
                            className="h-full bg-status-done"
                            style={{ width: `${row.completionPct}%` }}
                          />
                        </div>
                        <span className="text-[11.5px] tabular-nums text-ink-secondary w-9 text-right">
                          {row.completionPct}%
                        </span>
                      </div>
                    </td>
                    <td
                      className="py-2.5 px-3.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3 border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>WA</span>
                      </a>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards (< md) */}
      <div className={`${TABLE_MOBILE_BLOCK} py-1 neu-card-list`}>
        {loading && rows.length === 0 ? (
          Array.from({ length: 3 }).map((_, idx) => (
            <div key={`mskel-${idx}`} className="wo-mobile-card space-y-3">
              <div className="h-4 w-2/3 rounded skeleton-shimmer" />
              <div className="h-3 w-1/2 rounded skeleton-shimmer" />
              <div className="h-12 w-full rounded-[12px] skeleton-shimmer" />
            </div>
          ))
        ) : rows.length === 0 ? (
          <div className="wo-mobile-card p-6 text-center">
            <p className="text-[13px] font-medium text-ink">
              Tidak ada data installer untuk filter ini.
            </p>
            {onResetFilters && (
              <GlowButton
                type="button"
                isLightSurface
                outerGlowColor="#9D5CFF"
                onClick={onResetFilters}
                className="mt-3 tactile-control min-h-[44px] px-4 rounded-[10px] text-[12.5px] font-medium text-ink inline-flex items-center justify-center cursor-pointer"
              >
                Reset Filter
              </GlowButton>
            )}
          </div>
        ) : (
          rows.map((row) => {
            const waMessage = buildTaskListWhatsAppMessage({
              installer: row.installer,
              workOrders: row.workOrders,
              targetDate,
              templates: waTemplates,
            });
            const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);

            return (
              <article key={row.installer.id} className="wo-mobile-card space-y-3">
                <button
                  type="button"
                  onClick={() => onSelectRow(row)}
                  className="w-full text-left cursor-pointer space-y-3"
                >
                  <div className="neu-card-header">
                    {renderInstallerIdentity(row)}
                    <span className="neu-inset-badge text-[12.5px] font-bold text-ink tabular-nums">
                      {row.completionPct}%
                    </span>
                  </div>

                  {tab === 'progress' ? (
                    <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">Absensi</div>
                        <div className="mt-0.5 font-bold text-ink truncate">
                          {getAttendanceStatusLabel(row)}
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">Beban / Kuota</div>
                        <div className="mt-0.5 tabular-nums font-bold text-ink">
                          {row.loadToday} / {row.effectiveQuota}
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">WO</div>
                        <div className="mt-0.5 tabular-nums font-semibold text-ink">
                          {row.selesai} selesai
                          {row.overdue > 0 ? ` · ${row.overdue} ovd` : ''}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">Hadir / Cuti</div>
                        <div className="mt-0.5 tabular-nums font-bold text-ink">
                          {row.presentDays} / {row.leaveDays} hr
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">Avg Masuk</div>
                        <div className="mt-0.5 tabular-nums font-semibold text-ink">
                          {formatMinutesAsClockWIB(row.avgClockInMinutes)}
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-ink-muted text-[10.5px] truncate">Jam Kerja</div>
                        <div className="mt-0.5 tabular-nums font-bold text-ink">
                          {formatMinutesAsDuration(row.totalWorkMinutes)}
                        </div>
                      </div>
                    </div>
                  )}
                </button>

                <div className="flex items-center gap-2 pt-2.5 neu-card-divider-thin">
                  <GlowButton
                    type="button"
                    isLightSurface
                    outerGlowColor="#9D5CFF"
                    onClick={() => onSelectRow(row)}
                    className="flex-1 tactile-control min-h-[44px] px-3 rounded-[10px] text-[12.5px] font-medium text-ink inline-flex items-center justify-center cursor-pointer"
                  >
                    Lihat Detail
                  </GlowButton>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3.5 border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] text-[12.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                    <span>Kirim WA</span>
                  </a>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
