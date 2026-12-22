import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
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
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';

type ColumnKey = ExportColumnDef['key'];

interface ColumnConfig extends ExportColumnDef {
  defaultVisible: boolean;
  overdueDefault?: boolean;
  sortable?: WorkOrderFilter['sortBy'];
  minWidth?: string;
}

const ALL_COLUMNS: ColumnConfig[] = [
  { key: 'ticketCode', label: 'WO Number', defaultVisible: true, overdueDefault: true, sortable: 'ticketCode', minWidth: 'min-w-[130px]' },
  { key: 'customerName', label: 'Pelanggan', defaultVisible: true, overdueDefault: true, minWidth: 'min-w-[150px]' },
  { key: 'phone1', label: 'Telepon', defaultVisible: false, overdueDefault: false, minWidth: 'min-w-[125px]' },
  { key: 'address', label: 'Alamat', defaultVisible: true, overdueDefault: false, minWidth: 'min-w-[190px]' },
  { key: 'area', label: 'Area', defaultVisible: true, overdueDefault: true, minWidth: 'min-w-[100px]' },
  { key: 'slotTime', label: 'Slot', defaultVisible: true, overdueDefault: true, minWidth: 'min-w-[100px]' },
  { key: 'source', label: 'Sumber', defaultVisible: false, overdueDefault: false, minWidth: 'min-w-[90px]' },
  { key: 'serviceType', label: 'Kategori', defaultVisible: false, overdueDefault: false, minWidth: 'min-w-[110px]' },
  { key: 'contractor', label: 'Kontraktor', defaultVisible: true, overdueDefault: true, minWidth: 'min-w-[125px]' },
  { key: 'installer', label: 'Installer', defaultVisible: true, overdueDefault: true, minWidth: 'min-w-[120px]' },
  { key: 'status', label: 'Status', defaultVisible: true, overdueDefault: true, sortable: 'status', minWidth: 'min-w-[100px]' },
  { key: 'scheduledAt', label: 'Jadwal (WIB)', defaultVisible: true, overdueDefault: true, sortable: 'scheduledAt', minWidth: 'min-w-[120px]' },
  { key: 'overdueDays', label: 'Lama Overdue', defaultVisible: false, overdueDefault: true, minWidth: 'min-w-[110px]' },
  { key: 'updatedAt', label: 'Diperbarui (WIB)', defaultVisible: false, overdueDefault: false, sortable: 'updatedAt', minWidth: 'min-w-[155px]' },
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
  forceCardLayout = false,
  mode = 'all',
  enableReschedule = false,
  defaultFiltersOpen = false,
  refreshSignal = 0,
  onDataLoaded,
}: WorkOrderTableProps) {
  const isOverdueMode = mode === 'overdue';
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
      sortBy: 'scheduledAt',
      sortDir: isOverdueMode ? 'asc' : 'desc',
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
    };
  });

  const [searchDraft, setSearchDraft] = useState('');
  const [showFilters, setShowFilters] = useState(defaultFiltersOpen);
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
    () => orderedColumns.filter((c) => visibleKeys.includes(c.key)),
    [orderedColumns, visibleKeys],
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filter.dateFrom) count += 1;
    if (filter.dateTo) count += 1;
    if (filter.contractor) count += 1;
    if (filter.area) count += 1;
    if (filter.slot) count += 1;
    if (filter.installer) count += 1;
    return count;
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize));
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
    setFilter((prev) => ({
      ...prev,
      sortBy: sortKey,
      sortDir: prev.sortBy === sortKey && prev.sortDir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const applySearch = () => {
    setFilter((prev) => ({ ...prev, search: searchDraft, page: 1 }));
  };

  const resetFilters = () => {
    setSearchDraft('');
    setFilter({
      search: '',
      status: 'SEMUA',
      dateFrom: '',
      dateTo: '',
      contractor: '',
      area: '',
      slot: '',
      installer: '',
      sortBy: 'scheduledAt',
      sortDir: isOverdueMode ? 'asc' : 'desc',
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
    });
  };

  const handleExport = () => {
    exportWorkOrdersToExcel(rows, visibleColumns, exportPrefix);
  };

  const renderCellValue = (row: WorkOrderRow, key: ColumnKey) => {
    if (key === 'status') return <StatusText status={row.status} />;
    if (key === 'overdueDays') {
      const days = getOverdueDaysWIB(row.scheduledAt, row.status);
      if (days <= 0) return <span className="text-ink-muted">—</span>;
      return (
        <span className="font-semibold text-status-cancel tabular-nums whitespace-nowrap">
          {formatOverdueDuration(days)}
        </span>
      );
    }
    if (key === 'scheduledAt') {
      return <span className="tabular-nums whitespace-nowrap">{formatDateWIB(row.scheduledAt)}</span>;
    }
    if (key === 'updatedAt') {
      return <span className="tabular-nums whitespace-nowrap">{formatDateTimeWIB(row.updatedAt)}</span>;
    }
    if (key === 'ticketCode') {
      return (
        <span className="font-medium text-ink tabular-nums whitespace-nowrap">
          {row.ticketCode || '—'}
        </span>
      );
    }
    if (key === 'slotTime' || key === 'phone1') {
      return (
        <span className="text-ink-secondary tabular-nums whitespace-nowrap">
          {row[key] || '—'}
        </span>
      );
    }
    const text = row[key];
    return <span className="text-ink-secondary">{text || '—'}</span>;
  };

  const emptyMessage = useMemo(() => {
    if (resultState === 'unconfigured' || resultState === 'schema_pending' || resultState === 'error') {
      return stateMessage;
    }
    return isOverdueMode
      ? 'Tidak ada tiket overdue saat ini.'
      : 'Tidak ada Work Order yang cocok dengan filter saat ini.';
  }, [resultState, stateMessage, isOverdueMode]);

  return (
    <section className="bg-white border border-border rounded-[6px]">
      {/* Toolbar */}
      <div className="px-3 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {title && (
            <h2 className="text-[14px] font-semibold text-ink mr-2 whitespace-nowrap">
              {title}
            </h2>
          )}

          <div className="flex items-center w-full sm:w-[260px]">
            <input
              type="text"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applySearch();
              }}
              placeholder="Cari WO, pelanggan, telepon, alamat"
              className="flex-1 h-8 px-2.5 text-[13px] bg-white border border-border border-r-0 rounded-l-[6px] text-ink placeholder:text-ink-muted"
            />
            <button
              type="button"
              onClick={applySearch}
              aria-label="Cari Work Order"
              className="h-8 px-2.5 border border-border bg-secondary hover:bg-hover rounded-r-[6px] text-ink-secondary cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <select
            aria-label="Filter status"
            value={filter.status}
            onChange={(e) =>
              setFilter((prev) => ({ ...prev, status: e.target.value, page: 1 }))
            }
            className="h-8 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
          >
            <option value="SEMUA">Semua Status</option>
            {statusOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`h-8 px-2.5 border rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              showFilters || activeFilterCount > 0
                ? 'border-primary bg-secondary text-primary'
                : 'border-border bg-white hover:bg-hover text-ink-secondary'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{activeFilterCount > 0 ? `Filter (${activeFilterCount})` : 'Filter'}</span>
          </button>

          {!forceCardLayout && (
            <div className="relative hidden md:block" ref={colMenuRef}>
              <button
                type="button"
                onClick={() => setShowColumnsMenu((v) => !v)}
                className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Columns3 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Kolom</span>
              </button>

              {showColumnsMenu && (
                <div className="absolute right-0 mt-1 w-48 bg-white border border-border rounded-[6px] py-1.5 z-30">
                  {orderedColumns.map((col) => {
                    const checked = visibleKeys.includes(col.key);
                    return (
                      <label
                        key={col.key}
                        className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-ink-secondary hover:bg-hover cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColumn(col.key)}
                          className="accent-primary"
                        />
                        <span>{col.label}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleExport}
            className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            onClick={() => void loadData()}
            aria-label="Muat ulang data"
            className="h-8 w-8 border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary inline-flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Expandable multi-filter bar */}
      {showFilters && (
        <div className="px-3 py-3 bg-secondary border-b border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end">
          <div>
            <label htmlFor={`filter-from-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Dari Tanggal (WIB)
            </label>
            <input
              id={`filter-from-${mode}`}
              type="date"
              value={filter.dateFrom}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, dateFrom: e.target.value, page: 1 }))
              }
              className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
          </div>

          <div>
            <label htmlFor={`filter-to-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Sampai Tanggal (WIB)
            </label>
            <input
              id={`filter-to-${mode}`}
              type="date"
              value={filter.dateTo}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, dateTo: e.target.value, page: 1 }))
              }
              className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
          </div>

          <div>
            <label htmlFor={`filter-contractor-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Kontraktor
            </label>
            {filterOptions.contractors.length > 0 ? (
              <select
                id={`filter-contractor-${mode}`}
                value={filter.contractor}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, contractor: e.target.value, page: 1 }))
                }
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              >
                <option value="">Semua Kontraktor</option>
                {filterOptions.contractors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`filter-contractor-${mode}`}
                type="text"
                value={filter.contractor}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, contractor: e.target.value, page: 1 }))
                }
                placeholder="Nama kontraktor"
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              />
            )}
          </div>

          <div>
            <label htmlFor={`filter-area-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Area
            </label>
            {filterOptions.areas.length > 0 ? (
              <select
                id={`filter-area-${mode}`}
                value={filter.area}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, area: e.target.value, page: 1 }))
                }
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              >
                <option value="">Semua Area</option>
                {filterOptions.areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`filter-area-${mode}`}
                type="text"
                value={filter.area}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, area: e.target.value, page: 1 }))
                }
                placeholder="Nama area"
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              />
            )}
          </div>

          <div>
            <label htmlFor={`filter-slot-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Slot Waktu
            </label>
            {filterOptions.slots.length > 0 ? (
              <select
                id={`filter-slot-${mode}`}
                value={filter.slot}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, slot: e.target.value, page: 1 }))
                }
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
              >
                <option value="">Semua Slot</option>
                {filterOptions.slots.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`filter-slot-${mode}`}
                type="text"
                value={filter.slot}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, slot: e.target.value, page: 1 }))
                }
                placeholder="Contoh: 09:00-12:00"
                className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
              />
            )}
          </div>

          <div>
            <label htmlFor={`filter-installer-${mode}`} className="block text-[12px] text-ink-secondary mb-1">
              Installer
            </label>
            <select
              id={`filter-installer-${mode}`}
              value={filter.installer}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, installer: e.target.value, page: 1 }))
              }
              className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
            >
              <option value="">Semua Installer</option>
              <option value="__EMPTY__">Belum Ditugaskan</option>
              {filterOptions.installers.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={resetFilters}
              className="w-full h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary whitespace-nowrap cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        </div>
      )}

      {/* Bulk action bar for reschedule */}
      {enableReschedule && selectedOrders.length > 0 && (
        <div className="px-3 py-2 bg-secondary border-b border-lilac-soft flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-medium text-primary tabular-nums">
            {selectedOrders.length} tiket dipilih
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="h-7 px-2.5 border border-lilac-soft bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
            >
              Batal Pilih
            </button>
            <button
              type="button"
              onClick={() => setRescheduleTargets(selectedOrders)}
              className="h-7 px-3 bg-primary hover:bg-primary-hover rounded-[6px] text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Reschedule Terpilih ({selectedOrders.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="px-4 py-10 text-center text-[13px] text-ink-muted">
          Memuat data...
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-10 text-center space-y-1.5">
          <p className="text-[13px] font-medium text-ink">
            {resultState === 'error'
              ? 'Terjadi kendala saat memuat data'
              : isOverdueMode
                ? 'Tidak ada tiket overdue'
                : 'Belum ada data Work Order'}
          </p>
          <p className="text-[13px] text-ink-muted max-w-xl mx-auto">{emptyMessage}</p>
        </div>
      ) : (
        <>
          {/* Desktop dense table */}
          {!forceCardLayout && (
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-secondary border-b border-border">
                    {enableReschedule && (
                      <th className="px-3 py-2 w-10 text-left">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua tiket di halaman ini"
                          checked={allPageSelected}
                          onChange={toggleSelectAllPage}
                          className="accent-primary cursor-pointer"
                        />
                      </th>
                    )}
                    {visibleColumns.map((col) => (
                      <th
                        key={col.key}
                        className={`px-3 py-2 text-left text-[12px] font-semibold text-ink-secondary whitespace-nowrap ${
                          col.minWidth ?? ''
                        }`}
                      >
                        {col.sortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col.sortable!)}
                            className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                          >
                            <span>{col.label}</span>
                            {filter.sortBy === col.sortable &&
                              (filter.sortDir === 'asc' ? (
                                <ArrowUp className="w-3 h-3" strokeWidth={2} />
                              ) : (
                                <ArrowDown className="w-3 h-3" strokeWidth={2} />
                              ))}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                    {enableReschedule && (
                      <th className="px-3 py-2 text-right text-[12px] font-semibold text-ink-secondary whitespace-nowrap">
                        Aksi
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => {
                    const checked = selectedIds.has(row.id);
                    const finalStatus = isOverdueStatusFinal(row.status);
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedOrder(row)}
                        className={`cursor-pointer ${checked ? 'bg-secondary/60 hover:bg-secondary' : 'hover:bg-hover'}`}
                      >
                        {enableReschedule && (
                          <td
                            className="px-3 py-2 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${row.ticketCode}`}
                              disabled={finalStatus}
                              checked={checked}
                              onChange={() => toggleSelectRow(row.id)}
                              className="accent-primary disabled:opacity-40 cursor-pointer"
                            />
                          </td>
                        )}
                        {visibleColumns.map((col) => (
                          <td key={col.key} className="px-3 py-2 align-top">
                            {renderCellValue(row, col.key)}
                          </td>
                        ))}
                        {enableReschedule && (
                          <td
                            className="px-3 py-2 align-top text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!finalStatus && (
                              <button
                                type="button"
                                onClick={() => setRescheduleTargets([row])}
                                className="h-7 px-2.5 border border-border bg-white hover:bg-hover hover:border-primary hover:text-primary rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                              >
                                Reschedule
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Mobile 1-column card rows */}
          <div className={`${forceCardLayout ? 'block' : 'md:hidden'} divide-y divide-border`}>
            {rows.map((row) => {
              const overdueDays = getOverdueDaysWIB(row.scheduledAt, row.status);
              const checked = selectedIds.has(row.id);
              const finalStatus = isOverdueStatusFinal(row.status);
              return (
                <div
                  key={row.id}
                  onClick={() => setSelectedOrder(row)}
                  className={`px-3.5 py-3 hover:bg-hover cursor-pointer ${
                    checked ? 'bg-secondary/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {enableReschedule && (
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${row.ticketCode}`}
                          disabled={finalStatus}
                          checked={checked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectRow(row.id)}
                          className="accent-primary shrink-0"
                        />
                      )}
                      <span className="text-[13px] font-semibold text-ink tabular-nums truncate">
                        {row.ticketCode}
                      </span>
                    </div>
                    <StatusText status={row.status} />
                  </div>
                  <p className="text-[13px] text-ink truncate">{row.customerName || '—'}</p>
                  <p className="text-[12px] text-ink-secondary line-clamp-2 mt-0.5">
                    {row.address || '—'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-muted tabular-nums">
                    <span>{row.area || '—'}</span>
                    {row.slotTime && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{row.slotTime}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{row.installer || row.contractor || 'Belum ditugaskan'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateWIB(row.scheduledAt)}</span>
                    {overdueDays > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-status-cancel">
                          Overdue {formatOverdueDuration(overdueDays)}
                        </span>
                      </>
                    )}
                  </div>
                  {enableReschedule && !finalStatus && (
                    <div className="mt-2 flex justify-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setRescheduleTargets([row])}
                        className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary"
                      >
                        Reschedule
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination bar */}
      <div className="px-3 py-2 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary">
        <div className="flex items-center gap-2 tabular-nums">
          <span>Total: {total} baris</span>
          <span className="text-border" aria-hidden="true">
            |
          </span>
          <label htmlFor={`page-size-${mode}`} className="inline-flex items-center gap-1.5">
            <span>Per halaman</span>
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
              className="h-7 px-1.5 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2 tabular-nums">
          <span>
            Halaman {filter.page} / {totalPages}
          </span>
          <button
            type="button"
            aria-label="Halaman sebelumnya"
            disabled={filter.page <= 1}
            onClick={() => setFilter((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
            className="h-7 w-7 border border-border bg-white hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-[6px] inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label="Halaman berikutnya"
            disabled={filter.page >= totalPages}
            onClick={() =>
              setFilter((prev) => ({ ...prev, page: Math.min(totalPages, prev.page + 1) }))
            }
            className="h-7 w-7 border border-border bg-white hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-[6px] inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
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
