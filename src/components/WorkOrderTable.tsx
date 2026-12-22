import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Eye,
  MapPin,
  RefreshCw,
  X,
} from 'lucide-react';
import type { WorkOrderFilter, WorkOrderFilterOptions, WorkOrderRow } from '../types/app';
import { fetchWorkOrderFilterOptions, fetchWorkOrders } from '../lib/workOrders';
import {
  formatDateTimeWIB,
  formatDateWIB,
  formatOverdueDuration,
  getOverdueDaysWIB,
  isOverdueStatusFinal,
} from '../lib/date';
import { exportWorkOrdersToExcel, type ExportColumnDef } from '../lib/exportExcel';
import { StatusText } from './StatusText';
import { WorkOrderSidePanel } from './WorkOrderSidePanel';
import { RescheduleModal } from './RescheduleModal';
import {
  HeaderCategoryDropdown,
  HeaderDateSortFilterPopover,
  HeaderSearchPopover,
  HeaderSortButton,
  TableResetFilterButton,
  type HeaderDropdownOption,
} from './InteractiveTableHeader';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';

interface ActiveFilterChip {
  id: string;
  label: string;
  value: string;
  onRemove: () => void;
}

type ColumnKey = ExportColumnDef['key'];

interface ColumnConfig extends ExportColumnDef {
  defaultVisible: boolean;
  overdueDefault?: boolean;
  sortable?: WorkOrderFilter['sortBy'];
}

const ALL_COLUMNS: ColumnConfig[] = [
  { key: 'ticketCode', label: 'WO Number', defaultVisible: true, overdueDefault: true, sortable: 'ticketCode' },
  { key: 'customerName', label: 'Pelanggan', defaultVisible: true, overdueDefault: true },
  { key: 'phone1', label: 'Telepon', defaultVisible: false, overdueDefault: false },
  { key: 'address', label: 'Alamat', defaultVisible: true, overdueDefault: false },
  { key: 'area', label: 'Area', defaultVisible: true, overdueDefault: true },
  { key: 'slotTime', label: 'Slot', defaultVisible: true, overdueDefault: true },
  { key: 'source', label: 'Sumber', defaultVisible: false, overdueDefault: false },
  { key: 'serviceType', label: 'Kategori', defaultVisible: false, overdueDefault: false },
  { key: 'contractor', label: 'Kontraktor', defaultVisible: true, overdueDefault: true },
  { key: 'installer', label: 'Installer', defaultVisible: true, overdueDefault: true },
  { key: 'status', label: 'Status', defaultVisible: true, overdueDefault: true, sortable: 'status' },
  { key: 'scheduledAt', label: 'Jadwal (WIB)', defaultVisible: true, overdueDefault: true, sortable: 'scheduledAt' },
  { key: 'overdueDays', label: 'Lama Overdue', defaultVisible: false, overdueDefault: true },
  { key: 'updatedAt', label: 'Diperbarui (WIB)', defaultVisible: false, overdueDefault: false, sortable: 'updatedAt' },
];

const DEFAULT_STATUS_OPTIONS = ['Menunggu', 'Proses', 'Overdue', 'Selesai', 'Approved', 'Cancelled', 'Batal'];

interface WorkOrderTableProps {
  title?: string;
  defaultPageSize?: number;
  exportPrefix?: string;
  forceCardLayout?: boolean;
  mode?: 'all' | 'overdue';
  enableReschedule?: boolean;
  defaultFiltersOpen?: boolean;
  refreshSignal?: number;
  onDataLoaded?: (rows: WorkOrderRow[], total: number) => void;
}

