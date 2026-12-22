import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerLoadKey,
  computeInstallerLoadMap,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
  findApprovedLeaveForDate,
  getEffectiveQuota,
  isWoAssignableStatus,
  isWoCancelled,
  isWoUnassigned,
} from '../lib/leaderOps';
import { StatusText } from './StatusText';
import { AssignConfirmModal } from './AssignConfirmModal';
import { AssignExcelPanel } from './AssignExcelPanel';
import type {
  AssignMode,
  InstallerDirectoryItem,
  LeaveRecord,
  WorkOrderRow,
} from '../types/app';

interface AssignmentWorkspaceProps {
  mode: AssignMode;
}

type WorkspaceTab = 'queue' | 'excel';

export function AssignmentWorkspace({ mode }: AssignmentWorkspaceProps) {
  const { user, accessToken, isConfigured } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('queue');
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [installerFilter, setInstallerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showLocked, setShowLocked] = useState(false);

  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modalOrders, setModalOrders] = useState<WorkOrderRow[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      setError('Supabase belum dikonfigurasi. Hubungkan environment Supabase terlebih dahulu.');
      return;
    }

    setLoading(true);
    setError(null);

    const [settingsRes, installersRes, wosRes, leavesRes] = await Promise.all([
      fetchAppSettings(),
      fetchInstallersDirectory(accessToken, user),
      fetchWorkOrdersForRange({
        dateFrom: selectedDate || undefined,
        dateTo: selectedDate || undefined,
        limit: 2000,
      }),
      fetchLeavesOverlapping(selectedDate || getTodayIsoWIB(), selectedDate || getTodayIsoWIB()),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);
    setLeaves(leavesRes.leaves);
    setSelectedIds(new Set());

    const firstError = wosRes.error || installersRes.error || null;
    if (firstError) {
      setError(firstError);
    }
    setLoading(false);
  }, [accessToken, isConfigured, selectedDate, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const baseLoadMap = useMemo(
    () => computeInstallerLoadMap(workOrders, installers),
    [installers, workOrders],
  );

  // Daftar opsi filter unik dari data tanggal terpilih
  const filterOptions = useMemo(() => {
    const contractors = new Set<string>();
    const areas = new Set<string>();
    const instNames = new Set<string>();
    for (const wo of workOrders) {
      if (wo.contractor.trim()) contractors.add(wo.contractor.trim());
      if (wo.area.trim()) areas.add(wo.area.trim());
      if (wo.installer.trim()) instNames.add(wo.installer.trim());
    }
    return {
      contractors: Array.from(contractors).sort((a, b) => a.localeCompare(b, 'id')),
      areas: Array.from(areas).sort((a, b) => a.localeCompare(b, 'id')),
      installers: Array.from(instNames).sort((a, b) => a.localeCompare(b, 'id')),
    };
  }, [workOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((wo) => {
      const unassigned = isWoUnassigned(wo);
      if (mode === 'assign' && !unassigned) return false;
      if (mode === 'reassign' && unassigned) return false;

      if (!showLocked && !isWoAssignableStatus(wo.status)) return false;
      if (contractorFilter && wo.contractor !== contractorFilter) return false;
      if (areaFilter && wo.area !== areaFilter) return false;
      if (mode === 'reassign' && installerFilter && wo.installer !== installerFilter) return false;

      if (q) {
        const hay = `${wo.ticketCode} ${wo.customerName} ${wo.address} ${wo.area} ${wo.installer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [areaFilter, contractorFilter, installerFilter, mode, search, showLocked, workOrders]);

  // Ringkasan beban & sisa kuota installer pada tanggal terpilih
  const installerQuotaSnapshot = useMemo(() => {
    const active = installers.filter((i) => i.active);
    const filtered = contractorFilter
      ? active.filter(
          (i) =>
            (i.contractorName || '').toLowerCase() === contractorFilter.toLowerCase() ||
            (i.contractorId || '').toLowerCase() === contractorFilter.toLowerCase(),
        )
      : active;

    return filtered
      .map((inst) => {
        const effQuota = getEffectiveQuota(inst, defaultQuota);
        const load = baseLoadMap.get(buildInstallerLoadKey(inst.id, selectedDate)) ?? 0;
        const remaining = effQuota - load;
        const leave = findApprovedLeaveForDate(inst.id, selectedDate, leaves);
        return { inst, effQuota, load, remaining, leave };
      })
      .sort((a, b) => {
        if (Boolean(a.leave) !== Boolean(b.leave)) return a.leave ? 1 : -1;
        return b.remaining - a.remaining;
      });
  }, [baseLoadMap, contractorFilter, defaultQuota, installers, leaves, selectedDate]);

  const selectableIds = useMemo(
    () =>
      filteredOrders
        .filter((wo) => isWoAssignableStatus(wo.status) && !isWoCancelled(wo.status))
        .map((wo) => wo.id),
    [filteredOrders],
  );

  const allSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableIds));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openModalForOrders = (targetOrders: WorkOrderRow[]) => {
    setModalOrders(targetOrders);
    setModalOpen(true);
  };

  const selectedOrdersList = useMemo(
    () => filteredOrders.filter((wo) => selectedIds.has(wo.id)),
    [filteredOrders, selectedIds],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <nav aria-label={`Tab ${mode === 'reassign' ? 'Reassign' : 'Assign'}`} className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`py-2.5 text-[13px] font-medium border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'queue'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {mode === 'reassign' ? 'WO Sudah Ditugaskan' : 'Antrian Belum Ditugaskan'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`py-2.5 text-[13px] font-medium border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'excel'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Upload Excel
          </button>
        </nav>

        <div className="flex items-center gap-2 pb-2 text-[12px] text-ink-secondary tabular-nums">
          <span>Default kuota: {defaultQuota}/hari</span>
          <span className="text-border" aria-hidden="true">·</span>
          <span>
            {user?.role === 'superadmin'
              ? 'Superadmin: boleh melewati batas kuota'
              : 'Leader: dibatasi kuota harian'}
          </span>
        </div>
      </div>

      {activeTab === 'excel' ? (
        <AssignExcelPanel
          mode={mode}
          installers={installers}
          defaultQuota={defaultQuota}
          user={user}
          onExecuted={() => void loadData()}
        />
      ) : (
        <div className="space-y-4">
          {/* Bar filter */}
          <div className="bg-white border border-border rounded-[6px] p-3 flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor={`${mode}-date`}
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Tanggal Jadwal (WIB)
              </label>
              <input
                id={`${mode}-date`}
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
              />
            </div>

            <div>
              <label
                htmlFor={`${mode}-contractor`}
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Kontraktor
              </label>
              <select
                id={`${mode}-contractor`}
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
              <label
                htmlFor={`${mode}-area`}
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Area
              </label>
              <select
                id={`${mode}-area`}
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

            {mode === 'reassign' && (
              <div>
                <label
                  htmlFor={`${mode}-inst`}
                  className="block text-[12px] font-medium text-ink-secondary mb-1"
                >
                  Installer Asal
                </label>
                <select
                  id={`${mode}-inst`}
                  value={installerFilter}
                  onChange={(e) => setInstallerFilter(e.target.value)}
                  className="h-9 min-w-[150px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
                >
                  <option value="">Semua</option>
                  {filterOptions.installers.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex-1 min-w-[180px]">
              <label
                htmlFor={`${mode}-search`}
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Cari
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                <input
                  id={`${mode}-search`}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="WO Number, pelanggan, alamat..."
                  className="w-full h-9 pl-8 pr-3 border border-border bg-white rounded-[6px] text-[13px] text-ink"
                />
              </div>
            </div>

            <label className="h-9 inline-flex items-center gap-1.5 text-[12px] text-ink-secondary px-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showLocked}
                onChange={(e) => setShowLocked(e.target.checked)}
                className="rounded border-border"
              />
              <span>Tampilkan status terkunci</span>
            </label>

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

          {/* Ringkasan Beban & Kuota Installer */}
          <div className="bg-white border border-border rounded-[6px] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="text-[13px] font-semibold text-ink">
                Beban &amp; Sisa Kuota Installer — {formatDateWIB(selectedDate)}
              </h2>
              <span className="text-[12px] text-ink-muted tabular-nums">
                {installerQuotaSnapshot.length} installer aktif
              </span>
            </div>

            {installerQuotaSnapshot.length === 0 ? (
              <div className="text-[12px] text-ink-muted py-2">
                Belum ada data installer aktif yang sesuai filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {installerQuotaSnapshot.map(({ inst, effQuota, load, remaining, leave }) => {
                  const full = remaining <= 0;
                  const low = remaining === 1;
                  return (
                    <div
                      key={inst.id}
                      className={`px-3 py-2 border rounded-[6px] text-[12px] ${
                        leave
                          ? 'bg-status-pending-bg border-status-pending-border'
                          : full
                            ? 'bg-status-cancel-bg border-status-cancel-border'
                            : 'bg-secondary border-border'
                      }`}
                    >
                      <div className="font-medium text-ink truncate">
                        {inst.fullName || inst.email || inst.id}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5 tabular-nums">
                        <span className="text-ink-secondary truncate">
                          {inst.contractorName || '—'}
                        </span>
                        <span
                          className={
                            full
                              ? 'text-status-cancel font-medium whitespace-nowrap'
                              : low
                                ? 'text-status-pending font-medium whitespace-nowrap'
                                : 'text-status-done font-medium whitespace-nowrap'
                          }
                        >
                          {load}/{effQuota} · sisa {Math.max(0, remaining)}
                        </span>
                      </div>
                      {leave && (
                        <div className="text-status-pending font-medium mt-0.5 truncate">
                          Cuti: {leave.kind} ({leave.dateFrom}–{leave.dateTo})
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Aksi massal saat ada WO terpilih */}
          {selectedOrdersList.length > 0 && (
            <div className="px-4 py-2.5 bg-secondary border border-lilac-soft rounded-[6px] flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-primary font-medium tabular-nums">
                {selectedOrdersList.length} Work Order dipilih
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="h-8 px-3 border border-lilac-soft bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  onClick={() => openModalForOrders(selectedOrdersList)}
                  className="h-8 px-3 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {mode === 'reassign' ? 'Reassign Terpilih' : 'Assign Terpilih'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Tabel Work Order */}
          <div className="bg-white border border-border rounded-[6px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between text-[12px] text-ink-secondary">
              <span className="tabular-nums font-medium text-ink">
                {filteredOrders.length} Work Order
              </span>
              <span>
                Status approved, cancelled, dan waiting_verification tidak dapat diubah.
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-secondary border-b border-border text-[12px] text-ink-secondary">
                  <tr>
                    <th className="py-2.5 px-3 w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label="Pilih semua WO"
                        className="rounded border-border"
                      />
                    </th>
                    <th className="py-2.5 px-3 font-medium">WO Number</th>
                    <th className="py-2.5 px-3 font-medium">Slot</th>
                    <th className="py-2.5 px-3 font-medium">Pelanggan &amp; Alamat</th>
                    <th className="py-2.5 px-3 font-medium">Kontraktor · Area</th>
                    {mode === 'reassign' && (
                      <th className="py-2.5 px-3 font-medium">Installer Saat Ini</th>
                    )}
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={mode === 'reassign' ? 8 : 7}
                        className="py-10 px-4 text-center text-ink-muted"
                      >
                        Memuat daftar Work Order dan beban kuota installer...
                      </td>
                    </tr>
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={mode === 'reassign' ? 8 : 7}
                        className="py-10 px-4 text-center text-ink-muted"
                      >
                        <div>
                          {mode === 'reassign'
                            ? 'Tidak ada Work Order yang sudah ditugaskan pada tanggal dan filter ini.'
                            : 'Tidak ada Work Order yang menunggu penugasan pada tanggal dan filter ini.'}
                        </div>
                        {(contractorFilter || areaFilter || installerFilter || search) && (
                          <button
                            type="button"
                            onClick={() => {
                              setContractorFilter('');
                              setAreaFilter('');
                              setInstallerFilter('');
                              setSearch('');
                            }}
                            className="mt-2 text-[12px] font-medium text-primary hover:underline cursor-pointer"
                          >
                            Reset filter
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((wo) => {
                      const locked = !isWoAssignableStatus(wo.status);
                      const checked = selectedIds.has(wo.id);
                      return (
                        <tr
                          key={wo.id}
                          className={`${locked ? 'bg-secondary opacity-75' : 'hover:bg-hover'}`}
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={checked}
                              onChange={() => toggleOne(wo.id)}
                              aria-label={`Pilih ${wo.ticketCode}`}
                              className="rounded border-border disabled:opacity-40"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[12px] tabular-nums text-ink whitespace-nowrap">
                            {wo.ticketCode}
                          </td>
                          <td className="py-2.5 px-3 text-[12px] tabular-nums text-ink-secondary whitespace-nowrap">
                            {wo.slotTime || '—'}
                          </td>
                          <td className="py-2.5 px-3 min-w-[200px]">
                            <div className="font-medium text-ink">
                              {wo.customerName || '—'}
                            </div>
                            <div className="text-[12px] text-ink-muted line-clamp-1">
                              {[wo.address, wo.clusterName].filter(Boolean).join(', ') || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[12px] text-ink-secondary whitespace-nowrap">
                            {wo.contractor || '—'}
                            <span className="mx-1.5 text-border" aria-hidden="true">·</span>
                            <span className="text-ink-muted">{wo.area || '—'}</span>
                          </td>
                          {mode === 'reassign' && (
                            <td className="py-2.5 px-3 text-[12px] text-ink whitespace-nowrap">
                              {wo.installer || '—'}
                            </td>
                          )}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <StatusText status={wo.status} />
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => openModalForOrders([wo])}
                              className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-primary disabled:text-ink-muted disabled:cursor-not-allowed cursor-pointer"
                            >
                              {mode === 'reassign' ? 'Reassign' : 'Assign'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <AssignConfirmModal
        open={modalOpen}
        mode={mode}
        orders={modalOrders}
        installers={installers}
        baseLoadMap={baseLoadMap}
        leaves={leaves}
        defaultQuota={defaultQuota}
        user={user}
        onClose={() => setModalOpen(false)}
        onExecuted={() => void loadData()}
      />
    </div>
  );
}
