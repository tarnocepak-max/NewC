import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { addDaysIsoWIB, formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerMonitoringRows,
  buildInstallerMonitoringSummary,
  exportMonitoringInstallerExcel,
  fetchAttendanceInRange,
  filterAndSortMonitoringRows,
  type InstallerMonitoringRow,
  type MonitoringFilterState,
  type MonitoringStatusFilter,
  type MonitoringTabId,
} from '../lib/installerMonitoring';
import {
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
} from '../lib/leaderOps';
import { fetchLatestInstallerLocations } from '../lib/opsPrompt6';
import { fetchWorkOrdersPaginatedAll } from '../lib/reportsAndSla';
import { SCHEMA_MAPPING } from '../lib/schema';
import { useRealtimeTables } from '../lib/useRealtimeTables';
import { InstallerDetailPanel } from '../components/InstallerDetailPanel';
import {
  AllStaffAttendanceMonitoring,
  type AllStaffStatusFilter,
} from '../components/monitoring/AllStaffAttendanceMonitoring';
import { MonitoringFiltersBar } from '../components/monitoring/MonitoringFiltersBar';
import { MonitoringInstallerTable } from '../components/monitoring/MonitoringInstallerTable';
import { MonitoringSummaryStrip } from '../components/monitoring/MonitoringSummaryStrip';
import type {
  AttendanceRecord,
  InstallerDirectoryItem,
  InstallerLastLocation,
  LeaveRecord,
  WaTemplateItem,
  WorkOrderRow,
} from '../types/app';

const DEFAULT_FILTERS: MonitoringFilterState = {
  search: '',
  contractor: '',
  area: '',
  status: 'all',
  sortBy: 'total',
  sortDir: 'desc',
};

type RecapSubTab = 'installer' | 'staff';

const VALID_ALL_STAFF_STATUS = new Set<AllStaffStatusFilter>([
  'all',
  'online',
  'present',
  'out',
  'absent',
  'leave',
]);

function readProgressUrlState(): {
  tab: MonitoringTabId;
  subtab: RecapSubTab;
  staffStatus: AllStaffStatusFilter;
} {
  if (typeof window === 'undefined') {
    return { tab: 'progress', subtab: 'installer', staffStatus: 'all' };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');
  const rawSubtab = params.get('subtab');
  const rawStatus = params.get('status') as AllStaffStatusFilter | null;

  const tab: MonitoringTabId = rawTab === 'recap' ? 'recap' : 'progress';
  const subtab: RecapSubTab = rawSubtab === 'staff' ? 'staff' : 'installer';
  const staffStatus: AllStaffStatusFilter =
    rawStatus && VALID_ALL_STAFF_STATUS.has(rawStatus) ? rawStatus : 'all';

  return { tab, subtab, staffStatus };
}

function syncProgressUrlState(
  tab: MonitoringTabId,
  subtab: RecapSubTab,
  staffStatus: AllStaffStatusFilter,
): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (tab === 'progress') {
    params.delete('tab');
    params.delete('subtab');
    params.delete('status');
  } else {
    params.set('tab', 'recap');
    if (subtab === 'staff') {
      params.set('subtab', 'staff');
      if (staffStatus !== 'all') params.set('status', staffStatus);
      else params.delete('status');
    } else {
      params.delete('subtab');
      params.delete('status');
    }
  }
  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  if (nextUrl !== currentUrl) {
    window.history.replaceState({}, '', nextUrl);
  }
}

