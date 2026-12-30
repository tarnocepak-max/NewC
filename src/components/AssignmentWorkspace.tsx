import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  TABLE_DESKTOP_BLOCK,
  TABLE_DESKTOP_FLEX,
  TABLE_MOBILE_BLOCK,
  TABLE_WRAPPER_GAP,
} from '../lib/tableBreakpoint';
import { useSingleExpanded } from '../hooks/useSingleExpanded';
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw, UserPlus } from 'lucide-react';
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
import { Button, SlidingTabs } from './ui';
import { AssignConfirmModal } from './AssignConfirmModal';
import { AssignExcelPanel } from './AssignExcelPanel';
import {
  ActiveFilterChipsBar,
  ColumnDateSortPopover,
  ColumnSearchPopover,
  ColumnSelectDropdown,
  MobileFilterSheet,
  type ActiveFilterChip,
} from './table/ColumnHeaderFilter';
import {
  WorkOrderMobileCard,
  WorkOrderMobileCardSkeleton,
} from './table/WorkOrderMobileCard';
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

export type SortDirection = 'none' | 'asc' | 'desc';

export function getNextClusterSortDir(current: SortDirection): SortDirection {
  if (current === 'none') return 'asc';
  if (current === 'asc') return 'desc';
  return 'none';
}

export function compareWorkOrdersForAssign(
  a: Pick<WorkOrderRow, 'clusterName' | 'slotTime'>,
  b: Pick<WorkOrderRow, 'clusterName' | 'slotTime'>,
  clusterSortDir: SortDirection,
  slotSortDir: SortDirection,
): number {
  if (clusterSortDir !== 'none') {
    const aCluster = a.clusterName?.trim() || '';
    const bCluster = b.clusterName?.trim() || '';
    const aEmpty = aCluster.length === 0;
    const bEmpty = bCluster.length === 0;

    if (aEmpty !== bEmpty) {
      return aEmpty ? 1 : -1;
    }

    if (!aEmpty && !bEmpty) {
      const clusterCmp = aCluster.localeCompare(bCluster, 'id');
      if (clusterCmp !== 0) {
        return clusterSortDir === 'asc' ? clusterCmp : -clusterCmp;
      }
    }
  }

  if (slotSortDir !== 'none') {
    const slotCmp = (a.slotTime || '99:99').localeCompare(b.slotTime || '99:99', 'id');
    if (slotCmp !== 0) {
      return slotSortDir === 'asc' ? slotCmp : -slotCmp;
    }
  }

  return 0;
}

