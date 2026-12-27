import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import * as XLSX from 'xlsx';
import { ChevronRight, Download, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFilenameStampWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildContractorRecapRows,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchInstallersDirectory,
  fetchWorkOrdersForRange,
} from '../lib/leaderOps';
import type { InstallerDirectoryItem, WorkOrderRow } from '../types/app';
import { MobileCardDetails, MobileDetailRow } from '../components/ui';

export function ContractorRecapPage() {
  const { user, accessToken, isConfigured } = useAuth();
  const [dateFrom, setDateFrom] = useState(() => getTodayIsoWIB());
  const [dateTo, setDateTo] = useState(() => getTodayIsoWIB());
  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      setError('Supabase belum dikonfigurasi.');
      return;
    }

    setLoading(true);
    setError(null);
    const [settingsRes, installersRes, wosRes] = await Promise.all([
      fetchAppSettings(),
      fetchInstallersDirectory(accessToken, user),
      fetchWorkOrdersForRange({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        limit: 3000,
      }),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);

    const firstError = wosRes.error || installersRes.error || null;
    if (firstError) setError(firstError);
    setLoading(false);
  }, [accessToken, dateFrom, dateTo, isConfigured, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const recapRows = useMemo(
    () => buildContractorRecapRows(workOrders, installers, defaultQuota),
    [defaultQuota, installers, workOrders],
  );

  const toggleExpand = (contractor: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(contractor)) next.delete(contractor);
      else next.add(contractor);
      return next;
    });
  };

  const handleExport = () => {
    const flat = recapRows.flatMap((row) => [
      {
        Kontraktor: row.contractor,
        Area: 'SEMUA AREA',
        'Installer Aktif': row.activeInstallers,
        'Kapasitas Harian': row.totalDailyQuota,
        'Total WO': row.totalWo,
        'Belum Ditugaskan': row.unassigned,
        Menunggu: row.menunggu,
        Proses: row.proses,
        'Menunggu Verifikasi': row.waitingVerification,
        Selesai: row.selesai,
        Overdue: row.overdue,
        Batal: row.batal,
      },
      ...row.areas.map((a) => ({
        Kontraktor: row.contractor,
        Area: a.area,
        'Installer Aktif': '',
        'Kapasitas Harian': '',
        'Total WO': a.totalWo,
        'Belum Ditugaskan': a.unassigned,
        Menunggu: '',
        Proses: a.proses,
        'Menunggu Verifikasi': a.waitingVerification,
        Selesai: a.selesai,
        Overdue: a.overdue,
        Batal: a.batal,
      })),
    ]);
    const sheet = XLSX.utils.json_to_sheet(flat);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Rekap Kontraktor');
    XLSX.writeFile(book, `MoraJaws_Rekap_Kontraktor_${getFilenameStampWIB()}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-border rounded-[6px] p-3 flex flex-wrap items-end gap-2.5">
        <div>
          <label htmlFor="recap-from" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Dari Tanggal (WIB)
          </label>
          <input
            id="recap-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div>
          <label htmlFor="recap-to" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Sampai Tanggal (WIB)
          </label>
          <input
            id="recap-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={handleExport}
            disabled={recapRows.length === 0}
            className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[6px] text-[13px] text-status-cancel">
          {error}
        </div>
      )}

      <div className="neu-table-panel neu-mobile-seamless">
        {/* Mobile Cards (<768px) */}
        <div className={`${TABLE_MOBILE_BLOCK} py-1 neu-card-list`}>
          {loading ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              Menghitung rekap kontraktor dan area...
            </div>
          ) : recapRows.length === 0 ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              Belum ada data Work Order pada rentang tanggal ini.
            </div>
          ) : (
            recapRows.map((row) => (
              <article
                key={row.contractor}
                className="neu-card space-y-3 text-[12px]"
              >
                <div className="neu-card-header">
                  <span className="font-bold text-[13.5px] text-ink truncate">{row.contractor}</span>
                  <span className="neu-inset-badge font-code text-[11.5px] font-bold text-primary tabular-nums">
                    {row.totalWo} WO
                  </span>
                </div>
                <div className="neu-summary-box neu-summary-box-grid-4 tabular-nums">
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Proses</div>
                    <div className="mt-0.5 text-primary font-bold">{row.proses}</div>
                  </div>
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Verifikasi</div>
                    <div className="mt-0.5 text-primary font-bold">{row.waitingVerification}</div>
                  </div>
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Selesai</div>
                    <div className="mt-0.5 text-status-done font-bold">{row.selesai}</div>
                  </div>
                  <div className="neu-summary-cell">
                    <div className="text-[10.5px] text-ink-muted truncate">Overdue</div>
                    <div className="mt-0.5 text-status-cancel font-bold">{row.overdue}</div>
                  </div>
                </div>
                <MobileCardDetails label={`Info lainnya (${row.areas.length} area)`}>
                  <MobileDetailRow label="Installer Aktif" value={row.activeInstallers} />
                  <MobileDetailRow label="Kapasitas/Hari" value={row.totalDailyQuota} />
                  <MobileDetailRow label="Belum Assign" value={row.unassigned} />
                  <MobileDetailRow label="Batal" value={row.batal} />
                  {row.areas.length > 0 && (
                    <div className="pt-2 space-y-1.5 neu-card-divider-thin">
                      {row.areas.map((area) => (
                        <div key={`${row.contractor}-${area.area}`} className="rounded-[10px] border-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface)] p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                            <span className="truncate">{area.area}</span>
                            <span className="tabular-nums shrink-0">{area.totalWo} WO</span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-ink-secondary">
                            <span>Unassign: {area.unassigned}</span>
                            <span>Proses: {area.proses}</span>
                            <span>Verif: {area.waitingVerification}</span>
                            <span className="text-status-done">Selesai: {area.selesai}</span>
                            <span className="text-status-cancel">OD: {area.overdue}</span>
                            <span>Batal: {area.batal}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </MobileCardDetails>
              </article>
            ))
          )}
        </div>

        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-secondary border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-3 font-medium">Kontraktor / Area</th>
                <th className="py-2.5 px-3 font-medium text-right">Installer Aktif</th>
                <th className="py-2.5 px-3 font-medium text-right">Kapasitas/Hari</th>
                <th className="py-2.5 px-3 font-medium text-right">Total WO</th>
                <th className="py-2.5 px-3 font-medium text-right">Belum Assign</th>
                <th className="py-2.5 px-3 font-medium text-right">Proses</th>
                <th className="py-2.5 px-3 font-medium text-right">Verifikasi</th>
                <th className="py-2.5 px-3 font-medium text-right">Selesai</th>
                <th className="py-2.5 px-3 font-medium text-right">Overdue</th>
                <th className="py-2.5 px-3 font-medium text-right">Batal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-ink-muted">
                    Menghitung rekap kontraktor dan area...
                  </td>
                </tr>
              ) : recapRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-ink-muted">
                    Belum ada data Work Order pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => {
                  const isOpen = expanded.has(row.contractor);
                  return (
                    <Fragment key={row.contractor}>
                      <tr
                        onClick={() => toggleExpand(row.contractor)}
                        aria-expanded={isOpen}
                        className="hover:bg-hover cursor-pointer font-medium transition-colors"
                      >
                        <td className="py-2.5 px-3 text-ink whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <ChevronRight
                              className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-[180ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                                isOpen ? 'rotate-90 text-primary' : ''
                              }`}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{row.contractor}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                          {row.activeInstallers}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                          {row.totalDailyQuota}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-ink">
                          {row.totalWo}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-status-pending">
                          {row.unassigned}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                          {row.proses}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                          {row.waitingVerification}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-status-done">
                          {row.selesai}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-status-cancel">
                          {row.overdue}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-ink-muted">
                          {row.batal}
                        </td>
                      </tr>

                      {isOpen &&
                        row.areas.map((area) => (
                          <tr key={`${row.contractor}-${area.area}`} className="bg-secondary text-[12px] animate-panel-in">
                            <td className="py-2 pl-9 pr-3 text-ink-secondary">{area.area}</td>
                            <td className="py-2 px-3 text-right text-ink-muted">—</td>
                            <td className="py-2 px-3 text-right text-ink-muted">—</td>
                            <td className="py-2 px-3 text-right tabular-nums text-ink">
                              {area.totalWo}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-status-pending">
                              {area.unassigned}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-primary">
                              {area.proses}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-primary">
                              {area.waitingVerification}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-status-done">
                              {area.selesai}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-status-cancel">
                              {area.overdue}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-ink-muted">
                              {area.batal}
                            </td>
                          </tr>
                        ))}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