export function WorkOrderTable({
  title,
  defaultPageSize = 25,
  exportPrefix = 'MoraJaws_TiketWO',
  mode = 'all',
  enableReschedule = false,
  refreshSignal = 0,
  onDataLoaded,
}: WorkOrderTableProps) {
  const isOverdueMode = mode === 'overdue';
  const defaultSortBy: WorkOrderFilter['sortBy'] = 'scheduledAt';
  const defaultSortDir: WorkOrderFilter['sortDir'] = isOverdueMode ? 'asc' : 'desc';
  const { user } = useAuth();
  const { settings } = useSettings();

  const [filter, setFilter] = useState<WorkOrderFilter>(() => {
    const params = new URLSearchParams(window.location.search);
    const dateParam = params.get('date') || '';
    const statusParam = params.get('status') || 'SEMUA';
    const contractorParam = params.get('contractor') || '';
    return {
      search: '',
      status: statusParam,
      dateFrom: dateParam,
      dateTo: dateParam,
      contractor: contractorParam,
      area: '',
      slot: '',
      installer: '',
      sortBy: defaultSortBy,
      sortDir: defaultSortDir,
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
    };
  });

  const [showColumnsMenu, setShowColumnsMenu] = useState(false);

  const orderedColumns = useMemo<ColumnConfig[]>(() => {
    if (isOverdueMode || !user) return ALL_COLUMNS;
    const prefs = settings.columnConfig[user.role];
    if (!prefs?.length) return ALL_COLUMNS;
    const byKey = new Map(ALL_COLUMNS.map((c) => [c.key, c]));
    const out: ColumnConfig[] = [];
    const seen = new Set<ColumnKey>();
    for (const item of prefs) {
      const col = byKey.get(item.key);
      if (!col || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push(col);
    }
    for (const col of ALL_COLUMNS) {
      if (!seen.has(col.key)) out.push(col);
    }
    return out;
  }, [isOverdueMode, settings.columnConfig, user]);

  const roleDefaultVisibleKeys = useMemo<ColumnKey[]>(() => {
    if (isOverdueMode || !user) {
      return ALL_COLUMNS.filter((c) => (isOverdueMode ? Boolean(c.overdueDefault) : c.defaultVisible)).map(
        (c) => c.key,
      );
    }
    const prefs = settings.columnConfig[user.role];
    if (!prefs?.length) {
      return ALL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key);
    }
    const keys = prefs.filter((p) => p.visible).map((p) => p.key);
    return keys.length > 0 ? keys : ALL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key);
  }, [isOverdueMode, settings.columnConfig, user]);

  const [visibleKeys, setVisibleKeys] = useState<ColumnKey[]>(() => roleDefaultVisibleKeys);

  useEffect(() => {
    setVisibleKeys(roleDefaultVisibleKeys);
  }, [roleDefaultVisibleKeys]);

  const [filterOptions, setFilterOptions] = useState<WorkOrderFilterOptions>({
    contractors: [],
    areas: [],
    slots: [],
    installers: [],
    statuses: [],
  });

  const [rows, setRows] = useState<WorkOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [resultState, setResultState] = useState<
    'ready' | 'unconfigured' | 'schema_pending' | 'error'
  >('unconfigured');
  const [stateMessage, setStateMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<WorkOrderRow | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [rescheduleTargets, setRescheduleTargets] = useState<WorkOrderRow[]>([]);

  const colMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setShowColumnsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchWorkOrderFilterOptions().then((opts) => {
      if (active) setFilterOptions(opts);
    });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await fetchWorkOrders(filter);
    setRows(res.rows);
    setTotal(res.total);
    setResultState(res.state);
    setStateMessage(res.message);
    setLoading(false);
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(res.rows.map((r) => r.id));
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
    onDataLoaded?.(res.rows, res.total);
  }, [filter, onDataLoaded]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const statusOptions = useMemo(() => {
    const merged = new Set<string>([...DEFAULT_STATUS_OPTIONS, ...filterOptions.statuses]);
    const list = Array.from(merged);
    if (isOverdueMode) {
      return list.filter((s) => !isOverdueStatusFinal(s));
    }
    return list;
  }, [filterOptions.statuses, isOverdueMode]);

  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => visibleKeys.includes(c.key) && c.key !== 'customerId'),
    [orderedColumns, visibleKeys],
  );

  const visibleKeySet = useMemo(() => new Set(visibleColumns.map((c) => c.key)), [visibleColumns]);

  // Field-level visibility flags for the 8-column layout (max 2 fields per column)
  const showTicket = visibleKeySet.has('ticketCode');
  const showScheduled = visibleKeySet.has('scheduledAt');
  const showWoScheduleCol = showTicket || showScheduled;

  const showCustomer = visibleKeySet.has('customerName');
  const showAddress = visibleKeySet.has('address');
  const showCustomerAddressCol = showCustomer || showAddress;

  const showPhone = visibleKeySet.has('phone1');
  const showSlot = visibleKeySet.has('slotTime');
  const showPhoneSlotCol = showPhone || showSlot;

  const showArea = visibleKeySet.has('area');
  const showContractor = visibleKeySet.has('contractor');
  const showAreaContractorCol = showArea || showContractor;

  const showInstaller = visibleKeySet.has('installer');
  const showSource = visibleKeySet.has('source');
  const showInstallerSourceCol = showInstaller || showSource;

  const showStatus = visibleKeySet.has('status');
  const showOverdue = visibleKeySet.has('overdueDays');
  const showStatusOverdueCol = showStatus || showOverdue;

  const showCategory = visibleKeySet.has('serviceType');
  const showUpdated = visibleKeySet.has('updatedAt');
  const showCategoryUpdatedCol = showCategory || showUpdated;

  const installerOptions = useMemo<HeaderDropdownOption[]>(
    () => [
      { value: '__EMPTY__', label: 'Belum Ditugaskan' },
      ...filterOptions.installers.map((inst) => ({ value: inst, label: inst })),
    ],
    [filterOptions.installers],
  );

  const tableColSpan =
    (enableReschedule ? 1 : 0) +
    (showWoScheduleCol ? 1 : 0) +
    (showCustomerAddressCol ? 1 : 0) +
    (showPhoneSlotCol ? 1 : 0) +
    (showAreaContractorCol ? 1 : 0) +
    (showInstallerSourceCol ? 1 : 0) +
    (showStatusOverdueCol ? 1 : 0) +
    (showCategoryUpdatedCol ? 1 : 0) +
    1;

  const headerDivider = (
    <span
      aria-hidden="true"
      className="text-[var(--wo-primary-border)] font-normal select-none px-0.5 shrink-0"
    >
      |
    </span>
  );

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (filter.search.trim()) {
      list.push({
        id: 'search',
        label: 'Cari',
        value: filter.search.trim(),
        onRemove: () => {
          setFilter((prev) => ({ ...prev, search: '', page: 1 }));
        },
      });
    }
    if (filter.status && filter.status !== 'SEMUA') {
      list.push({
        id: 'status',
        label: 'Status',
        value: filter.status === '__UNASSIGNED__' ? 'Belum Assign' : filter.status,
        onRemove: () => setFilter((prev) => ({ ...prev, status: 'SEMUA', page: 1 })),
      });
    }
    if (filter.contractor) {
      list.push({
        id: 'contractor',
        label: 'Kontraktor',
        value: filter.contractor,
        onRemove: () => setFilter((prev) => ({ ...prev, contractor: '', page: 1 })),
      });
    }
    if (filter.area) {
      list.push({
        id: 'area',
        label: 'Area',
        value: filter.area,
        onRemove: () => setFilter((prev) => ({ ...prev, area: '', page: 1 })),
      });
    }
    if (filter.slot) {
      list.push({
        id: 'slot',
        label: 'Slot',
        value: filter.slot,
        onRemove: () => setFilter((prev) => ({ ...prev, slot: '', page: 1 })),
      });
    }
    if (filter.installer) {
      list.push({
        id: 'installer',
        label: 'Installer',
        value: filter.installer === '__EMPTY__' ? 'Belum Ditugaskan' : filter.installer,
        onRemove: () => setFilter((prev) => ({ ...prev, installer: '', page: 1 })),
      });
    }
    if (filter.dateFrom || filter.dateTo) {
      const rangeText =
        filter.dateFrom && filter.dateTo
          ? filter.dateFrom === filter.dateTo
            ? filter.dateFrom
            : `${filter.dateFrom} s.d. ${filter.dateTo}`
          : filter.dateFrom || `s.d. ${filter.dateTo}`;
      list.push({
        id: 'date',
        label: 'Jadwal',
        value: rangeText,
        onRemove: () => setFilter((prev) => ({ ...prev, dateFrom: '', dateTo: '', page: 1 })),
      });
    }
    return list;
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
  const safePage = Math.min(Math.max(1, filter.page), totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * filter.pageSize + 1;
  const rangeEnd = Math.min(total, safePage * filter.pageSize);

  const selectableRows = useMemo(
    () => rows.filter((r) => !isOverdueStatusFinal(r.status)),
    [rows],
  );
  const allPageSelected =
    selectableRows.length > 0 && selectableRows.every((r) => selectedIds.has(r.id));

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      if (allPageSelected) return new Set();
      return new Set(selectableRows.map((r) => r.id));
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedOrders = useMemo(
    () => rows.filter((r) => selectedIds.has(r.id)),
    [rows, selectedIds],
  );

  const toggleColumn = (key: ColumnKey) => {
    setVisibleKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSort = (sortKey: WorkOrderFilter['sortBy']) => {
    setFilter((prev) => {
      if (sortKey === defaultSortBy) {
        if (prev.sortBy !== defaultSortBy) {
          return { ...prev, sortBy: defaultSortBy, sortDir: 'asc', page: 1 };
        }
        return {
          ...prev,
          sortBy: defaultSortBy,
          sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
          page: 1,
        };
      }
      if (prev.sortBy !== sortKey) {
        return { ...prev, sortBy: sortKey, sortDir: 'asc', page: 1 };
      }
      if (prev.sortDir === 'asc') {
        return { ...prev, sortBy: sortKey, sortDir: 'desc', page: 1 };
      }
      return { ...prev, sortBy: defaultSortBy, sortDir: defaultSortDir, page: 1 };
    });
  };

  const applySearchValue = useCallback((nextVal: string) => {
    setFilter((prev) =>
      prev.search === nextVal ? prev : { ...prev, search: nextVal, page: 1 },
    );
  }, []);

  const resetFilters = () => {
    setFilter({
      search: '',
      status: 'SEMUA',
      dateFrom: '',
      dateTo: '',
      contractor: '',
      area: '',
      slot: '',
      installer: '',
      sortBy: defaultSortBy,
      sortDir: defaultSortDir,
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
    });
  };

  const handleExport = () => {
    exportWorkOrdersToExcel(rows, visibleColumns, exportPrefix);
  };

  const emptyMessage = useMemo(() => {
    if (resultState === 'unconfigured' || resultState === 'schema_pending' || resultState === 'error') {
      return stateMessage;
    }
    return isOverdueMode
      ? 'Tidak ada tiket overdue saat ini.'
      : 'Tidak ada Work Order yang cocok dengan filter saat ini.';
  }, [resultState, stateMessage, isOverdueMode]);

  const bulkBar =
    enableReschedule && selectedOrders.length > 0 ? (
      <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--wo-bg-secondary)] border border-[var(--wo-primary-border)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="font-bold tabular-nums text-[var(--wo-primary)]">
          {selectedOrders.length} tiket dipilih
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="wo-btn-3d-white h-[34px] px-3 text-[11px]"
          >
            Batal Pilih
          </button>
          <button
            type="button"
            onClick={() => setRescheduleTargets(selectedOrders)}
            className="wo-btn-3d-primary min-h-[34px]"
          >
            <CalendarClock className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Reschedule Terpilih ({selectedOrders.length})</span>
          </button>
        </div>
      </div>
    ) : null;

  const paginationContent = (
    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px]">
      <div className="flex flex-wrap items-center gap-3 tabular-nums">
        <span className="font-medium text-[var(--wo-text-secondary)]">
          {total === 0
            ? 'Menampilkan 0–0 dari 0 tiket'
            : `Menampilkan ${rangeStart}–${rangeEnd} dari ${total} tiket`}
        </span>
        <label
          htmlFor={`page-size-${mode}`}
          className="inline-flex items-center gap-1.5 text-[var(--wo-text-muted)]"
        >
          <span className="font-medium">Baris:</span>
          <select
            id={`page-size-${mode}`}
            value={filter.pageSize}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                pageSize: Number(e.target.value),
                page: 1,
              }))
            }
            className="wo-control !min-h-[34px] px-2.5 tabular-nums font-semibold"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>
      </div>

      <div className="flex items-center gap-2 tabular-nums">
        <span className="font-code text-[12px] font-semibold px-2 whitespace-nowrap text-[var(--wo-text)]">
          Hal {safePage} / {totalPages}
        </span>
        <button
          type="button"
          aria-label="Halaman sebelumnya"
          disabled={safePage <= 1}
          onClick={() => setFilter((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
          className="wo-btn-3d-white min-h-[36px] md:min-h-[34px] px-3 text-[12px]"
        >
          <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
          <span>Prev</span>
        </button>
        <button
          type="button"
          aria-label="Halaman berikutnya"
          disabled={safePage >= totalPages}
          onClick={() =>
            setFilter((prev) => ({ ...prev, page: Math.min(totalPages, prev.page + 1) }))
          }
          className="wo-btn-3d-white min-h-[36px] md:min-h-[34px] px-3 text-[12px]"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );

  return (
    <section>
      {/* Main table wrapper — intentionally NO overflow:hidden so Kolom menu never clips */}
      <div className="wo-card">
        {/* Top Toolbar */}
        <div className="wo-toolbar wo-toolbar-attached px-4 py-3.5 space-y-2.5">
          {/* Primary Toolbar Row (wraps cleanly on mobile) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {title ? (
              <h2 className="font-display text-[14px] font-bold mr-1 whitespace-nowrap text-[var(--wo-text)]">
                {title}
              </h2>
            ) : (
              <span />
            )}

            {/* Trailing Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <TableResetFilterButton count={activeChips.length} onClick={resetFilters} />

              <div className="relative" ref={colMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowColumnsMenu((v) => !v)}
                  aria-expanded={showColumnsMenu}
                  className="wo-btn-3d-white min-h-[36px] px-3"
                >
                  <Columns3 className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Kolom</span>
                </button>

                {showColumnsMenu && (
                  <div className="wo-col-menu absolute left-0 md:left-auto md:right-0 mt-2 w-52 py-2 z-30">
                    <p className="px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider border-b border-[var(--wo-border)] text-[var(--wo-text-muted)] mb-1">
                      Tampilkan Kolom
                    </p>
                    <div className="max-h-72 overflow-y-auto">
                      {orderedColumns
                        .filter((col) => col.key !== 'customerId')
                        .map((col) => {
                          const checked = visibleKeys.includes(col.key);
                          return (
                            <label
                              key={col.key}
                              className="flex items-center gap-2.5 px-3 py-1.5 text-[12px] text-[var(--wo-text-secondary)] cursor-pointer hover:bg-[#f9f5ff]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleColumn(col.key)}
                                className="accent-[#7135b5] w-3.5 h-3.5 cursor-pointer"
                              />
                              <span>{col.label}</span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleExport}
                className="wo-btn-3d-white min-h-[36px] px-3.5"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void loadData()}
                aria-label="Muat ulang data"
                className="wo-btn-3d-white min-h-[36px] w-[36px] p-0"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>

          {/* Active Filter Chips Row (hidden when N = 0; sort not counted) */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <span key={chip.id} className="wo-chip max-w-full">
                  <span className="truncate">
                    <span className="text-[var(--wo-text-secondary)]">{chip.label}: </span>
                    <span className="font-semibold text-[var(--wo-primary)]">
                      {chip.value}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`Hapus filter ${chip.label}`}
                    className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-[var(--wo-primary)] hover:bg-[#eedbff] shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Bulk Reschedule Bar */}
          {bulkBar}
        </div>

        {/* Grouped Table (always renders thead across loading, error, empty, and ready states) */}
        <div className="wo-table-scroll">
          <table className="wo-table">
            <thead className="wo-thead">
              <tr>
                {enableReschedule && (
                  <th className="w-11 text-left align-middle">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua tiket di halaman ini"
                      checked={allPageSelected}
                      onChange={toggleSelectAllPage}
                      className="w-4 h-4 accent-[#7135b5] cursor-pointer block"
                    />
                  </th>
                )}

                {showWoScheduleCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showTicket && (
                        <>
                          <div className="-ml-1.5 inline-flex flex-nowrap items-center">
                            <HeaderSortButton
                              label="WO"
                              active={filter.sortBy === 'ticketCode'}
                              direction={filter.sortDir}
                              onClick={() => handleSort('ticketCode')}
                            />
                          </div>
                          <HeaderSearchPopover
                            value={filter.search}
                            onChange={applySearchValue}
                            label="Cari WO, pelanggan, telepon, alamat"
                            placeholder="WO, nama, telp, alamat..."
                            ariaLabel="Cari WO, pelanggan, telepon, alamat pada kolom WO"
                          />
                        </>
                      )}
                      {showTicket && showScheduled && headerDivider}
                      {showScheduled && (
                        <>
                          <div className={!showTicket ? '-ml-1.5 inline-flex flex-nowrap items-center' : 'inline-flex flex-nowrap items-center'}>
                            <HeaderSortButton
                              label="Jadwal"
                              active={filter.sortBy === 'scheduledAt'}
                              direction={filter.sortDir}
                              onClick={() => handleSort('scheduledAt')}
                            />
                          </div>
                          <HeaderDateSortFilterPopover
                            label="Rentang Tanggal Jadwal"
                            dateFrom={filter.dateFrom}
                            dateTo={filter.dateTo}
                            supportsExactDate={false}
                            onDateFromChange={(val) =>
                              setFilter((prev) => ({ ...prev, dateFrom: val, page: 1 }))
                            }
                            onDateToChange={(val) =>
                              setFilter((prev) => ({ ...prev, dateTo: val, page: 1 }))
                            }
                            onClear={() =>
                              setFilter((prev) => ({
                                ...prev,
                                dateFrom: '',
                                dateTo: '',
                                page: 1,
                              }))
                            }
                            ariaLabel="Filter rentang tanggal jadwal"
                          />
                        </>
                      )}
                    </div>
                  </th>
                )}

                {showCustomerAddressCol && (
                  <th className="text-left align-middle max-w-[240px]">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showCustomer && (
                        <>
                          <span>Pelanggan</span>
                          <HeaderSearchPopover
                            value={filter.search}
                            onChange={applySearchValue}
                            label="Cari WO, pelanggan, telepon, alamat"
                            placeholder="WO, nama, telp, alamat..."
                            ariaLabel="Cari WO, pelanggan, telepon, alamat pada kolom Pelanggan"
                          />
                        </>
                      )}
                      {showCustomer && showAddress && headerDivider}
                      {showAddress && <span>Alamat</span>}
                    </div>
                  </th>
                )}

                {showPhoneSlotCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showPhone && <span>Telepon</span>}
                      {showPhone && showSlot && headerDivider}
                      {showSlot && (
                        <>
                          <span>Slot</span>
                          <HeaderCategoryDropdown
                            label="Slot"
                            value={filter.slot}
                            options={filterOptions.slots}
                            onChange={(val) =>
                              setFilter((prev) => ({ ...prev, slot: val, page: 1 }))
                            }
                            ariaLabel="Filter Slot"
                          />
                        </>
                      )}
                    </div>
                  </th>
                )}

                {showAreaContractorCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showArea && (
                        <>
                          <span>Area</span>
                          <HeaderCategoryDropdown
                            label="Area"
                            value={filter.area}
                            options={filterOptions.areas}
                            onChange={(val) =>
                              setFilter((prev) => ({ ...prev, area: val, page: 1 }))
                            }
                            ariaLabel="Filter Area"
                          />
                        </>
                      )}
                      {showArea && showContractor && headerDivider}
                      {showContractor && (
                        <>
                          <span>Kontraktor</span>
                          <HeaderCategoryDropdown
                            label="Kontraktor"
                            value={filter.contractor}
                            options={filterOptions.contractors}
                            onChange={(val) =>
                              setFilter((prev) => ({ ...prev, contractor: val, page: 1 }))
                            }
                            ariaLabel="Filter Kontraktor"
                          />
                        </>
                      )}
                    </div>
                  </th>
                )}

                {showInstallerSourceCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showInstaller && (
                        <>
                          <span>Installer</span>
                          <HeaderCategoryDropdown
                            label="Installer"
                            value={filter.installer}
                            options={installerOptions}
                            onChange={(val) =>
                              setFilter((prev) => ({ ...prev, installer: val, page: 1 }))
                            }
                            ariaLabel="Filter Installer"
                          />
                        </>
                      )}
                      {showInstaller && showSource && headerDivider}
                      {showSource && <span>Sumber</span>}
                    </div>
                  </th>
                )}

                {showStatusOverdueCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showStatus && (
                        <>
                          <div className="-ml-1.5 inline-flex flex-nowrap items-center">
                            <HeaderSortButton
                              label="Status"
                              active={filter.sortBy === 'status'}
                              direction={filter.sortDir}
                              onClick={() => handleSort('status')}
                            />
                          </div>
                          <HeaderCategoryDropdown
                            label="Status"
                            value={filter.status}
                            defaultValue="SEMUA"
                            options={statusOptions}
                            onChange={(val) =>
                              setFilter((prev) => ({ ...prev, status: val, page: 1 }))
                            }
                            ariaLabel="Filter Status"
                          />
                        </>
                      )}
                      {showStatus && showOverdue && headerDivider}
                      {showOverdue && <span>Overdue</span>}
                    </div>
                  </th>
                )}

                {showCategoryUpdatedCol && (
                  <th className="text-left align-middle">
                    <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                      {showCategory && <span>Kategori</span>}
                      {showCategory && showUpdated && headerDivider}
                      {showUpdated && (
                        <div className={!showCategory ? '-ml-1.5 inline-flex flex-nowrap items-center' : 'inline-flex flex-nowrap items-center'}>
                          <HeaderSortButton
                            label="Diperbarui"
                            active={filter.sortBy === 'updatedAt'}
                            direction={filter.sortDir}
                            onClick={() => handleSort('updatedAt')}
                          />
                        </div>
                      )}
                    </div>
                  </th>
                )}

                <th className="wo-sticky-action text-right align-middle">Aksi</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={tableColSpan} className="p-4">
                    <div className="space-y-2.5">
                      {[1, 2, 3, 4, 5].map((idx) => (
                        <div key={idx} className="h-[56px] rounded-[6px] skeleton-shimmer" />
                      ))}
                    </div>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={tableColSpan} className="px-4 py-14 text-center">
                    <div className="space-y-2.5">
                      <p className="text-[14px] font-bold text-[var(--wo-text)]">
                        {resultState === 'error'
                          ? 'Terjadi kendala saat memuat data'
                          : isOverdueMode
                            ? 'Tidak ada tiket overdue'
                            : 'Belum ada data Work Order'}
                      </p>
                      <p className="text-[12px] max-w-xl mx-auto text-[var(--wo-text-muted)]">
                        {emptyMessage}
                      </p>
                      {activeChips.length > 0 && (
                        <div className="pt-1">
                          <TableResetFilterButton
                            count={activeChips.length}
                            onClick={resetFilters}
                          />
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const checked = selectedIds.has(row.id);
                  const finalStatus = isOverdueStatusFinal(row.status);
                  const overdueDays = getOverdueDaysWIB(row.scheduledAt, row.status);
                  return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedOrder(row)}
                        className={`wo-row cursor-pointer ${checked ? 'wo-row-selected' : ''}`}
                      >
                        {enableReschedule && (
                          <td className="w-11" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${row.ticketCode}`}
                              disabled={finalStatus}
                              checked={checked}
                              onChange={() => toggleSelectRow(row.id)}
                              className="w-4 h-4 accent-[#7135b5] disabled:opacity-40 cursor-pointer"
                            />
                          </td>
                        )}

                        {showWoScheduleCol && (
                          <td>
                            <div className="space-y-1">
                              {showTicket && (
                                <div className="font-code text-[12px] font-extrabold tabular-nums whitespace-nowrap text-[var(--wo-text)]">
                                  {row.ticketCode || '—'}
                                </div>
                              )}
                              {showScheduled && (
                                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tabular-nums whitespace-nowrap text-[var(--wo-text-secondary)]">
                                  <Calendar
                                    className="w-3 h-3 shrink-0 text-[var(--wo-primary)]"
                                    strokeWidth={2}
                                  />
                                  <span>{formatDateWIB(row.scheduledAt)}</span>
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showCustomerAddressCol && (
                          <td className="max-w-[240px]">
                            <div className="space-y-1 min-w-0">
                              {showCustomer && (
                                <div
                                  className="text-[12px] font-bold truncate text-[var(--wo-text)]"
                                  title={row.customerName}
                                >
                                  {row.customerName || '—'}
                                </div>
                              )}
                              {showAddress && (
                                <div
                                  className="text-[11px] line-clamp-2 leading-[1.35] text-[var(--wo-text-muted)]"
                                  title={row.address}
                                >
                                  {row.address || '—'}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showPhoneSlotCol && (
                          <td>
                            <div className="space-y-1">
                              {showPhone && (
                                <div className="font-code text-[11.5px] font-semibold tabular-nums whitespace-nowrap text-[var(--wo-text)]">
                                  {row.phone1 || '—'}
                                </div>
                              )}
                              {showSlot && (
                                <div className="text-[11px] tabular-nums whitespace-nowrap text-[var(--wo-text-secondary)]">
                                  {row.slotTime || '—'}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showAreaContractorCol && (
                          <td>
                            <div className="space-y-1 min-w-0">
                              {showArea && (
                                <div className="flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap text-[var(--wo-text)]">
                                  <MapPin
                                    className="w-3 h-3 shrink-0 text-[var(--wo-primary)]"
                                    strokeWidth={2}
                                  />
                                  <span>{row.area || '—'}</span>
                                </div>
                              )}
                              {showContractor && (
                                <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap text-[var(--wo-text-secondary)]">
                                  <Building2
                                    className="w-3 h-3 shrink-0 text-[var(--wo-text-muted)]"
                                    strokeWidth={2}
                                  />
                                  <span>{row.contractor || '—'}</span>
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showInstallerSourceCol && (
                          <td>
                            <div className="space-y-1">
                              {showInstaller && (
                                <div className="text-[12px] font-semibold whitespace-nowrap text-[var(--wo-text)]">
                                  {row.installer || '—'}
                                </div>
                              )}
                              {showSource && (
                                <div className="text-[11px] whitespace-nowrap text-[var(--wo-text-muted)]">
                                  {row.source || '—'}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showStatusOverdueCol && (
                          <td>
                            <div className="flex flex-col items-start gap-1">
                              {showStatus && <StatusText status={row.status} />}
                              {showOverdue &&
                                (overdueDays > 0 ? (
                                  <span className="text-[10.5px] font-semibold text-status-cancel tabular-nums whitespace-nowrap">
                                    Overdue {formatOverdueDuration(overdueDays)}
                                  </span>
                                ) : (
                                  <span className="text-[11px] tabular-nums text-[var(--wo-text-muted)]">
                                    —
                                  </span>
                                ))}
                            </div>
                          </td>
                        )}

                        {showCategoryUpdatedCol && (
                          <td>
                            <div className="space-y-1">
                              {showCategory && (
                                <div className="text-[11.5px] font-semibold whitespace-nowrap text-[var(--wo-text)]">
                                  {row.serviceType || '—'}
                                </div>
                              )}
                              {showUpdated && (
                                <div className="font-code text-[10.5px] tabular-nums whitespace-nowrap text-[var(--wo-text-muted)]">
                                  {formatDateTimeWIB(row.updatedAt)}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        <td
                          className="wo-sticky-action text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(row)}
                              className="wo-btn-3d"
                            >
                              <Eye className="w-3.5 h-3.5" strokeWidth={2.1} />
                              <span>Detail WO</span>
                            </button>
                            {enableReschedule && !finalStatus && (
                              <button
                                type="button"
                                onClick={() => setRescheduleTargets([row])}
                                className="wo-btn-3d"
                              >
                                Reschedule
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="wo-pagination">{paginationContent}</div>
      </div>

      <WorkOrderSidePanel
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onReschedule={
          enableReschedule
            ? (ord) => {
                setRescheduleTargets([ord]);
              }
            : undefined
        }
      />

      <RescheduleModal
        orders={rescheduleTargets}
        open={rescheduleTargets.length > 0}
        onClose={() => setRescheduleTargets([])}
        onCompleted={() => {
          setSelectedIds(new Set());
          setSelectedOrder(null);
          void loadData();
        }}
      />
    </section>
  );
}