export function AssignmentWorkspace({ mode }: AssignmentWorkspaceProps) {
  const { user, accessToken, isConfigured } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('queue');
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [installerFilter, setInstallerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showLocked, setShowLocked] = useState(false);
  const [slotSortDir, setSlotSortDir] = useState<SortDirection>('none');
  const [clusterSortDir, setClusterSortDir] = useState<SortDirection>('none');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const { expandedId: expandedCardId, toggle: toggleExpandCard } = useSingleExpanded();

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

    const firstError =
      wosRes.error ||
      installersRes.error ||
      (wosRes.truncated
        ? 'Sebagian WO tidak termuat karena melebihi batas 2.000 baris pada tanggal ini.'
        : null);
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
    const list = workOrders.filter((wo) => {
      const unassigned = isWoUnassigned(wo);
      if (mode === 'assign' && !unassigned) return false;
      if (mode === 'reassign' && unassigned) return false;

      if (!showLocked && !isWoAssignableStatus(wo.status)) return false;
      if (contractorFilter && wo.contractor !== contractorFilter) return false;
      if (areaFilter && wo.area !== areaFilter) return false;
      if (mode === 'reassign' && installerFilter && wo.installer !== installerFilter) return false;

      if (q) {
        const hay = `${wo.ticketCode} ${wo.customerName} ${wo.customerId} ${wo.address} ${wo.streetAlt} ${wo.area} ${wo.contractor} ${wo.installer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (clusterSortDir === 'none' && slotSortDir === 'none') return list;
    return [...list].sort((a, b) =>
      compareWorkOrdersForAssign(a, b, clusterSortDir, slotSortDir),
    );
  }, [areaFilter, clusterSortDir, contractorFilter, installerFilter, mode, search, showLocked, slotSortDir, workOrders]);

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

  const resetAllFilters = () => {
    setContractorFilter('');
    setAreaFilter('');
    setInstallerFilter('');
    setSearch('');
    setShowLocked(false);
    setSlotSortDir('none');
    setClusterSortDir('none');
  };

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (selectedDate) {
      list.push({
        id: 'date',
        label: 'Jadwal',
        value: selectedDate,
        onRemove: () => setSelectedDate(''),
      });
    }
    if (search.trim()) {
      list.push({
        id: 'search',
        label: 'Cari',
        value: search.trim(),
        onRemove: () => setSearch(''),
      });
    }
    if (contractorFilter) {
      list.push({
        id: 'contractor',
        label: 'Kontraktor',
        value: contractorFilter,
        onRemove: () => setContractorFilter(''),
      });
    }
    if (areaFilter) {
      list.push({
        id: 'area',
        label: 'Area',
        value: areaFilter,
        onRemove: () => setAreaFilter(''),
      });
    }
    if (mode === 'reassign' && installerFilter) {
      list.push({
        id: 'installer',
        label: 'Installer',
        value: installerFilter,
        onRemove: () => setInstallerFilter(''),
      });
    }
    if (showLocked) {
      list.push({
        id: 'locked',
        label: 'Status Terkunci',
        value: 'Ditampilkan',
        onRemove: () => setShowLocked(false),
      });
    }
    return list;
  }, [areaFilter, contractorFilter, installerFilter, mode, search, selectedDate, showLocked]);

  const mobileActiveFilterCount =
    (selectedDate ? 1 : 0) +
    (contractorFilter ? 1 : 0) +
    (areaFilter ? 1 : 0) +
    (mode === 'reassign' && installerFilter ? 1 : 0) +
    (showLocked ? 1 : 0) +
    (slotSortDir !== 'none' ? 1 : 0) +
    (clusterSortDir !== 'none' ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <SlidingTabs<'queue' | 'excel'>
          ariaLabel={`Tab ${mode === 'reassign' ? 'Reassign' : 'Assign'}`}
          variant="underline"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              id: 'queue',
              label: mode === 'reassign' ? 'WO Sudah Ditugaskan' : 'Antrian Belum Ditugaskan',
            },
            { id: 'excel', label: 'Upload Excel' },
          ]}
        />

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
          {error && (
            <div className="px-4 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[14px] text-[13px] text-status-cancel">
              {error}
            </div>
          )}

          {/* Ringkasan Beban & Kuota Installer */}
          <div className="wo-table-shell p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="font-display text-[13px] font-semibold text-ink">
                Beban &amp; Sisa Kuota Installer — {selectedDate ? formatDateWIB(selectedDate) : 'Semua Tanggal'}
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
                      className={`px-3 py-2 border rounded-[10px] text-[12px] ${
                        leave
                          ? 'bg-status-pending-bg border-status-pending-border'
                          : full
                            ? 'bg-status-cancel-bg border-status-cancel-border'
                            : 'bg-secondary border-border'
                      }`}
                    >
                      <div className="font-semibold text-ink truncate">
                        {inst.fullName || inst.email || inst.id}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5 tabular-nums">
                        <span className="text-ink-secondary truncate">
                          {inst.contractorName || '—'}
                        </span>
                        <span
                          className={
                            full
                              ? 'text-status-cancel font-semibold whitespace-nowrap'
                              : low
                                ? 'text-status-pending font-semibold whitespace-nowrap'
                                : 'text-status-done font-semibold whitespace-nowrap'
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

          {/* Wrapper Tabel WO (Desktop 52px + Header Filter) & Kartu Mobile */}
          <section className={TABLE_WRAPPER_GAP}>
            <div className="wo-table-shell neu-table-raised neu-mobile-seamless overflow-hidden">
              <ActiveFilterChipsBar
                title={`${filteredOrders.length} Work Order`}
                chips={activeChips}
                onResetAll={resetAllFilters}
                uncolumnedFiltersSlot={
                  <label className="h-8 px-2.5 rounded-[10px] border border-border bg-surface hover:bg-hover inline-flex items-center gap-1.5 text-[12px] text-ink-secondary cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showLocked}
                      onChange={(e) => setShowLocked(e.target.checked)}
                      className="accent-primary"
                    />
                    <span>Tampilkan status terkunci</span>
                  </label>
                }
                bulkActionsSlot={
                  selectedOrdersList.length > 0 ? (
                    <div className="px-3 py-2 bg-secondary border border-lilac-soft rounded-[10px] flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[13px] text-primary font-semibold tabular-nums">
                        {selectedOrdersList.length} Work Order dipilih
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedIds(new Set())}
                          className="min-h-[44px] md:min-h-0 md:h-7 px-3 border border-lilac-soft bg-surface hover:bg-hover rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                        >
                          Batal Pilih
                        </button>
                        <button
                          type="button"
                          onClick={() => openModalForOrders(selectedOrdersList)}
                          className="min-h-[44px] md:min-h-0 md:h-7 px-3 bg-primary hover:bg-primary-hover text-surface rounded-[8px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>
                            {mode === 'reassign' ? 'Reassign Terpilih' : 'Assign Terpilih'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : null
                }
                trailingSlot={
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    disabled={loading}
                    className="tactile-control min-h-[44px] md:min-h-0 md:h-8 px-3 rounded-[10px] text-[12px] font-semibold text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                    <span>Muat Ulang</span>
                  </button>
                }
                mobileSearch={{
                  value: search,
                  placeholder: 'Cari WO, pelanggan, Customer ID...',
                  onChange: setSearch,
                  activeFilterCount: mobileActiveFilterCount,
                  onOpenSheet: () => setMobileFilterOpen(true),
                }}
              />

              {/* Helper caption */}
              <div className={`${TABLE_DESKTOP_FLEX} items-center justify-between px-3.5 py-1.5 border-b border-border bg-canvas/50 text-[11px] text-ink-muted`}>
                <span>
                  Status done, cancelled, dan waiting_verification tidak dapat diubah.
                </span>
                <span className="tabular-nums">
                  {selectedDate ? `Tanggal: ${formatDateWIB(selectedDate)}` : 'Semua tanggal jadwal'}
                </span>
              </div>

              {/* Desktop table 52px */}
              <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto max-h-[65dvh]`}>
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead className="wo-table-thead text-[12px] text-ink-secondary">
                    <tr>
                      <th className="p-3 w-11">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          aria-label="Pilih semua WO"
                          className="w-4 h-4 accent-primary cursor-pointer"
                        />
                      </th>
                      <th className="p-3 min-w-[140px]">
                        <ColumnSearchPopover
                          label="WO Number"
                          value={search}
                          placeholder="Cari WO, pelanggan, Customer ID..."
                          onApply={setSearch}
                          submitOnType
                        />
                      </th>
                      <th className="p-3 min-w-[125px]">
                        <ColumnDateSortPopover
                          label="Slot"
                          singleDate={selectedDate}
                          onSingleDateChange={setSelectedDate}
                          sortActive={slotSortDir !== 'none'}
                          sortDir={slotSortDir === 'asc' ? 'asc' : 'desc'}
                          onToggleSort={() =>
                            setSlotSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                          }
                          onSetSort={(dir) => setSlotSortDir(dir)}
                          align="left"
                        />
                      </th>
                      <th className="p-3 min-w-[220px]">
                        <ColumnSearchPopover
                          label="Pelanggan"
                          value={search}
                          placeholder="Nama, Customer ID, alamat..."
                          onApply={setSearch}
                          submitOnType
                        />
                      </th>
                      <th
                        className="p-3 min-w-[150px] whitespace-nowrap"
                        aria-sort={
                          clusterSortDir === 'asc'
                            ? 'ascending'
                            : clusterSortDir === 'desc'
                              ? 'descending'
                              : 'none'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => setClusterSortDir((prev) => getNextClusterSortDir(prev))}
                          className={`inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                            clusterSortDir !== 'none'
                              ? 'text-primary font-semibold'
                              : 'text-ink-secondary hover:text-ink font-semibold'
                          }`}
                          title={
                            clusterSortDir === 'none'
                              ? 'Urutkan Cluster Name (A–Z)'
                              : clusterSortDir === 'asc'
                                ? 'Urutkan Cluster Name (Z–A)'
                                : 'Kembalikan urutan default Cluster Name'
                          }
                        >
                          <span>Cluster Name</span>
                          {clusterSortDir === 'none' ? (
                            <ArrowUpDown className="w-3 h-3 opacity-55 shrink-0" strokeWidth={2} />
                          ) : clusterSortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 shrink-0" strokeWidth={2} />
                          ) : (
                            <ArrowDown className="w-3 h-3 shrink-0" strokeWidth={2} />
                          )}
                        </button>
                      </th>
                      <th className="p-3 min-w-[180px] font-semibold whitespace-nowrap">
                        Alternatif Address / Patokan
                      </th>
                      <th className="p-3 min-w-[140px]">
                        <ColumnSelectDropdown
                          label="Kontraktor"
                          value={contractorFilter}
                          allLabel="Semua Kontraktor"
                          options={filterOptions.contractors.map((c) => ({ value: c, label: c }))}
                          onChange={setContractorFilter}
                        />
                      </th>
                      <th className="p-3 min-w-[120px]">
                        <ColumnSelectDropdown
                          label="Area"
                          value={areaFilter}
                          allLabel="Semua Area"
                          options={filterOptions.areas.map((a) => ({ value: a, label: a }))}
                          onChange={setAreaFilter}
                        />
                      </th>
                      {mode === 'reassign' && (
                        <th className="p-3 min-w-[145px]">
                          <ColumnSelectDropdown
                            label="Installer Asal"
                            value={installerFilter}
                            allLabel="Semua Installer"
                            options={filterOptions.installers.map((n) => ({ value: n, label: n }))}
                            onChange={setInstallerFilter}
                          />
                        </th>
                      )}
                      <th className="p-3 font-semibold whitespace-nowrap">Status</th>
                      <th className="p-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loading ? (
                      Array.from({ length: 5 }).map((_, idx) => (
                        <tr key={idx} className="wo-table-row">
                          <td colSpan={mode === 'reassign' ? 11 : 10} className="p-2">
                            <div className="h-9 rounded-[8px] skeleton-shimmer" />
                          </td>
                        </tr>
                      ))
                    ) : filteredOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={mode === 'reassign' ? 11 : 10}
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
                              onClick={resetAllFilters}
                              className="mt-2 text-[12px] font-semibold text-primary hover:underline cursor-pointer"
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
                            className={`wo-table-row ${
                              checked ? 'wo-table-row-selected' : ''
                            } ${locked ? 'opacity-65' : ''}`}
                          >
                            <td className="wo-table-cell align-middle">
                              <input
                                type="checkbox"
                                disabled={locked}
                                checked={checked}
                                onChange={() => toggleOne(wo.id)}
                                aria-label={`Pilih ${wo.ticketCode}`}
                                className="w-4 h-4 accent-primary disabled:opacity-40 cursor-pointer"
                              />
                            </td>
                            <td className="wo-table-cell align-middle font-code font-semibold text-primary tabular-nums whitespace-nowrap">
                              {wo.ticketCode}
                            </td>
                            <td className="wo-table-cell align-middle text-ink-secondary tabular-nums whitespace-nowrap">
                              {wo.slotTime || '—'}
                            </td>
                            <td className="wo-table-cell align-middle min-w-[200px]">
                              <div className="font-medium text-ink truncate max-w-[240px]">
                                {wo.customerName || '—'}
                              </div>
                              <div className="font-code text-[11px] text-ink-muted tabular-nums truncate max-w-[240px]">
                                {wo.customerId || '—'}
                              </div>
                            </td>
                            <td className="wo-table-cell align-middle text-ink-secondary min-w-[150px]">
                              <div
                                className="truncate max-w-[220px]"
                                title={wo.clusterName?.trim() || undefined}
                              >
                                {wo.clusterName?.trim() || '—'}
                              </div>
                            </td>
                            <td className="wo-table-cell align-middle text-ink-secondary min-w-[180px]">
                              <div
                                className={`line-clamp-2 max-w-[240px] whitespace-pre-wrap break-words ${
                                  wo.streetAlt?.trim() ? '' : 'italic text-ink-muted'
                                }`}
                                title={wo.streetAlt?.trim() || undefined}
                              >
                                {wo.streetAlt?.trim() || 'Belum ada patokan lokasi'}
                              </div>
                            </td>
                            <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                              {wo.contractor || '—'}
                            </td>
                            <td className="wo-table-cell align-middle text-ink-secondary whitespace-nowrap">
                              {wo.area || '—'}
                            </td>
                            {mode === 'reassign' && (
                              <td className="wo-table-cell align-middle text-ink whitespace-nowrap">
                                {wo.installer || '—'}
                              </td>
                            )}
                            <td className="wo-table-cell align-middle whitespace-nowrap">
                              <StatusText status={wo.status} />
                            </td>
                            <td className="wo-table-cell align-middle text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => openModalForOrders([wo])}
                                className="tactile-control h-8 px-3 rounded-[8px] text-[12px] font-semibold text-primary disabled:text-ink-muted disabled:cursor-not-allowed cursor-pointer"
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

            {/* Mobile expandable cards (< 768px) */}
            <div className={`${TABLE_MOBILE_BLOCK} neu-card-list`}>
              {loading ? (
                <div className="neu-card-list">
                  {[1, 2, 3, 4].map((idx) => (
                    <WorkOrderMobileCardSkeleton key={idx} />
                  ))}
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="wo-mobile-card px-4 py-8 text-center space-y-3">
                  <p className="text-[13px] text-ink-muted">
                    {mode === 'reassign'
                      ? 'Tidak ada Work Order yang sudah ditugaskan pada tanggal dan filter ini.'
                      : 'Tidak ada Work Order yang menunggu penugasan pada tanggal dan filter ini.'}
                  </p>
                  {(contractorFilter || areaFilter || installerFilter || search) && (
                    <Button variant="secondary" size="md" onClick={resetAllFilters}>
                      Reset Filter
                    </Button>
                  )}
                </div>
              ) : (
                filteredOrders.map((wo) => {
                  const locked = !isWoAssignableStatus(wo.status);
                  const checked = selectedIds.has(wo.id);
                  const expanded = expandedCardId === wo.id;
                  return (
                    <WorkOrderMobileCard
                      key={wo.id}
                      ticketCode={wo.ticketCode}
                      status={wo.status}
                      customerName={wo.customerName}
                      customerId={wo.customerId}
                      slotTime={wo.slotTime}
                      area={wo.area}
                      expanded={expanded}
                      onToggleExpand={() => toggleExpandCard(wo.id)}
                      selectable
                      selected={checked}
                      selectDisabled={locked}
                      onToggleSelect={() => toggleOne(wo.id)}
                      selectAriaLabel={`Pilih ${wo.ticketCode}`}
                      address={wo.address}
                      extraDetailFields={[
                        { label: 'Cluster Name', value: wo.clusterName?.trim() || '—' },
                        {
                          label: 'Alternatif Address / Patokan',
                          value: wo.streetAlt?.trim() ? (
                            <span className="whitespace-pre-wrap break-words">
                              {wo.streetAlt.trim()}
                            </span>
                          ) : (
                            <span className="italic text-ink-muted">Belum ada patokan lokasi</span>
                          ),
                        },
                      ]}
                      fdtCode={wo.fdtCode}
                      fatCode={wo.fatCode}
                      category={wo.serviceType}
                      contractor={wo.contractor}
                      installer={wo.installer}
                      phone={wo.phone1}
                      primaryAction={{
                        label: mode === 'reassign' ? 'Reassign WO' : 'Assign WO',
                        ariaLabel: `${mode === 'reassign' ? 'Reassign' : 'Assign'} WO ${wo.ticketCode || wo.id}`,
                        title: mode === 'reassign' ? 'Reassign WO' : 'Assign WO',
                        icon: <UserPlus className="w-5 h-5" strokeWidth={2} />,
                        disabled: locked,
                        onClick: () => openModalForOrders([wo]),
                      }}
                    />
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* Mobile bottom sheet filter */}
      <MobileFilterSheet
        open={mobileFilterOpen}
        title={mode === 'reassign' ? 'Filter & Urutkan Reassign' : 'Filter & Urutkan Assign'}
        onClose={() => setMobileFilterOpen(false)}
        onReset={resetAllFilters}
      >
        <div className="space-y-1">
          <label className="block text-[12px] font-semibold text-ink-secondary">
            Tanggal Jadwal (WIB)
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="neu-input w-full min-h-[44px] px-3 text-[13px] tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[12px] font-semibold text-ink-secondary">Kontraktor</label>
          <select
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="neu-input w-full min-h-[44px] px-3 text-[13px]"
          >
            <option value="">Semua Kontraktor</option>
            {filterOptions.contractors.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[12px] font-semibold text-ink-secondary">Area</label>
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="neu-input w-full min-h-[44px] px-3 text-[13px]"
          >
            <option value="">Semua Area</option>
            {filterOptions.areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>

        {mode === 'reassign' && (
          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-ink-secondary">
              Installer Asal
            </label>
            <select
              value={installerFilter}
              onChange={(e) => setInstallerFilter(e.target.value)}
              className="neu-input w-full min-h-[44px] px-3 text-[13px]"
            >
              <option value="">Semua Installer</option>
              {filterOptions.installers.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <label className="block text-[12px] font-semibold text-ink-secondary">Urutkan Slot</label>
          <select
            value={slotSortDir}
            onChange={(e) => setSlotSortDir(e.target.value as 'none' | 'asc' | 'desc')}
            className="neu-input w-full min-h-[44px] px-3 text-[13px]"
          >
            <option value="none">Urutan Bawaan</option>
            <option value="asc">Slot Paling Awal</option>
            <option value="desc">Slot Paling Akhir</option>
          </select>
        </div>

        <label className="min-h-[44px] px-3 rounded-[10px] border border-border bg-canvas flex items-center gap-2.5 text-[13px] text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={showLocked}
            onChange={(e) => setShowLocked(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          <span>Tampilkan status terkunci</span>
        </label>
      </MobileFilterSheet>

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