export function ProgressPage() {
  const { user, accessToken, isConfigured, isPreviewMode } = useAuth();
  const { onlineUserIds, presenceReady } = usePresence();

  const todayIso = useMemo(() => getTodayIsoWIB(), []);
  const initialUrlState = useMemo(() => readProgressUrlState(), []);
  const [activeTab, setActiveTab] = useState<MonitoringTabId>(initialUrlState.tab);
  const [recapSubTab, setRecapSubTab] = useState<RecapSubTab>(initialUrlState.subtab);
  const [allStaffStatus, setAllStaffStatus] = useState<AllStaffStatusFilter>(
    initialUrlState.staffStatus,
  );
  const [dateFrom, setDateFrom] = useState(() => todayIso);
  const [dateTo, setDateTo] = useState(() => todayIso);
  const [filters, setFilters] = useState<MonitoringFilterState>(DEFAULT_FILTERS);

  useEffect(() => {
    syncProgressUrlState(activeTab, recapSubTab, allStaffStatus);
  }, [activeTab, allStaffStatus, recapSubTab]);

  useEffect(() => {
    const onPopState = () => {
      const next = readProgressUrlState();
      setActiveTab(next.tab);
      setRecapSubTab(next.subtab);
      setAllStaffStatus(next.staffStatus);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [locationsMap, setLocationsMap] = useState<Map<string, InstallerLastLocation>>(
    () => new Map(),
  );
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [waTemplates, setWaTemplates] = useState<Array<string | WaTemplateItem>>([]);
  const [loading, setLoading] = useState(true);
  const [truncatedNotice, setTruncatedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [detailRowId, setDetailRowId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isConfigured || isPreviewMode) {
      setLoading(false);
      setError(
        !isConfigured
          ? 'Supabase belum dikonfigurasi.'
          : 'Mode pratinjau tidak terhubung ke database Supabase.',
      );
      return;
    }

    const effFrom = dateFrom || todayIso;
    const effTo = dateTo || effFrom;

    setLoading(true);
    setError(null);
    setTruncatedNotice(null);

    try {
      const [settingsRes, installersRes, wosRes, attRes, leavesRes, locRes] =
        await Promise.all([
          fetchAppSettings(),
          fetchInstallersDirectory(accessToken, user),
          fetchWorkOrdersPaginatedAll({
            dateFrom: effFrom,
            dateTo: effTo,
            contractor: filters.contractor || undefined,
            area: filters.area || undefined,
            user,
          }),
          fetchAttendanceInRange(effFrom, effTo),
          fetchLeavesOverlapping(effFrom, effTo),
          fetchLatestInstallerLocations(600),
        ]);

      setDefaultQuota(settingsRes.settings.defaultQuota);
      setWaTemplates(settingsRes.settings.waTemplates);
      setInstallers(installersRes.installers);
      setWorkOrders(wosRes.rows);
      setAttendanceRecords(attRes.records);
      setLeaves(leavesRes.leaves);
      setLocationsMap(locRes.byStaffId);

      if (wosRes.truncated || attRes.truncated) {
        setTruncatedNotice(
          'Sebagian data melebihi batas halaman otomatis. Persempit rentang tanggal untuk akurasi penuh.',
        );
      }

      const firstError =
        installersRes.error || wosRes.error || attRes.error || leavesRes.error || null;
      if (firstError) setError(firstError);
      setLastUpdatedAt(new Date().toISOString());
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    dateFrom,
    dateTo,
    filters.area,
    filters.contractor,
    isConfigured,
    isPreviewMode,
    todayIso,
    user,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeTables({
    channelName: `installer-monitoring-${user?.role ?? 'staff'}`,
    tables: [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.attendanceTable,
      SCHEMA_MAPPING.leavesTable,
      SCHEMA_MAPPING.reportsTable,
      SCHEMA_MAPPING.verificationsTable,
    ],
    enabled: Boolean(user && isConfigured && !isPreviewMode),
    debounceMs: 450,
    onChange: () => {
      void loadData();
    },
  });

  // Auto-refresh setiap 60 detik hanya saat tab terlihat
  useEffect(() => {
    if (!user || !isConfigured || isPreviewMode) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isConfigured, isPreviewMode, loadData, user]);

  const filterOptions = useMemo(() => {
    const contractors = new Set<string>();
    const areas = new Set<string>();
    for (const inst of installers) {
      if (inst.contractorName) contractors.add(inst.contractorName);
      if (inst.area) areas.add(inst.area);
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

  const allRows = useMemo(
    () =>
      buildInstallerMonitoringRows({
        installers,
        workOrders,
        attendanceRecords,
        leaves,
        locationsByStaffId: locationsMap,
        onlineUserIds,
        defaultQuota,
        dateFrom: dateFrom || todayIso,
        dateTo: dateTo || todayIso,
        todayIso,
      }),
    [
      attendanceRecords,
      dateFrom,
      dateTo,
      defaultQuota,
      installers,
      leaves,
      locationsMap,
      onlineUserIds,
      todayIso,
      workOrders,
    ],
  );

  // KPI strip reflects contractor & area scope before search/status pill drill-down
  const scopeRows = useMemo(() => {
    return allRows.filter((row) => {
      if (filters.contractor && row.installer.contractorName !== filters.contractor) {
        return false;
      }
      if (filters.area) {
        const matchArea =
          row.installer.area === filters.area ||
          row.workOrders.some((wo) => wo.area === filters.area);
        if (!matchArea) return false;
      }
      return true;
    });
  }, [allRows, filters.area, filters.contractor]);

  const summary = useMemo(
    () => buildInstallerMonitoringSummary(scopeRows),
    [scopeRows],
  );

  const visibleRows = useMemo(
    () => filterAndSortMonitoringRows(allRows, filters),
    [allRows, filters],
  );

  const detailRow: InstallerMonitoringRow | null = useMemo(() => {
    if (!detailRowId) return null;
    return allRows.find((r) => r.installer.id === detailRowId) ?? null;
  }, [allRows, detailRowId]);

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.contractor ||
      filters.area ||
      filters.status !== 'all' ||
      filters.sortBy !== DEFAULT_FILTERS.sortBy ||
      filters.sortDir !== DEFAULT_FILTERS.sortDir,
  );

  const handleApplyPreset = (preset: 'today' | '7d' | '30d') => {
    if (preset === 'today') {
      setDateFrom(todayIso);
      setDateTo(todayIso);
    } else if (preset === '7d') {
      setDateFrom(addDaysIsoWIB(todayIso, -6));
      setDateTo(todayIso);
    } else {
      setDateFrom(addDaysIsoWIB(todayIso, -29));
      setDateTo(todayIso);
    }
  };

  const handleSelectStatusFromKpi = (
    status: MonitoringStatusFilter,
    targetTab?: MonitoringTabId,
  ) => {
    setFilters((prev) => ({ ...prev, status }));
    if (targetTab) {
      setActiveTab(targetTab);
      if (targetTab === 'recap') setRecapSubTab('installer');
    }
  };

  const handleDateFromChange = (nextFrom: string) => {
    setDateFrom(nextFrom);
    if (nextFrom && dateTo && nextFrom > dateTo) {
      setDateTo(nextFrom);
    }
  };

  const handleDateToChange = (nextTo: string) => {
    setDateTo(nextTo);
    if (nextTo && dateFrom && nextTo < dateFrom) {
      setDateFrom(nextTo);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Tabs + Freshness */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-secondary border border-border"
          role="tablist"
          aria-label="Mode Monitoring Installer"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'progress'}
            onClick={() => setActiveTab('progress')}
            className={`px-3.5 min-h-[44px] rounded-[10px] text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'progress'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Monitoring Progres
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'recap'}
            onClick={() => setActiveTab('recap')}
            className={`px-3.5 min-h-[44px] rounded-[10px] text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'recap'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Rekap Absensi & Performa
          </button>
        </div>

        <div className="text-[12px] text-ink-muted tabular-nums">
          Presence {presenceReady ? 'terhubung' : 'menghubungkan...'}
          {lastUpdatedAt ? ` · Diperbarui ${formatDateTimeWIB(lastUpdatedAt)}` : ''}
        </div>
      </div>

      {/* Sub-tab khusus untuk tab Rekap Absensi & Performa */}
      {activeTab === 'recap' && (
        <div
          className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-secondary border border-border"
          role="tablist"
          aria-label="Cakupan Rekap Absensi"
        >
          <button
            type="button"
            role="tab"
            aria-selected={recapSubTab === 'installer'}
            onClick={() => setRecapSubTab('installer')}
            className={`px-3.5 min-h-[40px] rounded-[10px] text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              recapSubTab === 'installer'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Installer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={recapSubTab === 'staff'}
            onClick={() => setRecapSubTab('staff')}
            className={`px-3.5 min-h-[40px] rounded-[10px] text-[12.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              recapSubTab === 'staff'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Semua Staf
          </button>
        </div>
      )}

      {activeTab === 'recap' && recapSubTab === 'staff' ? (
        <AllStaffAttendanceMonitoring
          statusFilter={allStaffStatus}
          onStatusFilterChange={setAllStaffStatus}
        />
      ) : (
        <>
          {/* Filters & Export */}
          <MonitoringFiltersBar
            dateFrom={dateFrom}
            dateTo={dateTo}
            todayIso={todayIso}
            contractors={filterOptions.contractors}
            areas={filterOptions.areas}
            filters={filters}
            loading={loading}
            canExport={visibleRows.length > 0}
            hasActiveFilters={hasActiveFilters}
            onDateFromChange={handleDateFromChange}
            onDateToChange={handleDateToChange}
            onApplyPreset={handleApplyPreset}
            onFilterChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
            onToggleSortDir={() =>
              setFilters((prev) => ({
                ...prev,
                sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
              }))
            }
            onReset={() => setFilters(DEFAULT_FILTERS)}
            onRefresh={() => void loadData()}
            onExport={() => exportMonitoringInstallerExcel(visibleRows)}
          />

          {error && (
            <div className="px-4 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[12px] text-[12.5px] text-status-cancel">
              {error}
            </div>
          )}

          {truncatedNotice && (
            <div className="px-4 py-2.5 bg-status-pending-bg border border-status-pending-border rounded-[12px] text-[12.5px] text-status-pending">
              {truncatedNotice}
            </div>
          )}

          {/* Clickable KPI Strip */}
          <MonitoringSummaryStrip
            summary={summary}
            activeStatus={filters.status}
            activeTab={activeTab}
            onSelectStatus={handleSelectStatusFromKpi}
          />

          {/* Active filter hint */}
          {filters.status !== 'all' && (
            <div className="flex items-center justify-between gap-2 text-[12px] text-ink-secondary px-1">
              <span>
                Menampilkan filter status:{' '}
                <strong className="text-ink">{filters.status}</strong> ({visibleRows.length} installer)
              </span>
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, status: 'all' }))}
                className="min-h-[44px] px-2 inline-flex items-center text-primary hover:underline font-medium cursor-pointer"
              >
                Tampilkan semua
              </button>
            </div>
          )}

          {/* Main Table / Mobile Cards */}
          <MonitoringInstallerTable
            tab={activeTab}
            rows={visibleRows}
            targetDate={dateTo || todayIso}
            dateFrom={dateFrom || todayIso}
            dateTo={dateTo || todayIso}
            waTemplates={waTemplates}
            loading={loading}
            onSelectRow={(row) => setDetailRowId(row.installer.id)}
            onResetFilters={
              hasActiveFilters ? () => setFilters(DEFAULT_FILTERS) : undefined
            }
          />

          {/* Slide-over Detail Panel with Selfie Lightbox & GPS */}
          <InstallerDetailPanel
            row={detailRow}
            targetDate={dateTo || todayIso}
            dateFrom={dateFrom || todayIso}
            waTemplates={waTemplates}
            lastLocation={detailRow?.lastLocation ?? null}
            isOnline={detailRow?.isOnline ?? false}
            presenceOnline={detailRow?.presenceOnline ?? false}
            locationOnline={detailRow?.locationOnline ?? false}
            attendanceInRange={detailRow?.attendanceInRange}
            onClose={() => setDetailRowId(null)}
          />
        </>
      )}
    </div>
  );
}
