import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerProgressRows,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchAttendanceByDate,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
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

export function InstallersPage() {
  const { user, accessToken, isConfigured } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'leave' | 'present' | 'absent'>('all');
  const [search, setSearch] = useState('');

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
        dateFrom: selectedDate,
        dateTo: selectedDate,
        limit: 2000,
      }),
      fetchAttendanceByDate(selectedDate),
      fetchLeavesOverlapping(selectedDate, selectedDate),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setWaTemplates(settingsRes.settings.waTemplates);
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);
    setAttendance(attRes.records);
    setLeaves(leavesRes.leaves);

    const firstError = installersRes.error || wosRes.error || attRes.error || leavesRes.error || null;
    if (firstError) setError(firstError);
    setLoading(false);
  }, [accessToken, isConfigured, selectedDate, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const rows = useMemo(
    () =>
      buildInstallerProgressRows({
        installers,
        workOrders,
        attendance,
        leaves,
        defaultQuota,
        targetDate: selectedDate,
      }),
    [attendance, defaultQuota, installers, leaves, selectedDate, workOrders],
  );

  const contractors = useMemo(() => {
    const set = new Set<string>();
    for (const inst of installers) {
      if (inst.contractorName) set.add(inst.contractorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [installers]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (contractorFilter && row.installer.contractorName !== contractorFilter) return false;
      if (statusFilter === 'active' && !row.installer.active) return false;
      if (statusFilter === 'inactive' && row.installer.active) return false;
      if (statusFilter === 'leave' && !row.activeLeave) return false;
      if (statusFilter === 'present' && !row.attendance?.inAt) return false;
      if (statusFilter === 'absent' && (row.attendance?.inAt || row.activeLeave)) return false;

      if (q) {
        const hay = `${row.installer.fullName ?? ''} ${row.installer.email} ${row.installer.contractorName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, rows, search, statusFilter]);

  const kpi = useMemo(() => {
    let active = 0;
    let present = 0;
    let onLeave = 0;
    let fullQuota = 0;
    for (const r of rows) {
      if (r.installer.active) active += 1;
      if (r.attendance?.inAt) present += 1;
      if (r.activeLeave) onLeave += 1;
      if (r.installer.active && r.remainingQuota <= 0) fullQuota += 1;
    }
    return { total: rows.length, active, present, onLeave, fullQuota };
  }, [rows]);

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Installer', value: kpi.total, tone: 'text-ink' },
          { label: 'Aktif', value: kpi.active, tone: 'text-status-done' },
          { label: 'Hadir Hari Ini', value: kpi.present, tone: 'text-primary' },
          { label: 'Cuti Approved', value: kpi.onLeave, tone: 'text-status-pending' },
          { label: 'Kuota Penuh', value: kpi.fullQuota, tone: kpi.fullQuota > 0 ? 'text-status-cancel' : 'text-ink' },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-border rounded-[6px] px-3.5 py-2.5">
            <div className="text-[12px] text-ink-muted">{item.label}</div>
            <div className={`text-[20px] font-semibold tabular-nums mt-0.5 ${item.tone}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-border rounded-[6px] p-3 flex flex-wrap items-end gap-2.5">
        <div>
          <label htmlFor="inst-date" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Tanggal (WIB)
          </label>
          <input
            id="inst-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div>
          <label htmlFor="inst-contractor" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Kontraktor
          </label>
          <select
            id="inst-contractor"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-9 min-w-[140px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
          >
            <option value="">Semua</option>
            {contractors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="inst-status" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Status &amp; Absensi
          </label>
          <select
            id="inst-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-9 min-w-[150px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
          >
            <option value="all">Semua</option>
            <option value="active">Akun Aktif</option>
            <option value="inactive">Akun Nonaktif</option>
            <option value="present">Hadir</option>
            <option value="leave">Sedang Cuti</option>
            <option value="absent">Belum Absen</option>
          </select>
        </div>

        <div className="flex-1 min-w-[180px]">
          <label htmlFor="inst-search" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Cari Installer
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              id="inst-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama, email, kontraktor..."
              className="w-full h-9 pl-8 pr-3 border border-border bg-white rounded-[6px] text-[13px] text-ink"
            />
          </div>
        </div>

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

      {error && (
        <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[6px] text-[13px] text-status-cancel">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-border rounded-[6px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-secondary border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-3 font-medium">Installer</th>
                <th className="py-2.5 px-3 font-medium">Kontraktor</th>
                <th className="py-2.5 px-3 font-medium">Status Akun</th>
                <th className="py-2.5 px-3 font-medium">Absensi / Cuti</th>
                <th className="py-2.5 px-3 font-medium text-right">Beban / Kuota</th>
                <th className="py-2.5 px-3 font-medium text-right">Selesai / Total</th>
                <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                    Memuat daftar installer dan catatan absensi...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                    Tidak ada installer yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const full = row.remainingQuota <= 0;
                  const low = row.remainingQuota === 1;
                  const waMessage = buildTaskListWhatsAppMessage({
                    installer: row.installer,
                    workOrders: row.workOrders,
                    targetDate: selectedDate,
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
                          {row.installer.email || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-ink-secondary whitespace-nowrap">
                        {row.installer.contractorName || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[12px] whitespace-nowrap">
                        <span className={row.installer.active ? 'text-status-done font-medium' : 'text-ink-muted'}>
                          {row.installer.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[12px]">
                        {row.activeLeave ? (
                          <div className="text-status-pending font-medium">
                            Cuti ({row.activeLeave.kind})
                            <div className="font-normal text-ink-muted tabular-nums">
                              {row.activeLeave.dateFrom} s.d. {row.activeLeave.dateTo}
                            </div>
                          </div>
                        ) : row.attendance?.inAt ? (
                          <div>
                            <span className="text-status-done font-medium">
                              {row.attendance.outAt ? 'Sudah Pulang' : 'Hadir'}
                            </span>
                            <div className="text-ink-muted tabular-nums">
                              In: {formatDateTimeWIB(row.attendance.inAt)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-ink-muted">Belum Absen</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px]">
                        <div className="font-medium text-ink">
                          {row.loadToday} / {row.effectiveQuota}
                        </div>
                        <div
                          className={
                            full
                              ? 'text-status-cancel'
                              : low
                                ? 'text-status-pending'
                                : 'text-status-done'
                          }
                        >
                          Sisa {Math.max(0, row.remainingQuota)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px] text-ink-secondary">
                        {row.selesai} / {Math.max(0, row.totalWo - row.batal)}
                        {row.overdue > 0 && (
                          <div className="text-status-cancel">{row.overdue} overdue</div>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-7 px-2.5 border border-status-done-border bg-status-done-bg hover:bg-status-done-bg text-status-done rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1"
                            title="Kirim daftar tugas via WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>WA</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => setDetailRow(row)}
                            className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                          >
                            Detail
                          </button>
                        </div>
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
        targetDate={selectedDate}
        waTemplates={waTemplates}
        onClose={() => setDetailRow(null)}
      />
    </div>
  );
}
