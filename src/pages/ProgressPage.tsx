import { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, MessageCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFilenameStampWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerProgressRows,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchAttendanceByDate,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
  isWoCancelled,
  isWoCompleted,
  isWoInProgress,
  isWoWaitingVerification,
} from '../lib/leaderOps';
import { buildTaskListWhatsAppMessage, buildWhatsAppUrl } from '../lib/whatsapp';
import { InstallerDetailPanel } from '../components/InstallerDetailPanel';
import type {
  AttendanceRecord,
  InstallerDirectoryItem,
  InstallerProgressRow,
  LeaveRecord,
  WaTemplateItem,
  WorkOrderRow,
} from '../types/app';

export function ProgressPage() {
  const { user, accessToken, isConfigured } = useAuth();
  const [dateFrom, setDateFrom] = useState(() => getTodayIsoWIB());
  const [dateTo, setDateTo] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');

  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [waTemplates, setWaTemplates] = useState<Array<string | WaTemplateItem>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<InstallerProgressRow | null>(null);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      setError('Supabase belum dikonfigurasi.');
      return;
    }

    setLoading(true);
    setError(null);

    const [settingsRes, installersRes, wosRes, attRes, leavesRes] = await Promise.all([
      fetchAppSettings(),
      fetchInstallersDirectory(accessToken, user),
      fetchWorkOrdersForRange({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        contractor: contractorFilter || undefined,
        area: areaFilter || undefined,
        limit: 3000,
      }),
      fetchAttendanceByDate(dateTo || getTodayIsoWIB()),
      fetchLeavesOverlapping(dateFrom || getTodayIsoWIB(), dateTo || getTodayIsoWIB()),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setWaTemplates(settingsRes.settings.waTemplates);
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);
    setAttendance(attRes.records);
    setLeaves(leavesRes.leaves);

    const firstError = installersRes.error || wosRes.error || null;
    if (firstError) setError(firstError);
    setLoading(false);
  }, [accessToken, areaFilter, contractorFilter, dateFrom, dateTo, isConfigured, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filterOptions = useMemo(() => {
    const contractors = new Set<string>();
    const areas = new Set<string>();
    for (const i of installers) {
      if (i.contractorName) contractors.add(i.contractorName);
    }
    for (const wo of workOrders) {
      if (wo.contractor) contractors.add(wo.contractor);
      if (wo.area) areas.add(wo.area);
    }
    return {
      contractors: Array.from(contractors).sort((a, b) => a.localeCompare(b, 'id')),
      areas: Array.from(areas).sort((a, b) => a.localeCompare(b, 'id')),
    };
  }, [installers, workOrders]);

  const scopedInstallers = useMemo(() => {
    return installers.filter((inst) => {
      if (contractorFilter && inst.contractorName !== contractorFilter) return false;
      return true;
    });
  }, [contractorFilter, installers]);

  const progressRows = useMemo(
    () =>
      buildInstallerProgressRows({
        installers: scopedInstallers,
        workOrders,
        attendance,
        leaves,
        defaultQuota,
        targetDate: dateTo || getTodayIsoWIB(),
      }).sort((a, b) => b.totalWo - a.totalWo),
    [attendance, dateTo, defaultQuota, leaves, scopedInstallers, workOrders],
  );

  const summary = useMemo(() => {
    let menunggu = 0;
    let proses = 0;
    let waitingVerification = 0;
    let selesai = 0;
    let overdue = 0;
    let batal = 0;
    const todayIso = getTodayIsoWIB();

    for (const wo of workOrders) {
      if (isWoCancelled(wo.status)) batal += 1;
      else if (isWoCompleted(wo.status)) selesai += 1;
      else if (isWoWaitingVerification(wo.status)) waitingVerification += 1;
      else if (isWoInProgress(wo.status)) proses += 1;
      else menunggu += 1;

      const d = wo.scheduledAt ? wo.scheduledAt.slice(0, 10) : '';
      if (!isWoCancelled(wo.status) && !isWoCompleted(wo.status) && d && d < todayIso) {
        overdue += 1;
      }
    }

    return {
      total: workOrders.length,
      menunggu,
      proses,
      waitingVerification,
      selesai,
      overdue,
      batal,
    };
  }, [workOrders]);

  const handleExport = () => {
    const data = progressRows.map((r) => {
      const denom = Math.max(0, r.totalWo - r.batal);
      const pct = denom > 0 ? Math.round((r.selesai / denom) * 100) : 0;
      return {
        Installer: r.installer.fullName || r.installer.email,
        Email: r.installer.email,
        Kontraktor: r.installer.contractorName || '-',
        'Kuota Harian': r.effectiveQuota,
        'Beban Tanggal Akhir': r.loadToday,
        'Sisa Kuota': Math.max(0, r.remainingQuota),
        'Total WO': r.totalWo,
        Menunggu: r.menunggu,
        Proses: r.proses,
        'Menunggu Verifikasi': r.waitingVerification,
        'Selesai / Approved': r.selesai,
        Overdue: r.overdue,
        Batal: r.batal,
        'Rasio Selesai (%)': pct,
      };
    });
    const sheet = XLSX.utils.json_to_sheet(data);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Progress Installer');
    XLSX.writeFile(book, `MoraJaws_Progress_Installer_${getFilenameStampWIB()}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white border border-border rounded-[6px] p-3 flex flex-wrap items-end gap-2.5">
        <div>
          <label htmlFor="prog-from" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Dari Tanggal (WIB)
          </label>
          <input
            id="prog-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div>
          <label htmlFor="prog-to" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Sampai Tanggal (WIB)
          </label>
          <input
            id="prog-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div>
          <label htmlFor="prog-contractor" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Kontraktor
          </label>
          <select
            id="prog-contractor"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-9 min-w-[140px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
          >
            <option value="">Semua</option>
            {filterOptions.contractors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="prog-area" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Area
          </label>
          <select
            id="prog-area"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="h-9 min-w-[130px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
          >
            <option value="">Semua</option>
            {filterOptions.areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={handleExport}
            disabled={progressRows.length === 0}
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total WO', value: summary.total, tone: 'text-ink' },
          { label: 'Menunggu', value: summary.menunggu, tone: 'text-status-pending' },
          { label: 'Proses', value: summary.proses, tone: 'text-primary' },
          { label: 'Verifikasi', value: summary.waitingVerification, tone: 'text-primary' },
          { label: 'Selesai', value: summary.selesai, tone: 'text-status-done' },
          { label: 'Overdue', value: summary.overdue, tone: summary.overdue > 0 ? 'text-status-cancel' : 'text-ink' },
          { label: 'Batal', value: summary.batal, tone: 'text-ink-muted' },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-border rounded-[6px] px-3 py-2.5">
            <div className="text-[12px] text-ink-muted">{item.label}</div>
            <div className={`text-[20px] font-semibold tabular-nums mt-0.5 ${item.tone}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Progress per Installer Table */}
      <div className="bg-white border border-border rounded-[6px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border flex items-center justify-between text-[12px] text-ink-secondary">
          <span className="font-semibold text-ink">Progress per Installer</span>
          <span className="tabular-nums">{progressRows.length} installer</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-secondary border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-3 font-medium">Installer</th>
                <th className="py-2.5 px-3 font-medium text-right">Beban / Kuota</th>
                <th className="py-2.5 px-3 font-medium text-right">Menunggu</th>
                <th className="py-2.5 px-3 font-medium text-right">Proses</th>
                <th className="py-2.5 px-3 font-medium text-right">Verifikasi</th>
                <th className="py-2.5 px-3 font-medium text-right">Selesai</th>
                <th className="py-2.5 px-3 font-medium text-right">Overdue</th>
                <th className="py-2.5 px-3 font-medium text-right">Batal</th>
                <th className="py-2.5 px-3 font-medium min-w-[140px]">Penyelesaian</th>
                <th className="py-2.5 px-3 font-medium text-right">WhatsApp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-ink-muted">
                    Menghitung progres per installer...
                  </td>
                </tr>
              ) : progressRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-ink-muted">
                    Belum ada data installer untuk filter ini.
                  </td>
                </tr>
              ) : (
                progressRows.map((row) => {
                  const denom = Math.max(0, row.totalWo - row.batal);
                  const pct = denom > 0 ? Math.round((row.selesai / denom) * 100) : 0;
                  const waMessage = buildTaskListWhatsAppMessage({
                    installer: row.installer,
                    workOrders: row.workOrders,
                    targetDate: dateTo || getTodayIsoWIB(),
                    templates: waTemplates,
                  });
                  const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);

                  return (
                    <tr
                      key={row.installer.id}
                      onClick={() => setDetailRow(row)}
                      className="hover:bg-hover cursor-pointer"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-ink">
                          {row.installer.fullName || row.installer.email || row.installer.id}
                        </div>
                        <div className="text-[12px] text-ink-muted">
                          {row.installer.contractorName || '—'}
                          {row.activeLeave && (
                            <span className="ml-1.5 text-status-pending font-medium">
                              · Cuti ({row.activeLeave.kind})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[12px] whitespace-nowrap">
                        <div className="font-medium text-ink">
                          {row.loadToday} / {row.effectiveQuota}
                        </div>
                        <div className={row.remainingQuota <= 0 ? 'text-status-cancel' : 'text-status-done'}>
                          Sisa {Math.max(0, row.remainingQuota)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                        {row.menunggu}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                        {row.proses}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-primary">
                        {row.waitingVerification}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-status-done">
                        {row.selesai}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-cancel">
                        {row.overdue}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink-muted">
                        {row.batal}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-border rounded-[2px] overflow-hidden">
                            <div
                              className="h-full bg-status-done"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[12px] tabular-nums text-ink-secondary w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-7 px-2.5 border border-status-done-border bg-status-done-bg hover:bg-status-done-bg text-status-done rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Kirim WA</span>
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InstallerDetailPanel
        row={detailRow}
        targetDate={dateTo || getTodayIsoWIB()}
        waTemplates={waTemplates}
        onClose={() => setDetailRow(null)}
      />
    </div>
  );
}
