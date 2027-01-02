import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { useSingleExpanded } from '../hooks/useSingleExpanded';
import {
  ArrowUpRight,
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
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { WorkOrderFilter, WorkOrderFilterOptions, WorkOrderRow } from '../types/app';
import { usePresenceTransition } from '../hooks/usePresenceTransition';
import {
  fetchAllWorkOrdersForExport,
  fetchWorkOrderFilterOptions,
  fetchWorkOrders,
  resolveServerWorkOrderFilter,
} from '../lib/workOrders';
import {
  DISPATCH_OUTCOME_BADGE_VARIANT,
  REPORT_RESULT_BADGE_VARIANT,
  formatDispatchOutcomeChipValue,
  formatReportResultChipValue,
  hasActiveDispatchOutcomeFilter,
  hasActiveReportResultFilter,
  parseDispatchOutcomeFilterParams,
  parseReportFilterParams,
  type ReportResultNeonVariant,
} from '../lib/reportResultKpi';
import { WO_STATUS_VALUES, getWoStatusLabel, normalizeWoStatusFilter } from '../lib/woStatus';
import {
  formatDateTimeWIB,
  formatDateWIB,
  formatOverdueDuration,
  formatTodayLabelWIB,
  getMsUntilNextMidnightWIB,
  getOverdueDaysWIB,
  getTodayIsoWIB,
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
import { useHorizontalOverflow } from '../lib/useHorizontalOverflow';
import { Button } from './ui';
import {
  WorkOrderMobileCard,
  WorkOrderMobileCardSkeleton,
} from './table/WorkOrderMobileCard';

interface ActiveFilterChip {
  id: string;
  label: string;
  value: string;
  neonVariant?: ReportResultNeonVariant;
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

const DEFAULT_STATUS_OPTIONS: readonly string[] = WO_STATUS_VALUES;

interface WorkOrderTableProps {
  title?: string;
  defaultPageSize?: number;
  exportPrefix?: string;
  forceCardLayout?: boolean;
  mode?: 'all' | 'overdue';
  defaultTodayActive?: boolean;
  enableReschedule?: boolean;
  defaultFiltersOpen?: boolean;
  refreshSignal?: number;
  enableEnterMotion?: boolean;
  onDataLoaded?: (rows: WorkOrderRow[], total: number) => void;
  onNavigate?: (path: string) => void;
}

export function WorkOrderTable({
  title,
  defaultPageSize = 25,
  exportPrefix = 'MoraJaws_TiketWO',
  mode = 'all',
  defaultTodayActive = false,
  enableReschedule = false,
  refreshSignal = 0,
  enableEnterMotion = false,
  onDataLoaded,
  onNavigate,
}: WorkOrderTableProps) {
  const isOverdueMode = mode === 'overdue';
  const isTodayActiveMode = defaultTodayActive && !isOverdueMode;
  const defaultSortBy: WorkOrderFilter['sortBy'] = 'scheduledAt';
  const defaultSortDir: WorkOrderFilter['sortDir'] = isOverdueMode ? 'asc' : 'desc';
  const { user } = useAuth();
  const { settings } = useSettings();

  const isReadOnlyLeader = user?.role === 'leader';
  const effectiveEnableReschedule = enableReschedule && !isReadOnlyLeader;

  const [todayIso, setTodayIso] = useState<string>(() => getTodayIsoWIB());
  const todayIsoRef = useRef<string>(todayIso);
  useEffect(() => {
    todayIsoRef.current = todayIso;
  }, [todayIso]);

  const [filter, setFilter] = useState<WorkOrderFilter>(() => {
    const params = new URLSearchParams(window.location.search);
    const initialToday = getTodayIsoWIB();
    const parsedDispatch = isOverdueMode ? null : parseDispatchOutcomeFilterParams(params);
    const parsedReport =
      isOverdueMode || parsedDispatch ? null : parseReportFilterParams(params);
    const dateParam = params.get('date') || '';
    const resolvedDate =
      parsedDispatch || parsedReport
        ? ''
        : dateParam || (isTodayActiveMode ? initialToday : '');
    const statusParam = params.get('status') || 'SEMUA';
    const contractorParam = params.get('contractor') || '';
    const scopeParam = params.get('scope');
    const dashboardScope =
      scopeParam === 'all' || scopeParam === 'every' || scopeParam === 'proses' ? scopeParam : '';
    return {
      search: '',
      status: statusParam,
      dateFrom: resolvedDate,
      dateTo: resolvedDate,
      contractor: contractorParam,
      dashboardScope,
      area: '',
      slot: '',
      installer: '',
      sortBy: defaultSortBy,
      sortDir: defaultSortDir,
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
      reportResult: parsedReport?.result ?? '',
      reportDateFrom: parsedReport?.from ?? '',
      reportDateTo: parsedReport?.to ?? '',
      dispatchOutcome: parsedDispatch?.outcome ?? '',
      decisionDateFrom: parsedDispatch?.from ?? '',
      decisionDateTo: parsedDispatch?.to ?? '',
    };
  });

  const [searchDraft, setSearchDraft] = useState<string>('');
  const searchTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef<number>(0);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const columnsMenu = usePresenceTransition(showColumnsMenu, 160);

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
  const { expandedId: expandedCardId, toggle: toggleExpandCard } = useSingleExpanded();
  const [rescheduleTargets, setRescheduleTargets] = useState<WorkOrderRow[]>([]);
  const { ref: tableScrollRef } = useHorizontalOverflow<HTMLDivElement>(
    `${rows.length}-${visibleKeys.length}-${effectiveEnableReschedule}`,
  );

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

  useEffect(() => {
    if (!isTodayActiveMode) return;

    const syncTodayIfChanged = () => {
      const currentWib = getTodayIsoWIB();
      const prevWib = todayIsoRef.current;
      if (currentWib === prevWib) return;

      todayIsoRef.current = currentWib;
      setTodayIso(currentWib);
      setFilter((prev) => {
        const wasViewingPrevToday = prev.dateFrom === prevWib && prev.dateTo === prevWib;
        if (!wasViewingPrevToday) return prev;
        return {
          ...prev,
          dateFrom: currentWib,
          dateTo: currentWib,
          page: 1,
        };
      });
    };

    const delay = getMsUntilNextMidnightWIB() + 250;
    const timerId = window.setTimeout(syncTodayIfChanged, delay);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncTodayIfChanged();
      }
    };

    window.addEventListener('focus', syncTodayIfChanged);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('focus', syncTodayIfChanged);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isTodayActiveMode, todayIso]);

  useEffect(() => {
    setSearchDraft(filter.search);
  }, [filter.search]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current !== null) {
        window.clearTimeout(searchTimerRef.current);
      }
    };
  }, []);

  const clearReportParamsFromUrl = useCallback(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const hasLegacy = params.has('hasil') || params.has('dari') || params.has('sampai');
    const hasDispatch =
      params.has('dispatch_outcome') ||
      params.has('decision_from') ||
      params.has('decision_to');
    if (!hasLegacy && !hasDispatch) return;
    params.delete('hasil');
    params.delete('dari');
    params.delete('sampai');
    params.delete('dispatch_outcome');
    params.delete('decision_from');
    params.delete('decision_to');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }, []);

  const isDispatchOutcomeFilterActive = hasActiveDispatchOutcomeFilter(filter);
  const isReportFilterActive = !isDispatchOutcomeFilterActive && hasActiveReportResultFilter(filter);
  const isOutcomeOrReportFilterActive = isDispatchOutcomeFilterActive || isReportFilterActive;

  const effectiveQueryFilter = useMemo(
    () => resolveServerWorkOrderFilter(filter, isTodayActiveMode),
    [filter, isTodayActiveMode],
  );
  const effectiveQueryKey = useMemo(
    () => JSON.stringify(effectiveQueryFilter),
    [effectiveQueryFilter],
  );

  const hasLoadedOnceRef = useRef(false);
  const lastQueryKeyRef = useRef<string | null>(null);
  const prevRefreshSignalRef = useRef(refreshSignal);
  const [isAnimatingRows, setIsAnimatingRows] = useState(false);
  const animTimerRef = useRef<number | null>(null);

  const triggerEnterMotion = useCallback(() => {
    if (!enableEnterMotion) return;
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    setIsAnimatingRows(true);
    animTimerRef.current = window.setTimeout(() => {
      setIsAnimatingRows(false);
      animTimerRef.current = null;
    }, 500);
  }, [enableEnterMotion]);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const loadData = useCallback(async (options?: { refresh?: boolean }) => {
    const isRefresh = Boolean(options?.refresh && hasLoadedOnceRef.current);
    const queryChanged = !hasLoadedOnceRef.current || lastQueryKeyRef.current !== effectiveQueryKey;
    const seq = ++requestSeqRef.current;

    if (!isRefresh) {
      setLoading(true);
    }
    const res = await fetchWorkOrders(effectiveQueryFilter);
    if (seq !== requestSeqRef.current) return;

    const shouldAnimate = !isRefresh && queryChanged;
    hasLoadedOnceRef.current = true;
    if (!isRefresh) {
      lastQueryKeyRef.current = effectiveQueryKey;
    }

    setRows(res.rows);
    setTotal(res.total);
    setResultState(res.state);
    setStateMessage(res.message);
    if (!isRefresh) {
      setLoading(false);
    }
    if (shouldAnimate) {
      triggerEnterMotion();
    }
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
  }, [effectiveQueryFilter, effectiveQueryKey, onDataLoaded, triggerEnterMotion]);

  useEffect(() => {
    const isRefreshOnly = prevRefreshSignalRef.current !== refreshSignal;
    prevRefreshSignalRef.current = refreshSignal;
    void loadData(isRefreshOnly ? { refresh: true } : undefined);
  }, [loadData, refreshSignal]);

  const statusOptions = useMemo<HeaderDropdownOption[]>(() => {
    const merged = new Set<string>();
    for (const raw of [...DEFAULT_STATUS_OPTIONS, ...filterOptions.statuses]) {
      const valid = normalizeWoStatusFilter(raw);
      if (valid) merged.add(valid);
    }
    const list = Array.from(merged);
    const filtered = isOverdueMode ? list.filter((s) => !isOverdueStatusFinal(s)) : list;
    return filtered.map((value) => ({ value, label: getWoStatusLabel(value) }));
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
    (effectiveEnableReschedule ? 1 : 0) +
    (showWoScheduleCol ? 1 : 0) +
    1 + // ID Pelanggan (selalu tampil)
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

  const isSearchingAll =
    isTodayActiveMode && !isOutcomeOrReportFilterActive && Boolean(filter.search.trim());
  const isViewingToday =
    isTodayActiveMode &&
    !isOutcomeOrReportFilterActive &&
    filter.dateFrom === todayIso &&
    filter.dateTo === todayIso;
  const isDefaultActiveStatus = !filter.status || filter.status === 'SEMUA';
  const todayLabelText = useMemo(() => formatTodayLabelWIB(todayIso), [todayIso]);

  const dispatchChipValue = useMemo(() => {
    if (
      !isDispatchOutcomeFilterActive ||
      !filter.dispatchOutcome ||
      !filter.decisionDateFrom ||
      !filter.decisionDateTo
    ) {
      return '';
    }
    return formatDispatchOutcomeChipValue(
      filter.dispatchOutcome,
      filter.decisionDateFrom,
      filter.decisionDateTo,
      todayIso,
    );
  }, [
    isDispatchOutcomeFilterActive,
    filter.dispatchOutcome,
    filter.decisionDateFrom,
    filter.decisionDateTo,
    todayIso,
  ]);

  const reportChipValue = useMemo(() => {
    if (!isReportFilterActive || !filter.reportResult || !filter.reportDateFrom || !filter.reportDateTo) {
      return '';
    }
    return formatReportResultChipValue(
      filter.reportResult,
      filter.reportDateFrom,
      filter.reportDateTo,
      todayIso,
    );
  }, [isReportFilterActive, filter.reportResult, filter.reportDateFrom, filter.reportDateTo, todayIso]);

  const clearReportFilterToDefault = useCallback(() => {
    clearReportParamsFromUrl();
    setFilter((prev) => ({
      ...prev,
      reportResult: '',
      reportDateFrom: '',
      reportDateTo: '',
      dispatchOutcome: '',
      decisionDateFrom: '',
      decisionDateTo: '',
      dateFrom: isTodayActiveMode ? todayIso : '',
      dateTo: isTodayActiveMode ? todayIso : '',
      page: 1,
    }));
  }, [clearReportParamsFromUrl, isTodayActiveMode, todayIso]);

  const dateContextLabel = useMemo(() => {
    if (!isTodayActiveMode) return '';
    if (isDispatchOutcomeFilterActive && dispatchChipValue) {
      return `Keputusan Dispatch: ${dispatchChipValue}`;
    }
    if (isReportFilterActive && reportChipValue) {
      return `Hasil report: ${reportChipValue}`;
    }
    if (isSearchingAll) {
      return 'Mencari di semua tanggal & status';
    }
    if (isViewingToday) {
      return todayLabelText;
    }
    if (filter.dateFrom && filter.dateTo) {
      return filter.dateFrom === filter.dateTo
        ? formatDateWIB(filter.dateFrom)
        : `${formatDateWIB(filter.dateFrom)} s.d. ${formatDateWIB(filter.dateTo)}`;
    }
    if (filter.dateFrom) {
      return `Mulai ${formatDateWIB(filter.dateFrom)}`;
    }
    if (filter.dateTo) {
      return `Sampai ${formatDateWIB(filter.dateTo)}`;
    }
    return 'Semua tanggal';
  }, [
    isTodayActiveMode,
    isDispatchOutcomeFilterActive,
    dispatchChipValue,
    isReportFilterActive,
    reportChipValue,
    isSearchingAll,
    isViewingToday,
    todayLabelText,
    filter.dateFrom,
    filter.dateTo,
  ]);

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (isDispatchOutcomeFilterActive && filter.dispatchOutcome && dispatchChipValue) {
      list.push({
        id: 'dispatch_outcome',
        label: 'Keputusan Dispatch',
        value: dispatchChipValue,
        neonVariant: DISPATCH_OUTCOME_BADGE_VARIANT[filter.dispatchOutcome],
        onRemove: clearReportFilterToDefault,
      });
    } else if (isReportFilterActive && filter.reportResult && reportChipValue) {
      list.push({
        id: 'report_result',
        label: 'Hasil report',
        value: reportChipValue,
        neonVariant: REPORT_RESULT_BADGE_VARIANT[filter.reportResult],
        onRemove: clearReportFilterToDefault,
      });
    }
    if (filter.search.trim()) {
      list.push({
        id: 'search',
        label: 'Cari',
        value: filter.search.trim(),
        onRemove: () => {
          if (searchTimerRef.current !== null) {
            window.clearTimeout(searchTimerRef.current);
            searchTimerRef.current = null;
          }
          setSearchDraft('');
          setFilter((prev) => ({ ...prev, search: '', page: 1 }));
        },
      });
    }
    if (filter.status && filter.status !== 'SEMUA') {
      list.push({
        id: 'status',
        label: 'Status',
        value: filter.status === '__UNASSIGNED__' ? 'Belum Assign' : getWoStatusLabel(filter.status),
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
    if (filter.dashboardScope && filter.status === 'SEMUA' && !filter.search.trim()) {
      list.push({
        id: 'scope',
        label: 'Dashboard',
        value:
          filter.dashboardScope === 'proses'
            ? 'Proses'
            : filter.dashboardScope === 'all'
              ? 'Semua kecuali batal'
              : 'Semua status',
        onRemove: () => setFilter((prev) => ({ ...prev, dashboardScope: '', page: 1 })),
      });
    }
    if (isTodayActiveMode) {
      if (!isOutcomeOrReportFilterActive && !isSearchingAll && !isViewingToday) {
        const rangeText =
          filter.dateFrom && filter.dateTo
            ? filter.dateFrom === filter.dateTo
              ? filter.dateFrom
              : `${filter.dateFrom} s.d. ${filter.dateTo}`
            : filter.dateFrom
              ? `Mulai ${filter.dateFrom}`
              : filter.dateTo
                ? `s.d. ${filter.dateTo}`
                : 'Semua tanggal';
        list.push({
          id: 'date',
          label: 'Jadwal',
          value: rangeText,
          onRemove: () =>
            setFilter((prev) => ({
              ...prev,
              dateFrom: todayIso,
              dateTo: todayIso,
              page: 1,
            })),
        });
      }
    } else if (!isOutcomeOrReportFilterActive && (filter.dateFrom || filter.dateTo)) {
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
  }, [
    filter,
    isTodayActiveMode,
    isDispatchOutcomeFilterActive,
    dispatchChipValue,
    isReportFilterActive,
    isOutcomeOrReportFilterActive,
    reportChipValue,
    clearReportFilterToDefault,
    isSearchingAll,
    isViewingToday,
    todayIso,
  ]);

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
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    setSearchDraft(nextVal);
    setFilter((prev) =>
      prev.search === nextVal ? prev : { ...prev, search: nextVal, page: 1 },
    );
  }, []);

  const handleToolbarSearchChange = (nextVal: string) => {
    setSearchDraft(nextVal);
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
    }
    searchTimerRef.current = window.setTimeout(() => {
      searchTimerRef.current = null;
      setFilter((prev) =>
        prev.search === nextVal ? prev : { ...prev, search: nextVal, page: 1 },
      );
    }, 300);
  };

  const handleBackToToday = () => {
    clearReportParamsFromUrl();
    setFilter((prev) => ({
      ...prev,
      reportResult: '',
      reportDateFrom: '',
      reportDateTo: '',
      dispatchOutcome: '',
      decisionDateFrom: '',
      decisionDateTo: '',
      dateFrom: todayIso,
      dateTo: todayIso,
      page: 1,
    }));
  };

  const handleToolbarDateChange = (nextDate: string) => {
    setFilter((prev) => ({
      ...prev,
      dateFrom: nextDate,
      dateTo: nextDate,
      page: 1,
    }));
  };

  const resetFilters = () => {
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    clearReportParamsFromUrl();
    setSearchDraft('');
    setExportError(null);
    setFilter({
      search: '',
      status: 'SEMUA',
      dateFrom: isTodayActiveMode ? todayIso : '',
      dateTo: isTodayActiveMode ? todayIso : '',
      contractor: '',
      area: '',
      slot: '',
      installer: '',
      sortBy: defaultSortBy,
      sortDir: defaultSortDir,
      page: 1,
      pageSize: defaultPageSize,
      overdueOnly: isOverdueMode,
      reportResult: '',
      reportDateFrom: '',
      reportDateTo: '',
      dispatchOutcome: '',
      decisionDateFrom: '',
      decisionDateTo: '',
    });
  };

  const handleExport = async () => {
    if (!isTodayActiveMode && !isOutcomeOrReportFilterActive) {
      exportWorkOrdersToExcel(rows, visibleColumns, exportPrefix);
      return;
    }
    if (exporting) return;

    setExportError(null);
    setExportProgress(null);
    setExporting(true);
    try {
      const res = await fetchAllWorkOrdersForExport(effectiveQueryFilter, {
        batchSize: 500,
        onProgress: (loaded, knownTotal) => {
          setExportProgress({ loaded, total: knownTotal });
        },
      });
      if (!res.ok) {
        setExportError(res.error || 'Gagal mengekspor data Work Order.');
        return;
      }
      exportWorkOrdersToExcel(res.rows, visibleColumns, exportPrefix);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan tidak terduga.';
      setExportError(`Export dibatalkan: ${msg}`);
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  const emptyMessage = useMemo(() => {
    if (resultState === 'unconfigured' || resultState === 'schema_pending' || resultState === 'error') {
      return stateMessage;
    }
    if (isOverdueMode) {
      return 'Tidak ada tiket overdue saat ini.';
    }
    if (isDispatchOutcomeFilterActive) {
      return 'Tidak ada Work Order dengan keputusan Dispatch tersebut pada periode ini.';
    }
    if (isReportFilterActive) {
      return 'Tidak ada Work Order dengan hasil report tersebut pada periode ini.';
    }
    if (isTodayActiveMode) {
      if (isSearchingAll) {
        return 'Tidak ada Work Order yang cocok dengan pencarian di semua tanggal dan status.';
      }
      if (isViewingToday && isDefaultActiveStatus) {
        return 'Tidak ada Work Order aktif dengan jadwal hari ini.';
      }
    }
    return 'Tidak ada Work Order yang cocok dengan filter saat ini.';
  }, [
    resultState,
    stateMessage,
    isOverdueMode,
    isDispatchOutcomeFilterActive,
    isReportFilterActive,
    isTodayActiveMode,
    isSearchingAll,
    isViewingToday,
    isDefaultActiveStatus,
  ]);

  const bulkBar =
    effectiveEnableReschedule && selectedOrders.length > 0 ? (
      <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--wo-bg-secondary)] border border-[var(--wo-primary-border)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="font-bold tabular-nums text-[var(--wo-primary)]">
          {selectedOrders.length} tiket dipilih
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedIds(new Set())}
          >
            Batal Pilih
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<CalendarClock className="w-3.5 h-3.5" strokeWidth={2} />}
            onClick={() => setRescheduleTargets(selectedOrders)}
          >
            Reschedule Terpilih ({selectedOrders.length})
          </Button>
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
        <Button
          variant="secondary"
          size="sm"
          aria-label="Halaman sebelumnya"
          disabled={safePage <= 1}
          leftIcon={<ChevronLeft className="w-3.5 h-3.5" strokeWidth={2.2} />}
          onClick={() => setFilter((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
        >
          Prev
        </Button>
        <Button
          variant="secondary"
          size="sm"
          aria-label="Halaman berikutnya"
          disabled={safePage >= totalPages}
          rightIcon={<ChevronRight className="w-3.5 h-3.5" strokeWidth={2.2} />}
          onClick={() =>
            setFilter((prev) => ({ ...prev, page: Math.min(totalPages, prev.page + 1) }))
          }
        >
          Next
        </Button>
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
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
              {title ? (
                <h2 className="font-display text-[14px] font-bold whitespace-nowrap text-[var(--wo-text)]">
                  {title}
                </h2>
              ) : null}

              {isTodayActiveMode && (
                <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--wo-text-secondary)]">
                  <Calendar className="w-3.5 h-3.5 text-[var(--wo-primary)] shrink-0" strokeWidth={2} />
                  <span className="font-semibold text-[var(--wo-text)] tabular-nums">
                    {dateContextLabel}
                  </span>
                  {isOutcomeOrReportFilterActive && (
                    <>
                      <span className="text-[var(--wo-primary-border)]" aria-hidden="true">·</span>
                      <span className="text-[var(--wo-text-muted)]">
                        Termasuk Done, Cancelled &amp; Reschedule
                      </span>
                    </>
                  )}
                  {!isOutcomeOrReportFilterActive && !isSearchingAll && isDefaultActiveStatus && (
                    <>
                      <span className="text-[var(--wo-primary-border)]" aria-hidden="true">·</span>
                      <span className="text-[var(--wo-text-muted)]">Hanya WO aktif</span>
                    </>
                  )}
                  {!isOutcomeOrReportFilterActive && isSearchingAll && (
                    <>
                      <span className="text-[var(--wo-primary-border)]" aria-hidden="true">·</span>
                      <span className="text-[var(--wo-text-muted)]">Termasuk Done &amp; Cancelled</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Trailing Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {isTodayActiveMode && !isViewingToday && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />}
                  onClick={handleBackToToday}
                >
                  Kembali ke Hari Ini
                </Button>
              )}

              <TableResetFilterButton count={activeChips.length} onClick={resetFilters} />

              <div className="relative" ref={colMenuRef}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowColumnsMenu((v) => !v)}
                  aria-expanded={showColumnsMenu}
                  leftIcon={<Columns3 className="w-3.5 h-3.5" strokeWidth={2} />}
                >
                  Kolom
                </Button>

                {columnsMenu.shouldRender && (
                  <div
                    data-state={columnsMenu.dataState}
                    className="dropdown-panel wo-col-menu absolute left-0 md:left-auto md:right-0 mt-2 w-52 py-2 z-table-popover"
                  >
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
                              className="flex items-center gap-2.5 px-3 py-1.5 text-[12px] text-[var(--wo-text-secondary)] cursor-pointer hover:bg-hover dark:hover:bg-[#f9f5ff]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleColumn(col.key)}
                                className="accent-primary dark:accent-[#7135b5] w-3.5 h-3.5 cursor-pointer"
                              />
                              <span>{col.label}</span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>

              <Button
                variant="secondary"
                size="sm"
                disabled={exporting || (isTodayActiveMode && loading)}
                loading={exporting}
                loadingText={
                  exportProgress && exportProgress.total > 0
                    ? `Mengekspor ${exportProgress.loaded}/${exportProgress.total}...`
                    : 'Mengekspor...'
                }
                leftIcon={<Download className="w-3.5 h-3.5" strokeWidth={2} />}
                onClick={() => void handleExport()}
                className="tabular-nums"
              >
                Export Excel
              </Button>

              <Button
                variant="secondary"
                size="icon"
                onClick={() => void loadData({ refresh: true })}
                aria-label="Muat ulang data"
                title="Muat ulang data"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
              </Button>
            </div>
          </div>

          {/* Dedicated Toolbar Controls for Tiket WO (desktop + mobile) */}
          {isTodayActiveMode && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-0.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applySearchValue(searchDraft);
                }}
                className="neu-input-search-wrap relative flex-1 min-w-[200px] sm:max-w-[360px]"
              >
                <Search
                  className="neu-input-search-icon w-3.5 h-3.5 text-[var(--wo-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
                  strokeWidth={2}
                />
                <input
                  type="text"
                  value={searchDraft}
                  onChange={(e) => handleToolbarSearchChange(e.target.value)}
                  placeholder="Cari nomor WO, nama, telp, alamat..."
                  aria-label="Cari nomor WO di semua tanggal dan status"
                  className="wo-control w-full min-h-[44px] md:min-h-[36px] pl-9 pr-8"
                />
                {searchDraft && (
                  <button
                    type="button"
                    onClick={() => applySearchValue('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 md:w-6 md:h-6 rounded-[6px] text-[var(--wo-text-muted)] hover:bg-[var(--wo-hover-bg)] hover:text-[var(--wo-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-2">
                {!isOutcomeOrReportFilterActive && (
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--wo-text-secondary)]">
                    <span className="font-medium whitespace-nowrap">Tanggal:</span>
                    <input
                      type="date"
                      aria-label="Filter tanggal jadwal"
                      value={filter.dateFrom && filter.dateFrom === filter.dateTo ? filter.dateFrom : ''}
                      onChange={(e) => handleToolbarDateChange(e.target.value)}
                      className="wo-control min-h-[44px] md:min-h-[36px] px-2.5 tabular-nums"
                    />
                  </label>
                )}

                <label className={`${TABLE_MOBILE_BLOCK} inline-flex items-center gap-1.5 text-[12px] text-[var(--wo-text-secondary)] flex-1 min-w-[160px]`}>
                  <span className="font-medium whitespace-nowrap">Status:</span>
                  <select
                    aria-label="Filter status Work Order"
                    value={filter.status}
                    onChange={(e) =>
                      setFilter((prev) => ({ ...prev, status: e.target.value, page: 1 }))
                    }
                    className="wo-control min-h-[44px] px-2.5 w-full"
                  >
                    <option value="SEMUA">Aktif (Default)</option>
                    {statusOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Export Error Alert */}
          {exportError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-[8px] border border-status-cancel-border bg-status-cancel-bg text-status-cancel flex items-start justify-between gap-2 text-[12px]"
            >
              <span className="font-medium">{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                aria-label="Tutup pesan error export"
                className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] hover:bg-status-cancel/10 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          )}

          {/* Active Filter Chips Row (hidden when N = 0; sort not counted) */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => {
                if (chip.neonVariant) {
                  return (
                    <span
                      key={chip.id}
                      className={`${chip.neonVariant} inline-flex items-center gap-1.5 min-h-[28px] pl-2.5 pr-1 rounded-[6px] border border-[var(--nb-border)] bg-[var(--nb-bg)] text-[var(--nb-fg)] text-[11.5px] max-w-full shadow-[inset_0_1px_0_0_var(--nb-inner)]`}
                    >
                      <span className="truncate">
                        <span className="opacity-85">{chip.label}: </span>
                        <span className="font-bold">{chip.value}</span>
                      </span>
                      <button
                        type="button"
                        onClick={chip.onRemove}
                        aria-label={`Hapus filter ${chip.label}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded-[5px] text-[var(--nb-fg)] hover:bg-[var(--nb-inner)] shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={2.2} />
                      </button>
                    </span>
                  );
                }
                return (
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
                      className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] text-[var(--wo-primary)] hover:bg-primary-soft dark:hover:bg-[#eedbff] shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* Bulk Reschedule Bar */}
          {bulkBar}
        </div>

        {/* Mobile Direct Card View (semua mode di bawah 768px) */}
        <div className={`${TABLE_MOBILE_BLOCK} py-3 px-0.5 neu-card-list bg-transparent`}>
          {effectiveEnableReschedule && rows.length > 0 && !loading && (
            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] border border-[var(--wo-border)] bg-white text-[12px] text-[var(--wo-text-secondary)] cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  aria-label="Pilih semua tiket di halaman ini"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  className="w-4 h-4 accent-primary dark:accent-[#7135b5] cursor-pointer"
                />
                <span className="font-semibold text-[var(--wo-text)]">Pilih semua di halaman ini</span>
              </span>
              {selectedIds.size > 0 && (
                <span className="font-code text-[11px] font-bold text-[var(--wo-primary)] tabular-nums">
                  {selectedIds.size} dipilih
                </span>
              )}
            </label>
          )}

          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <WorkOrderMobileCardSkeleton key={idx} />
            ))
          ) : rows.length === 0 ? (
            <div className="wo-mobile-card px-4 py-12 text-center space-y-3">
              <p className="text-[14px] font-bold text-[var(--wo-text)]">
                {resultState === 'error'
                  ? 'Terjadi kendala saat memuat data'
                  : 'Belum ada data Work Order'}
              </p>
              <p className="text-[12px] text-[var(--wo-text-muted)]">{emptyMessage}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {isTodayActiveMode && !isViewingToday && (
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />}
                    onClick={handleBackToToday}
                  >
                    Kembali ke Hari Ini
                  </Button>
                )}
                {activeChips.length > 0 && (
                  <TableResetFilterButton
                    count={activeChips.length}
                    onClick={resetFilters}
                    className="min-h-[44px]"
                  />
                )}
              </div>
            </div>
          ) : (
            rows.map((row, index) => {
              const checked = selectedIds.has(row.id);
              const finalStatus = isOverdueStatusFinal(row.status);
              const overdueDays = getOverdueDaysWIB(row.scheduledAt, row.status);
              const overdueLabel =
                isOverdueMode && overdueDays > 0 && !finalStatus
                  ? `Overdue ${formatOverdueDuration(overdueDays)}`
                  : undefined;
              const animateCard = enableEnterMotion && isAnimatingRows;

              return (
                <div
                  key={row.id}
                  className={animateCard ? 'wo-item' : undefined}
                  style={
                    animateCard
                      ? ({ '--i': Math.min(index, 9) } as React.CSSProperties)
                      : undefined
                  }
                >
                  <WorkOrderMobileCard
                    ticketCode={row.ticketCode}
                    status={row.status}
                    customerName={row.customerName}
                    customerId={row.customerId}
                    scheduledDate={formatDateWIB(row.scheduledAt)}
                    slotTime={row.slotTime}
                    area={row.area}
                    overdueText={overdueLabel}
                    expanded={expandedCardId === row.id}
                    onToggleExpand={() => toggleExpandCard(row.id)}
                    selectable={effectiveEnableReschedule}
                    selected={checked}
                    selectDisabled={finalStatus}
                    onToggleSelect={() => toggleSelectRow(row.id)}
                    selectAriaLabel={`Pilih WO ${row.ticketCode || row.id}`}
                    address={row.address}
                    fdtCode={row.fdtCode}
                    fatCode={row.fatCode}
                    category={row.serviceType}
                    contractor={row.contractor}
                    installer={row.installer}
                    phone={row.phone1}
                    primaryAction={{
                      label: `Detail WO ${row.ticketCode || row.id}`,
                      ariaLabel: `Buka Detail WO ${row.ticketCode || row.id}`,
                      title: 'Detail WO',
                      icon: <ArrowUpRight className="w-5 h-5" strokeWidth={2.2} />,
                      onClick: () => setSelectedOrder(row),
                    }}
                    extraDetailFields={[
                      { label: 'Sumber', value: row.source || '—' },
                      ...(isOverdueMode
                        ? [
                            {
                              label: 'Lama Overdue',
                              value: overdueDays > 0 ? formatOverdueDuration(overdueDays) : '—',
                            },
                          ]
                        : []),
                      {
                        label: 'Diperbarui',
                        value: formatDateTimeWIB(row.updatedAt),
                        mono: true,
                      },
                    ]}
                    footerActions={
                      effectiveEnableReschedule && !finalStatus ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<CalendarClock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
                          onClick={() => setRescheduleTargets([row])}
                        >
                          Reschedule
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Grouped Table (always renders thead across loading, error, empty, and ready states) */}
        <div ref={tableScrollRef} className={`${TABLE_DESKTOP_BLOCK} wo-table-scroll wo-table-neu-wrap`}>
          <table className="wo-table wo-table-neu">
            <thead className="wo-thead">
              <tr>
                {effectiveEnableReschedule && (
                  <th className="w-11 text-left align-middle">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua tiket di halaman ini"
                      checked={allPageSelected}
                      onChange={toggleSelectAllPage}
                      className="w-4 h-4 accent-primary dark:accent-[#7135b5] cursor-pointer block"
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
                            label={
                              isTodayActiveMode
                                ? 'Cari nomor WO / kata kunci (semua tanggal & status)'
                                : 'Cari WO, pelanggan, telepon, alamat'
                            }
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

                <th className="text-left align-middle">
                  <div className="inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                    <span>ID Pelanggan</span>
                    <HeaderSearchPopover
                      value={filter.search}
                      onChange={applySearchValue}
                      label="Cari ID pelanggan, WO, nama, telepon, alamat"
                      placeholder="ID pelanggan, WO, nama..."
                      ariaLabel="Cari pada kolom ID Pelanggan"
                    />
                  </div>
                </th>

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
                            allLabel={isTodayActiveMode ? 'Aktif (Default)' : 'Semua'}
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
                      {(activeChips.length > 0 || (isTodayActiveMode && !isViewingToday)) && (
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          {isTodayActiveMode && !isViewingToday && (
                            <Button
                              variant="primary"
                              size="sm"
                              leftIcon={<RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />}
                              onClick={handleBackToToday}
                            >
                              Kembali ke Hari Ini
                            </Button>
                          )}
                          {activeChips.length > 0 && (
                            <TableResetFilterButton
                              count={activeChips.length}
                              onClick={resetFilters}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const checked = selectedIds.has(row.id);
                  const finalStatus = isOverdueStatusFinal(row.status);
                  const overdueDays = getOverdueDaysWIB(row.scheduledAt, row.status);
                  const animateRow = enableEnterMotion && isAnimatingRows;
                  return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedOrder(row)}
                        className={`wo-row cursor-pointer ${checked ? 'wo-row-selected' : ''} ${
                          animateRow ? 'wo-row-enter' : ''
                        }`}
                        style={
                          animateRow
                            ? ({ '--i': Math.min(index, 9) } as React.CSSProperties)
                            : undefined
                        }
                      >
                        {effectiveEnableReschedule && (
                          <td className="w-11" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${row.ticketCode}`}
                              disabled={finalStatus}
                              checked={checked}
                              onChange={() => toggleSelectRow(row.id)}
                              className="w-4 h-4 accent-primary dark:accent-[#7135b5] disabled:opacity-40 cursor-pointer"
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

                        <td>
                          <div className="font-code text-[12px] font-semibold tabular-nums whitespace-nowrap text-[var(--wo-text)]">
                            {row.customerId?.trim() || '—'}
                          </div>
                        </td>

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
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="soft"
                              size="sm"
                              glow={false}
                              onClick={() => setSelectedOrder(row)}
                              aria-label={`Detail WO ${row.ticketCode || row.id}`}
                              title="Detail WO"
                              leftIcon={<Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />}
                            >
                              <span className="hidden lg:inline">Detail WO</span>
                            </Button>
                            {effectiveEnableReschedule && !finalStatus && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setRescheduleTargets([row])}
                                aria-label={`Reschedule WO ${row.ticketCode || row.id}`}
                                title="Reschedule"
                                leftIcon={<CalendarClock className="w-3.5 h-3.5 shrink-0 lg:hidden" strokeWidth={2} />}
                              >
                                <span className="hidden lg:inline">Reschedule</span>
                              </Button>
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
        onOrderUpdated={(updated) => {
          setSelectedOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
          setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }}
        onReschedule={
          effectiveEnableReschedule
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
        onNavigate={onNavigate}
        onCompleted={() => {
          setSelectedIds(new Set());
          setSelectedOrder(null);
          void loadData({ refresh: true });
        }}
      />
    </section>
  );
}
