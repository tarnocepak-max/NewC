import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Download, ExternalLink, ImageOff, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { Button, GlowButton } from '../components/ui';
import { fetchWoEvents } from '../lib/workOrderDetails';
import {
  QC_CHECKLIST_ITEMS,
  extractEvidenceGeoPoints,
  fetchWoEvidenceWithUrls,
  getEvidenceSlotDisplayLabel,
} from '../lib/verificationOps';
import {
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchInstallersDirectory,
  isWoCancelled,
  isWoUnassigned,
} from '../lib/leaderOps';
import {
  buildFlatRecapRows,
  exportDispatchReportExcel,
  exportFlatRecapExcel,
  exportWoEventsExcel,
  exportWoReportExcel,
  fetchDispatchReportPage,
  fetchWorkOrdersPaginatedAll,
  fetchWorkOrdersReportPage,
  searchWorkOrdersForHistory,
  type FlatRecapRow,
} from '../lib/reportsAndSla';
import { PaginationBar } from '../components/PaginationBar';
import { StatusText } from '../components/StatusText';
import { EvidenceLeafletMap } from '../components/EvidenceLeafletMap';
import {
  ActiveFilterChipsBar,
  ColumnDateSortPopover,
  ColumnSearchPopover,
  ColumnSelectDropdown,
  MobileFilterSheet,
  type ActiveFilterChip,
} from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { TicketReportsSection } from '../components/ticket/TicketDetailParts';
import type {
  DispatchReportRow,
  EvidenceRecord,
  InstallerDirectoryItem,
  VerificationDecision,
  WoEventRecord,
  WorkOrderRow,
} from '../types/app';

type ReportTab = 'wo' | 'dispatch' | 'rekap' | 'riwayat';

interface ReportsPageProps {
  initialTab?: ReportTab;
  onNavigate?: (path: string) => void;
}

const ALL_TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'wo', label: 'WO' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'rekap', label: 'Rekap' },
  { id: 'riwayat', label: 'Riwayat' },
];

export function ReportsPage({ initialTab, onNavigate }: ReportsPageProps) {
  const { user, accessToken, isConfigured, isPreviewMode } = useAuth();
  const isLeader = user?.role === 'leader';

  const allowedTabs = useMemo(() => {
    if (isLeader) return ALL_TABS.filter((t) => t.id === 'rekap');
    return ALL_TABS;
  }, [isLeader]);

  const [activeTab, setActiveTab] = useState<ReportTab>(() => {
    if (isLeader) return 'rekap';
    const paramTab = new URLSearchParams(window.location.search).get('tab') as ReportTab | null;
    if (paramTab && ['wo', 'dispatch', 'rekap', 'riwayat'].includes(paramTab)) return paramTab;
    return initialTab ?? 'wo';
  });

  useEffect(() => {
    if (isLeader && activeTab !== 'rekap') {
      setActiveTab('rekap');
    }
  }, [activeTab, isLeader]);

  const today = useMemo(() => getTodayIsoWIB(), []);

  // ---------- Tab 1: WO ----------
  const [woDateFrom, setWoDateFrom] = useState(today);
  const [woDateTo, setWoDateTo] = useState(today);
  const [woContractor, setWoContractor] = useState('');
  const [woArea, setWoArea] = useState('');
  const [woStatus, setWoStatus] = useState('SEMUA');
  const [woSearch, setWoSearch] = useState('');
  const [woSearchApplied, setWoSearchApplied] = useState('');
  const [woRows, setWoRows] = useState<WorkOrderRow[]>([]);
  const [woTotal, setWoTotal] = useState(0);
  const [woPage, setWoPage] = useState(1);
  const [woPageSize, setWoPageSize] = useState(25);
  const [woLoading, setWoLoading] = useState(false);
  const [woError, setWoError] = useState<string | null>(null);
  const [woExporting, setWoExporting] = useState(false);
  const [selectedWo, setSelectedWo] = useState<WorkOrderRow | null>(null);
  const [woDetailScrollRoot, setWoDetailScrollRoot] = useState<HTMLDivElement | null>(null);
  const [woMobileFilterOpen, setWoMobileFilterOpen] = useState(false);
  const [expandedWoId, setExpandedWoId] = useState<string | null>(null);

  const loadWoTab = useCallback(async () => {
    if (isLeader || !isConfigured || isPreviewMode) return;
    setWoLoading(true);
    setWoError(null);
    const res = await fetchWorkOrdersReportPage({
      dateFrom: woDateFrom || undefined,
      dateTo: woDateTo || undefined,
      contractor: woContractor || undefined,
      area: woArea || undefined,
      status: woStatus,
      search: woSearchApplied || undefined,
      page: woPage,
      pageSize: woPageSize,
    });
    setWoRows(res.rows);
    setWoTotal(res.total);
    setWoError(res.error);
    setWoLoading(false);
  }, [isConfigured, isLeader, isPreviewMode, woArea, woContractor, woDateFrom, woDateTo, woPage, woPageSize, woSearchApplied, woStatus]);

  useEffect(() => {
    if (activeTab === 'wo' && !isLeader) void loadWoTab();
  }, [activeTab, isLeader, loadWoTab]);

  const handleExportWo = async () => {
    setWoExporting(true);
    setWoError(null);
    try {
      const res = await fetchWorkOrdersPaginatedAll({
        dateFrom: woDateFrom || undefined,
        dateTo: woDateTo || undefined,
        contractor: woContractor || undefined,
        area: woArea || undefined,
        user,
      });
      if (res.error) {
        setWoError(`Export dibatalkan agar file tidak lengkap: ${res.error}`);
        return;
      }
      const q = woSearchApplied.trim().toLowerCase();
      const filtered = res.rows.filter((r) => {
        if (woStatus && woStatus !== 'SEMUA') {
          if (woStatus === '__UNASSIGNED__') {
            if (!isWoUnassigned(r) || isWoCancelled(r.status)) return false;
          } else if (r.status.trim().toLowerCase() !== woStatus.toLowerCase()) {
            return false;
          }
        }
        if (q) {
          const hay = `${r.ticketCode} ${r.customerName} ${r.customerId} ${r.contractor} ${r.area} ${r.installer} ${r.fatCode} ${r.fdtCode}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      exportWoReportExcel(filtered);
    } finally {
      setWoExporting(false);
    }
  };

  // ---------- Tab 2: Dispatch ----------
  const [dispDateFrom, setDispDateFrom] = useState(today);
  const [dispDateTo, setDispDateTo] = useState(today);
  const [dispDecision, setDispDecision] = useState<'all' | VerificationDecision>('all');
  const [dispSearch, setDispSearch] = useState('');
  const [dispRows, setDispRows] = useState<DispatchReportRow[]>([]);
  const [dispTotal, setDispTotal] = useState(0);
  const [dispPage, setDispPage] = useState(1);
  const [dispPageSize, setDispPageSize] = useState(25);
  const [dispLoading, setDispLoading] = useState(false);
  const [dispError, setDispError] = useState<string | null>(null);
  const [dispExporting, setDispExporting] = useState(false);
  const [selectedDispatch, setSelectedDispatch] = useState<DispatchReportRow | null>(null);
  const [dispEvidence, setDispEvidence] = useState<EvidenceRecord[]>([]);
  const [dispUrls, setDispUrls] = useState<Record<string, string | null>>({});
  const [dispPhotosLoading, setDispPhotosLoading] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle: string } | null>(null);

  const loadDispatchTab = useCallback(async () => {
    if (isLeader || !isConfigured || isPreviewMode) return;
    setDispLoading(true);
    setDispError(null);
    const res = await fetchDispatchReportPage({
      dateFrom: dispDateFrom || undefined,
      dateTo: dispDateTo || undefined,
      decision: dispDecision,
      page: dispPage,
      pageSize: dispPageSize,
    });
    setDispRows(res.rows);
    setDispTotal(res.total);
    if (res.state !== 'ready') setDispError(res.message);
    setDispLoading(false);
  }, [dispDateFrom, dispDateTo, dispDecision, dispPage, dispPageSize, isConfigured, isLeader, isPreviewMode]);

  useEffect(() => {
    if (activeTab === 'dispatch' && !isLeader) void loadDispatchTab();
  }, [activeTab, isLeader, loadDispatchTab]);

  useEffect(() => {
    if (!selectedDispatch?.woId) return;
    let active = true;
    setDispPhotosLoading(true);
    setDispEvidence([]);
    setDispUrls({});
    setBrokenIds(new Set());
    void fetchWoEvidenceWithUrls(selectedDispatch.woId).then((res) => {
      if (!active) return;
      setDispEvidence(res.evidence);
      setDispUrls(res.signedUrlMap);
      setDispPhotosLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedDispatch]);

  const filteredDispRows = useMemo(() => {
    const q = dispSearch.trim().toLowerCase();
    if (!q) return dispRows;
    return dispRows.filter((r) => {
      const hay = `${r.woNumber} ${r.installer} ${r.reportResult} ${r.note} ${r.dispatchName} ${r.customerName} ${r.contractor} ${r.area}`.toLowerCase();
      return hay.includes(q);
    });
  }, [dispRows, dispSearch]);

  const handleExportDispatch = async () => {
    setDispExporting(true);
    setDispError(null);
    try {
      const all: DispatchReportRow[] = [];
      let p = 1;
      while (true) {
        const res = await fetchDispatchReportPage({
          dateFrom: dispDateFrom || undefined,
          dateTo: dispDateTo || undefined,
          decision: dispDecision,
          page: p,
          pageSize: 500,
        });
        if (res.state !== 'ready') {
          setDispError(
            `Export dibatalkan agar file tidak terpotong: ${res.message || 'Gagal memuat halaman verifikasi.'}`,
          );
          return;
        }
        if (res.rows.length === 0) break;
        all.push(...res.rows);
        if (res.rows.length < 500) break;
        p += 1;
      }
      const q = dispSearch.trim().toLowerCase();
      const filtered = q
        ? all.filter((r) =>
            `${r.woNumber} ${r.installer} ${r.reportResult} ${r.note} ${r.dispatchName} ${r.customerName} ${r.contractor} ${r.area}`
              .toLowerCase()
              .includes(q),
          )
        : all;
      exportDispatchReportExcel(filtered);
    } finally {
      setDispExporting(false);
    }
  };

  const geoPoints = useMemo(
    () => extractEvidenceGeoPoints(dispEvidence, dispUrls),
    [dispEvidence, dispUrls],
  );

  // ---------- Tab 3: Rekap (Kontraktor & Area) ----------
  const [recapDateFrom, setRecapDateFrom] = useState(today);
  const [recapDateTo, setRecapDateTo] = useState(today);
  const [recapContractor, setRecapContractor] = useState('');
  const [recapArea, setRecapArea] = useState('');
  const [recapSearch, setRecapSearch] = useState('');
  const [recapAllWos, setRecapAllWos] = useState<WorkOrderRow[]>([]);
  const [recapInstallers, setRecapInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [recapDefaultQuota, setRecapDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [recapLoading, setRecapLoading] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [recapPage, setRecapPage] = useState(1);
  const [recapPageSize, setRecapPageSize] = useState(25);
  const [selectedRecap, setSelectedRecap] = useState<FlatRecapRow | null>(null);

  const loadRecapTab = useCallback(async () => {
    if (!isConfigured || isPreviewMode) return;
    setRecapLoading(true);
    setRecapError(null);
    const [wosRes, installersRes, settingsRes] = await Promise.all([
      fetchWorkOrdersPaginatedAll({
        dateFrom: recapDateFrom || undefined,
        dateTo: recapDateTo || undefined,
        contractor: recapContractor || undefined,
        area: recapArea || undefined,
        user,
      }),
      fetchInstallersDirectory(accessToken, user),
      fetchAppSettings(),
    ]);
    setRecapAllWos(wosRes.rows);
    setRecapInstallers(installersRes.installers);
    setRecapDefaultQuota(settingsRes.settings.defaultQuota);
    setRecapError(wosRes.error || installersRes.error || null);
    setRecapLoading(false);
  }, [accessToken, isConfigured, isPreviewMode, recapArea, recapContractor, recapDateFrom, recapDateTo, user]);

  useEffect(() => {
    if (activeTab === 'rekap') void loadRecapTab();
  }, [activeTab, loadRecapTab]);

  const recapOptions = useMemo(() => {
    const cs = new Set<string>();
    const as = new Set<string>();
    for (const wo of recapAllWos) {
      if (wo.contractor) cs.add(wo.contractor);
      if (wo.area) as.add(wo.area);
    }
    for (const inst of recapInstallers) {
      const label = inst.contractorName || inst.contractorId;
      if (label) cs.add(label);
    }
    if (recapContractor) cs.add(recapContractor);
    if (recapArea) as.add(recapArea);
    return {
      contractors: Array.from(cs).sort((a, b) => a.localeCompare(b, 'id')),
      areas: Array.from(as).sort((a, b) => a.localeCompare(b, 'id')),
    };
  }, [recapAllWos, recapArea, recapContractor, recapInstallers]);

  const recapRows = useMemo(() => {
    const built = buildFlatRecapRows(recapAllWos, {
      installers: recapInstallers,
      defaultQuota: recapDefaultQuota,
    });
    const q = recapSearch.trim().toLowerCase();
    return built.filter((r) => {
      if (recapContractor && r.contractor !== recapContractor) return false;
      if (recapArea && r.area !== recapArea) return false;
      if (q && !`${r.contractor} ${r.area}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [recapAllWos, recapArea, recapContractor, recapDefaultQuota, recapInstallers, recapSearch]);

  const selectedRecapWos = useMemo(() => {
    if (!selectedRecap) return [];
    return recapAllWos.filter((wo) => {
      const c = wo.contractor.trim() || 'Tanpa Kontraktor';
      const a = wo.area.trim() || 'Tanpa Area';
      return c === selectedRecap.contractor && a === selectedRecap.area;
    });
  }, [recapAllWos, selectedRecap]);

  // ---------- Tab 4: Riwayat (wo_events) ----------
  const [histQuery, setHistQuery] = useState('');
  const [histApplied, setHistApplied] = useState('');
  const [histMatches, setHistMatches] = useState<WorkOrderRow[]>([]);
  const [histTotal, setHistTotal] = useState(0);
  const [histPage, setHistPage] = useState(1);
  const [histSearching, setHistSearching] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [histSelectedWo, setHistSelectedWo] = useState<WorkOrderRow | null>(null);
  const [histEvents, setHistEvents] = useState<WoEventRecord[]>([]);
  const [histEventsState, setHistEventsState] = useState<'ready' | 'unconfigured' | 'table_missing' | 'error'>('ready');
  const [histEventsMessage, setHistEventsMessage] = useState<string | null>(null);
  const [histEventsLoading, setHistEventsLoading] = useState(false);

  const runHistorySearch = useCallback(async () => {
    if (isLeader || !isConfigured || isPreviewMode) return;
    setHistSearching(true);
    setHistError(null);
    const res = await searchWorkOrdersForHistory({
      query: histApplied,
      page: histPage,
      pageSize: 10,
    });
    setHistMatches(res.rows);
    setHistTotal(res.total);
    setHistError(res.error);
    setHistSearching(false);
  }, [histApplied, histPage, isConfigured, isLeader, isPreviewMode]);

  useEffect(() => {
    if (activeTab === 'riwayat' && !isLeader) void runHistorySearch();
  }, [activeTab, isLeader, runHistorySearch]);

  useEffect(() => {
    if (!histSelectedWo) return;
    let active = true;
    setHistEventsLoading(true);
    void fetchWoEvents(histSelectedWo.id).then((res) => {
      if (!active) return;
      const chronological = [...res.items].sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        return tb - ta;
      });
      setHistEvents(chronological);
      setHistEventsState(res.state);
      setHistEventsMessage(res.message);
      setHistEventsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [histSelectedWo]);

  // Escape handler for drawers & lightbox
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightbox) setLightbox(null);
      else if (selectedWo) setSelectedWo(null);
      else if (selectedDispatch) setSelectedDispatch(null);
      else if (selectedRecap) setSelectedRecap(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, selectedDispatch, selectedRecap, selectedWo]);

  const woContractorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of woRows) if (r.contractor) set.add(r.contractor);
    if (woContractor) set.add(woContractor);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [woContractor, woRows]);

  const woAreaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of woRows) if (r.area) set.add(r.area);
    if (woArea) set.add(woArea);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [woArea, woRows]);

  const switchTab = (tab: ReportTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url.pathname + url.search);
  };

  const recapStart = (recapPage - 1) * recapPageSize;
  const recapSlice = recapRows.slice(recapStart, recapStart + recapPageSize);

  const woStatusOptions = useMemo(
    () => [
      { value: '__UNASSIGNED__', label: 'Belum Assign' },
      { value: 'unassigned', label: 'Unassigned' },
      { value: 'assigned', label: 'Assigned' },
      { value: 'pending', label: 'Pending' },
      { value: 'on_progress', label: 'Proses' },
      { value: 'waiting_verification', label: 'Verifikasi' },
      { value: 'revision', label: 'Revisi' },
      { value: 'done', label: 'Done' },
      { value: 'cancelled', label: 'Cancelled' },
      { value: 'reschedule', label: 'Reschedule' },
    ],
    [],
  );

  const resetWoFilters = useCallback(() => {
    setWoDateFrom(today);
    setWoDateTo(today);
    setWoContractor('');
    setWoArea('');
    setWoStatus('SEMUA');
    setWoSearch('');
    setWoSearchApplied('');
    setWoPage(1);
  }, [today]);

  const woFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (woDateFrom !== today || woDateTo !== today) {
      list.push({
        id: 'wo-date',
        label: 'Jadwal',
        value: `${woDateFrom || '…'} s.d. ${woDateTo || '…'}`,
        onRemove: () => {
          setWoDateFrom(today);
          setWoDateTo(today);
          setWoPage(1);
        },
      });
    }
    if (woContractor) {
      list.push({
        id: 'wo-contractor',
        label: 'Kontraktor',
        value: woContractor,
        onRemove: () => {
          setWoContractor('');
          setWoPage(1);
        },
      });
    }
    if (woArea) {
      list.push({
        id: 'wo-area',
        label: 'Area',
        value: woArea,
        onRemove: () => {
          setWoArea('');
          setWoPage(1);
        },
      });
    }
    if (woStatus && woStatus !== 'SEMUA') {
      const label = woStatusOptions.find((o) => o.value === woStatus)?.label ?? woStatus;
      list.push({
        id: 'wo-status',
        label: 'Status',
        value: label,
        onRemove: () => {
          setWoStatus('SEMUA');
          setWoPage(1);
        },
      });
    }
    if (woSearchApplied.trim()) {
      list.push({
        id: 'wo-search',
        label: 'Cari',
        value: woSearchApplied.trim(),
        onRemove: () => {
          setWoSearch('');
          setWoSearchApplied('');
          setWoPage(1);
        },
      });
    }
    return list;
  }, [today, woArea, woContractor, woDateFrom, woDateTo, woSearchApplied, woStatus, woStatusOptions]);

  const woMobileActiveFilterCount = useMemo(() => {
    let count = 0;
    if (woDateFrom !== today || woDateTo !== today) count += 1;
    if (woContractor) count += 1;
    if (woArea) count += 1;
    if (woStatus && woStatus !== 'SEMUA') count += 1;
    return count;
  }, [today, woArea, woContractor, woDateFrom, woDateTo, woStatus]);

  return (
    <div className="space-y-4">
      {/* Tab Bar + Export Excel */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
        <div role="tablist" aria-label="Kategori Laporan" className="flex items-center gap-1.5 overflow-x-auto">
          {allowedTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => switchTab(tab.id)}
                className={`min-h-[44px] md:min-h-0 md:h-8 px-3.5 rounded-[10px] text-[13px] border whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-surface border-primary font-display font-semibold'
                    : 'bg-surface text-ink border-border hover:bg-hover font-medium'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'wo') void loadWoTab();
              else if (activeTab === 'dispatch') void loadDispatchTab();
              else if (activeTab === 'rekap') void loadRecapTab();
              else void runHistorySearch();
            }}
            className="min-h-[44px] md:min-h-0 md:h-8 px-3 border border-border bg-surface hover:bg-hover rounded-[10px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>

          {activeTab === 'wo' && (
            <button
              type="button"
              disabled={woExporting || woTotal === 0}
              onClick={() => void handleExportWo()}
              className="min-h-[44px] md:min-h-0 md:h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{woExporting ? 'Mengekspor...' : 'Export Excel'}</span>
            </button>
          )}
          {activeTab === 'dispatch' && (
            <button
              type="button"
              disabled={dispExporting || dispTotal === 0}
              onClick={() => void handleExportDispatch()}
              className="min-h-[44px] md:min-h-0 md:h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{dispExporting ? 'Mengekspor...' : 'Export Excel'}</span>
            </button>
          )}
          {activeTab === 'rekap' && (
            <button
              type="button"
              disabled={recapRows.length === 0}
              onClick={() => exportFlatRecapExcel(recapRows)}
              className="min-h-[44px] md:min-h-0 md:h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Export Excel</span>
            </button>
          )}
          {activeTab === 'riwayat' && (
            <button
              type="button"
              disabled={!histSelectedWo || histEvents.length === 0}
              onClick={() => {
                if (histSelectedWo) exportWoEventsExcel(histSelectedWo, histEvents);
              }}
              className="min-h-[44px] md:min-h-0 md:h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Export Excel</span>
            </button>
          )}
        </div>
      </div>

      {/* ---------- TAB WO ---------- */}
      {activeTab === 'wo' && !isLeader && (
        <div className="space-y-3">
          {woError && (
            <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[12px] text-[13px] text-status-cancel">
              {woError}
            </div>
          )}

          <section className="wo-table-shell neu-mobile-seamless">
            <ActiveFilterChipsBar
              title="Laporan Work Order"
              chips={woFilterChips}
              onResetAll={resetWoFilters}
              mobileSearch={{
                value: woSearch,
                placeholder: 'Cari WO, pelanggan, Customer ID, FAT/FDT...',
                onChange: setWoSearch,
                onSubmit: () => {
                  setWoSearchApplied(woSearch);
                  setWoPage(1);
                },
                activeFilterCount: woMobileActiveFilterCount,
                onOpenSheet: () => setWoMobileFilterOpen(true),
              }}
            />

            {/* Desktop table with column-header filters */}
            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead className="wo-table-thead border-b border-border text-[12px] text-ink-secondary">
                  <tr>
                    <th className="wo-table-cell">
                      <ColumnSearchPopover
                        label="WO"
                        value={woSearchApplied}
                        placeholder="Nomor WO / Customer ID..."
                        helperText="Mencari WO, pelanggan, Customer ID, FAT/FDT."
                        onApply={(val) => {
                          setWoSearch(val);
                          setWoSearchApplied(val);
                          setWoPage(1);
                        }}
                      />
                    </th>
                    <th className="wo-table-cell">
                      <ColumnSearchPopover
                        label="Pelanggan"
                        value={woSearchApplied}
                        placeholder="Nama pelanggan / Customer ID..."
                        helperText="Mencari WO, pelanggan, Customer ID, FAT/FDT."
                        onApply={(val) => {
                          setWoSearch(val);
                          setWoSearchApplied(val);
                          setWoPage(1);
                        }}
                      />
                    </th>
                    <th className="wo-table-cell">
                      <ColumnSelectDropdown
                        label="Kontraktor"
                        value={woContractor}
                        allLabel="Semua Kontraktor"
                        options={woContractorOptions.map((c) => ({ value: c, label: c }))}
                        onChange={(val) => {
                          setWoContractor(val);
                          setWoPage(1);
                        }}
                      />
                    </th>
                    <th className="wo-table-cell">
                      <ColumnSelectDropdown
                        label="Area"
                        value={woArea}
                        allLabel="Semua Area"
                        options={woAreaOptions.map((a) => ({ value: a, label: a }))}
                        onChange={(val) => {
                          setWoArea(val);
                          setWoPage(1);
                        }}
                      />
                    </th>
                    <th className="wo-table-cell">
                      <ColumnDateSortPopover
                        label="Jadwal / Slot"
                        dateFrom={woDateFrom}
                        dateTo={woDateTo}
                        onDateFromChange={(val) => {
                          setWoDateFrom(val);
                          setWoPage(1);
                        }}
                        onDateToChange={(val) => {
                          setWoDateTo(val);
                          setWoPage(1);
                        }}
                        align="left"
                      />
                    </th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Installer</th>
                    <th className="wo-table-cell">
                      <ColumnSelectDropdown
                        label="Status"
                        value={woStatus}
                        allLabel="Semua Status"
                        allValue="SEMUA"
                        options={woStatusOptions}
                        onChange={(val) => {
                          setWoStatus(val);
                          setWoPage(1);
                        }}
                        align="right"
                      />
                    </th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Kategori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {woLoading ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[13px] text-ink-secondary">
                        Memuat laporan WO...
                      </td>
                    </tr>
                  ) : woRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[13px] text-ink-secondary">
                        Tidak ada Work Order pada rentang tanggal dan filter ini.
                      </td>
                    </tr>
                  ) : (
                    woRows.map((row) => {
                      const isSelected = selectedWo?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedWo(row)}
                          className={`wo-table-row cursor-pointer ${isSelected ? 'wo-table-row-selected' : ''}`}
                        >
                          <td className="wo-table-cell font-code font-medium text-primary whitespace-nowrap">
                            {row.ticketCode}
                          </td>
                          <td className="wo-table-cell whitespace-nowrap">
                            <p className="text-[13px] font-medium text-ink leading-tight">
                              {row.customerName || '—'}
                            </p>
                            <p className="font-code text-[11px] text-ink-muted tabular-nums leading-tight mt-0.5">
                              {row.customerId || '—'}
                            </p>
                          </td>
                          <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                            {row.contractor || '—'}
                          </td>
                          <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                            {row.area || '—'}
                          </td>
                          <td className="wo-table-cell tabular-nums text-ink whitespace-nowrap">
                            {formatDateWIB(row.scheduledAt)} · {row.slotTime || '—'}
                          </td>
                          <td className="wo-table-cell text-ink whitespace-nowrap">
                            {row.installer || '—'}
                          </td>
                          <td className="wo-table-cell whitespace-nowrap">
                            <StatusText status={row.status} />
                          </td>
                          <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                            {row.serviceType || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile expandable cards */}
            <div className={`${TABLE_MOBILE_BLOCK} py-3 px-0.5 neu-card-list`}>
              {woLoading ? (
                <div className="py-8 text-center text-[13px] text-ink-secondary">
                  Memuat laporan WO...
                </div>
              ) : woRows.length === 0 ? (
                <div className="py-8 text-center text-[13px] text-ink-secondary">
                  Tidak ada Work Order pada rentang tanggal dan filter ini.
                </div>
              ) : (
                woRows.map((row) => (
                  <WorkOrderMobileCard
                    key={row.id}
                    ticketCode={row.ticketCode}
                    status={row.status}
                    customerName={row.customerName}
                    customerId={row.customerId}
                    slotTime={row.slotTime}
                    area={row.area}
                    selected={selectedWo?.id === row.id}
                    expanded={expandedWoId === row.id}
                    onToggleExpand={() =>
                      setExpandedWoId((prev) => (prev === row.id ? null : row.id))
                    }
                    address={row.address}
                    fdtCode={row.fdtCode}
                    fatCode={row.fatCode}
                    category={row.serviceType}
                    contractor={row.contractor}
                    installer={row.installer}
                    phone={row.phone1}
                    primaryAction={{
                      label: `Lihat Detail ${row.ticketCode || row.id}`,
                      ariaLabel: `Lihat Detail WO ${row.ticketCode || row.id}`,
                      title: 'Lihat Detail',
                      onClick: () => setSelectedWo(row),
                    }}
                    extraDetailFields={[
                      {
                        label: 'Jadwal',
                        value: formatDateWIB(row.scheduledAt),
                        mono: true,
                      },
                    ]}
                  />
                ))
              )}
            </div>

            <PaginationBar
              page={woPage}
              pageSize={woPageSize}
              total={woTotal}
              loading={woLoading}
              onPageChange={setWoPage}
              onPageSizeChange={(s) => {
                setWoPageSize(s);
                setWoPage(1);
              }}
            />
          </section>

          <MobileFilterSheet
            open={woMobileFilterOpen}
            title="Filter Laporan WO"
            onClose={() => setWoMobileFilterOpen(false)}
            onReset={resetWoFilters}
          >
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Dari Tanggal (WIB)
              </label>
              <input
                type="date"
                value={woDateFrom}
                onChange={(e) => {
                  setWoDateFrom(e.target.value);
                  setWoPage(1);
                }}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Sampai Tanggal (WIB)
              </label>
              <input
                type="date"
                value={woDateTo}
                onChange={(e) => {
                  setWoDateTo(e.target.value);
                  setWoPage(1);
                }}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Kontraktor
              </label>
              <select
                value={woContractor}
                onChange={(e) => {
                  setWoContractor(e.target.value);
                  setWoPage(1);
                }}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
              >
                <option value="">Semua Kontraktor</option>
                {woContractorOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Area
              </label>
              <select
                value={woArea}
                onChange={(e) => {
                  setWoArea(e.target.value);
                  setWoPage(1);
                }}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
              >
                <option value="">Semua Area</option>
                {woAreaOptions.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Status
              </label>
              <select
                value={woStatus}
                onChange={(e) => {
                  setWoStatus(e.target.value);
                  setWoPage(1);
                }}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
              >
                <option value="SEMUA">Semua Status</option>
                {woStatusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </MobileFilterSheet>
        </div>
      )}

      {/* ---------- TAB DISPATCH ---------- */}
      {activeTab === 'dispatch' && !isLeader && (
        <div className="space-y-3">
          <div className="bg-white border border-border rounded-[6px] p-2.5 flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Dari tanggal verifikasi"
              value={dispDateFrom}
              onChange={(e) => {
                setDispDateFrom(e.target.value);
                setDispPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
            <span className="text-[12px] text-ink-secondary">s.d.</span>
            <input
              type="date"
              aria-label="Sampai tanggal verifikasi"
              value={dispDateTo}
              onChange={(e) => {
                setDispDateTo(e.target.value);
                setDispPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
            <select
              aria-label="Filter keputusan"
              value={dispDecision}
              onChange={(e) => {
                setDispDecision(e.target.value as 'all' | VerificationDecision);
                setDispPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            >
              <option value="all">Semua Keputusan</option>
              <option value="approve">Approve</option>
              <option value="revision">Revisi</option>
            </select>
            <div className="mj-search-morph mj-search-morph-wrap relative flex-1 min-w-[180px]">
              <Search className="mj-search-morph-icon w-3.5 h-3.5 text-ink-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
              <input
                type="text"
                value={dispSearch}
                onChange={(e) => setDispSearch(e.target.value)}
                placeholder="Cari WO, installer, catatan, dispatcher..."
                className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-secondary/70"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setDispDateFrom(today);
                setDispDateTo(today);
                setDispDecision('all');
                setDispSearch('');
                setDispPage(1);
              }}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink cursor-pointer"
            >
              Reset
            </button>
          </div>

          {dispError && (
            <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[6px] text-[13px] text-status-cancel">
              {dispError}
            </div>
          )}

          <section className="wo-table-shell neu-mobile-seamless">
            <div className={`${TABLE_MOBILE_BLOCK} py-1 neu-card-list`}>
              {dispLoading ? (
                <div className="neu-card py-8 text-center text-[13px] text-ink-secondary">
                  Memuat laporan dispatch...
                </div>
              ) : filteredDispRows.length === 0 ? (
                <div className="neu-card py-8 text-center text-[13px] text-ink-secondary px-4">
                  Tidak ada catatan verifikasi pada filter ini.
                </div>
              ) : (
                filteredDispRows.map((row) => {
                  const isSelected = selectedDispatch?.verificationId === row.verificationId;
                  return (
                    <article
                      key={row.verificationId}
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => setSelectedDispatch(row)}
                      className={`neu-card neu-card-interactive space-y-3 ${isSelected ? 'neu-card-selected' : ''}`}
                    >
                      <div className="neu-card-header">
                        <div className="min-w-0">
                          <div className="font-code text-[13.5px] font-bold text-primary dark:text-[#C4B5FD] tabular-nums truncate">
                            {row.woNumber}
                          </div>
                          <div className="text-[11.5px] text-ink-secondary tabular-nums truncate">
                            {formatDateTimeWIB(row.verifiedAt)}
                          </div>
                        </div>
                        <div className="neu-inset-badge">
                          <StatusText status={row.decision === 'approve' ? 'approve' : 'revision'} />
                        </div>
                      </div>
                      <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Installer</div>
                          <div className="mt-0.5 font-semibold text-ink truncate">{row.installer}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Hasil</div>
                          <div className="mt-0.5 font-semibold text-ink truncate">{row.reportResult}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Dispatcher</div>
                          <div className="mt-0.5 font-semibold text-ink truncate">{row.dispatchName}</div>
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <MobileCardDetails>
                          <MobileDetailRow label="Catatan" value={row.note || '—'} />
                        </MobileCardDetails>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDispatch(row);
                        }}
                        className="w-full min-h-[40px] px-3 rounded-[8px] border border-border bg-secondary/60 hover:bg-hover text-[12px] font-semibold text-ink cursor-pointer"
                      >
                        Lihat Detail
                      </button>
                    </article>
                  );
                })
              )}
            </div>
            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead className="wo-table-thead border-b border-border text-[12px] text-ink-secondary">
                  <tr>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Waktu</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">WO</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Installer</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Hasil</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Keputusan</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Catatan</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Dispatcher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dispLoading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[13px] text-ink-secondary">
                        Memuat laporan dispatch...
                      </td>
                    </tr>
                  ) : filteredDispRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[13px] text-ink-secondary">
                        Tidak ada catatan verifikasi pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredDispRows.map((row) => {
                      const isSelected = selectedDispatch?.verificationId === row.verificationId;
                      return (
                        <tr
                          key={row.verificationId}
                          onClick={() => setSelectedDispatch(row)}
                          className={`wo-table-row cursor-pointer ${isSelected ? 'wo-table-row-selected' : ''}`}
                        >
                          <td className="wo-table-cell tabular-nums text-ink-secondary whitespace-nowrap">
                            {formatDateTimeWIB(row.verifiedAt)}
                          </td>
                          <td className="wo-table-cell font-code font-medium text-primary whitespace-nowrap">
                            {row.woNumber}
                          </td>
                          <td className="wo-table-cell text-ink whitespace-nowrap">
                            {row.installer}
                          </td>
                          <td className="wo-table-cell text-ink whitespace-nowrap">
                            {row.reportResult}
                          </td>
                          <td className="wo-table-cell whitespace-nowrap">
                            <StatusText status={row.decision === 'approve' ? 'approve' : 'revision'} />
                          </td>
                          <td className="wo-table-cell max-w-[220px] truncate text-ink-secondary" title={row.note}>
                            {row.note || '—'}
                          </td>
                          <td className="wo-table-cell text-ink whitespace-nowrap">
                            {row.dispatchName}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={dispPage}
              pageSize={dispPageSize}
              total={dispTotal}
              loading={dispLoading}
              onPageChange={setDispPage}
              onPageSizeChange={(s) => {
                setDispPageSize(s);
                setDispPage(1);
              }}
            />
          </section>
        </div>
      )}

      {/* ---------- TAB REKAP ---------- */}
      {activeTab === 'rekap' && (
        <div className="space-y-3">
          <div className="bg-white border border-border rounded-[6px] p-2.5 flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Dari tanggal rekap"
              value={recapDateFrom}
              onChange={(e) => {
                setRecapDateFrom(e.target.value);
                setRecapPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
            <span className="text-[12px] text-ink-secondary">s.d.</span>
            <input
              type="date"
              aria-label="Sampai tanggal rekap"
              value={recapDateTo}
              onChange={(e) => {
                setRecapDateTo(e.target.value);
                setRecapPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
            />
            <select
              aria-label="Filter kontraktor rekap"
              value={recapContractor}
              onChange={(e) => {
                setRecapContractor(e.target.value);
                setRecapPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            >
              <option value="">Semua Kontraktor</option>
              {recapOptions.contractors.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filter area rekap"
              value={recapArea}
              onChange={(e) => {
                setRecapArea(e.target.value);
                setRecapPage(1);
              }}
              className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            >
              <option value="">Semua Area</option>
              {recapOptions.areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <div className="mj-search-morph mj-search-morph-wrap relative flex-1 min-w-[160px]">
              <Search className="mj-search-morph-icon w-3.5 h-3.5 text-ink-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
              <input
                type="text"
                value={recapSearch}
                onChange={(e) => {
                  setRecapSearch(e.target.value);
                  setRecapPage(1);
                }}
                placeholder="Cari kontraktor atau area..."
                className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-secondary/70"
              />
            </div>
          </div>

          {recapError && (
            <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[6px] text-[13px] text-status-cancel">
              {recapError}
            </div>
          )}

          <section className="wo-table-shell neu-mobile-seamless">
            <div className={`${TABLE_MOBILE_BLOCK} py-1 neu-card-list`}>
              {recapLoading ? (
                <div className="neu-card py-8 text-center text-[13px] text-ink-secondary">
                  Menghitung rekap per kontraktor dan area...
                </div>
              ) : recapSlice.length === 0 ? (
                <div className="neu-card py-8 text-center text-[13px] text-ink-secondary px-4">
                  Belum ada data Work Order pada rentang tanggal ini.
                </div>
              ) : (
                recapSlice.map((row) => {
                  const isSelected = selectedRecap?.key === row.key;
                  return (
                    <article
                      key={row.key}
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => setSelectedRecap(row)}
                      className={`neu-card neu-card-interactive space-y-3 ${isSelected ? 'neu-card-selected' : ''}`}
                    >
                      <div className="neu-card-header">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold text-ink truncate">{row.contractor}</div>
                          <div className="text-[11.5px] text-ink-secondary truncate">{row.area}</div>
                        </div>
                        <span className="neu-inset-badge text-[11px] font-bold tabular-nums text-ink">
                          {row.completionPct}% Selesai
                        </span>
                      </div>
                      <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Total</div>
                          <div className="mt-0.5 font-bold text-ink tabular-nums">{row.total}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Done</div>
                          <div className="mt-0.5 font-bold text-status-done tabular-nums">{row.done}</div>
                        </div>
                        <div className="neu-summary-cell">
                          <div className="text-[10.5px] text-ink-muted truncate">Overdue</div>
                          <div className={`mt-0.5 font-bold tabular-nums ${row.overdue > 0 ? 'text-status-cancel' : 'text-ink-secondary'}`}>
                            {row.overdue}
                          </div>
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <MobileCardDetails>
                          <MobileDetailRow label="Installer Aktif" value={<span className="tabular-nums">{row.activeInstallers}</span>} />
                          <MobileDetailRow label="Kapasitas/Hari" value={<span className="tabular-nums">{row.totalDailyQuota}</span>} />
                          <MobileDetailRow label="Belum Assign" value={<span className="text-status-pending tabular-nums">{row.belumAssign}</span>} />
                          <MobileDetailRow label="Menunggu" value={<span className="tabular-nums">{row.menunggu}</span>} />
                          <MobileDetailRow label="Proses" value={<span className="text-status-info tabular-nums">{row.proses}</span>} />
                          <MobileDetailRow label="Verifikasi" value={<span className="text-status-pending tabular-nums">{row.verifikasi}</span>} />
                          <MobileDetailRow label="Batal" value={<span className="tabular-nums">{row.cancelled}</span>} />
                        </MobileCardDetails>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRecap(row);
                        }}
                        className="w-full min-h-[40px] px-3 rounded-[8px] border border-border bg-secondary/60 hover:bg-hover text-[12px] font-semibold text-ink cursor-pointer"
                      >
                        Lihat Rincian
                      </button>
                    </article>
                  );
                })
              )}
            </div>
            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead className="wo-table-thead border-b border-border text-[12px] text-ink-secondary">
                  <tr>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Kontraktor</th>
                    <th className="wo-table-cell font-semibold whitespace-nowrap">Area</th>
                    <th
                      className="wo-table-cell font-semibold text-right whitespace-nowrap"
                      title="Total installer aktif milik kontraktor"
                    >
                      Installer Aktif
                    </th>
                    <th
                      className="wo-table-cell font-semibold text-right whitespace-nowrap"
                      title="Total kuota harian seluruh installer aktif milik kontraktor"
                    >
                      Kapasitas/Hari
                    </th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Total</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Belum Assign</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Menunggu</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Proses</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Verifikasi</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Done</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Overdue</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Batal</th>
                    <th className="wo-table-cell font-semibold text-right whitespace-nowrap">% Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recapLoading ? (
                    <tr>
                      <td colSpan={13} className="py-8 text-center text-[13px] text-ink-secondary">
                        Menghitung rekap per kontraktor dan area...
                      </td>
                    </tr>
                  ) : recapSlice.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-8 text-center text-[13px] text-ink-secondary">
                        Belum ada data Work Order pada rentang tanggal ini.
                      </td>
                    </tr>
                  ) : (
                    recapSlice.map((row) => {
                      const isSelected = selectedRecap?.key === row.key;
                      return (
                        <tr
                          key={row.key}
                          onClick={() => setSelectedRecap(row)}
                          className={`wo-table-row cursor-pointer ${isSelected ? 'wo-table-row-selected' : ''}`}
                        >
                          <td className="wo-table-cell font-semibold text-ink whitespace-nowrap">
                            {row.contractor}
                          </td>
                          <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                            {row.area}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink-secondary">
                            {row.activeInstallers}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink-secondary">
                            {row.totalDailyQuota}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink">
                            {row.total}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-status-pending">
                            {row.belumAssign}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink-secondary">
                            {row.menunggu}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-status-info">
                            {row.proses}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-status-pending">
                            {row.verifikasi}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums font-semibold text-status-done">
                            {row.done}
                          </td>
                          <td className={`wo-table-cell text-right tabular-nums ${row.overdue > 0 ? 'font-semibold text-status-cancel' : 'text-ink-secondary'}`}>
                            {row.overdue}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink-secondary">
                            {row.cancelled}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums text-ink">
                            {row.completionPct}%
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={recapPage}
              pageSize={recapPageSize}
              total={recapRows.length}
              loading={recapLoading}
              onPageChange={setRecapPage}
              onPageSizeChange={(s) => {
                setRecapPageSize(s);
                setRecapPage(1);
              }}
            />
          </section>
        </div>
      )}

      {/* ---------- TAB RIWAYAT (wo_events) ---------- */}
      {activeTab === 'riwayat' && !isLeader && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setHistApplied(histQuery);
              setHistPage(1);
            }}
            className="bg-white border border-border rounded-[6px] p-2.5 flex items-center gap-2"
          >
            <div className="mj-search-morph mj-search-morph-wrap relative flex-1">
              <Search className="mj-search-morph-icon w-3.5 h-3.5 text-ink-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
              <input
                type="text"
                value={histQuery}
                onChange={(e) => setHistQuery(e.target.value)}
                placeholder="Cari nomor WO, nama pelanggan, kode FAT/FDT..."
                className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-secondary/70"
              />
            </div>
            <button
              type="submit"
              className="h-8 px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              Cari WO
            </button>
          </form>

          {histError && (
            <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[6px] text-[13px] text-status-cancel">
              {histError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <section className="lg:col-span-5 wo-table-shell">
              <div className="px-4 py-2.5 bg-secondary border-b border-border text-[12px] font-semibold text-ink-secondary">
                Pilih Work Order
              </div>
              <div className="divide-y divide-border">
                {histSearching ? (
                  <div className="py-8 text-center text-[13px] text-ink-secondary">
                    Mencari Work Order...
                  </div>
                ) : histMatches.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-ink-secondary">
                    Tidak ada WO yang cocok.
                  </div>
                ) : (
                  histMatches.map((wo) => {
                    const selected = histSelectedWo?.id === wo.id;
                    return (
                      <button
                        key={wo.id}
                        type="button"
                        onClick={() => setHistSelectedWo(wo)}
                        className={`w-full min-h-[44px] text-left px-4 py-2.5 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                          selected
                            ? 'bg-selected shadow-[inset_3px_0_0_0_var(--color-primary)]'
                            : 'bg-surface hover:bg-hover'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-code text-[13px] font-medium text-primary truncate">
                            {wo.ticketCode}
                          </p>
                          <p className="text-[12px] text-ink truncate">
                            {wo.customerName || '—'} · {wo.contractor || '—'}
                          </p>
                          <p className="font-code text-[11px] text-ink-muted tabular-nums truncate">
                            {wo.customerId || '—'}
                          </p>
                        </div>
                        <StatusText status={wo.status} />
                      </button>
                    );
                  })
                )}
              </div>
              <PaginationBar
                page={histPage}
                pageSize={10}
                total={histTotal}
                loading={histSearching}
                onPageChange={setHistPage}
              />
            </section>

            <section className="lg:col-span-7 wo-table-shell">
              <div className="px-4 py-2.5 bg-secondary border-b border-border flex items-center justify-between gap-2">
                <h3 className="font-display text-[14px] font-semibold text-ink">
                  {histSelectedWo ? (
                    <>
                      Timeline <span className="font-code text-primary">{histSelectedWo.ticketCode}</span>
                    </>
                  ) : (
                    'Riwayat Progress WO'
                  )}
                </h3>
                {histSelectedWo && (
                  <span className="text-[12px] text-ink-secondary tabular-nums">
                    {formatDateWIB(histSelectedWo.scheduledAt)} · {histSelectedWo.area || '—'}
                  </span>
                )}
              </div>

              {!histSelectedWo ? (
                <div className="py-12 px-4 text-center text-[13px] text-ink-secondary">
                  Pilih salah satu Work Order di sebelah kiri untuk melihat timeline teks dari wo_events.
                </div>
              ) : histEventsLoading ? (
                <div className="py-10 px-4 text-center text-[13px] text-ink-secondary">
                  Memuat riwayat progress...
                </div>
              ) : histEventsState !== 'ready' ? (
                <div className="py-8 px-4 text-center text-[13px] text-status-cancel">
                  {histEventsMessage}
                </div>
              ) : histEvents.length === 0 ? (
                <div className="py-10 px-4 text-center text-[13px] text-ink-secondary">
                  Belum ada catatan event pada tabel wo_events untuk Work Order ini.
                </div>
              ) : (
                <ol className="divide-y divide-border">
                  {histEvents.map((ev) => (
                    <li key={ev.id} className="px-4 py-3 text-[13px]">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-bold text-ink">{ev.eventType}</span>
                        <span className="text-[12px] text-ink-secondary tabular-nums">
                          {formatDateTimeWIB(ev.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-ink-secondary">
                        {ev.actorName || 'Sistem'}
                        {ev.actorRole ? ` · ${ev.actorRole}` : ''}
                      </p>
                      {ev.description && (
                        <p className="mt-1 text-ink whitespace-pre-wrap break-words">
                          {ev.description}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ---------- PANEL SAMPING: Detail WO ---------- */}
      {selectedWo && (
        <div className="fixed inset-0 z-drawer flex justify-end">
          <div className="fixed inset-0 bg-ink/35" onClick={() => setSelectedWo(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Detail ${selectedWo.ticketCode}`}
            className="relative z-10 w-full max-w-[540px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-[15px] font-semibold text-ink truncate">
                Detail Work Order
              </h3>
              <button
                type="button"
                onClick={() => setSelectedWo(null)}
                aria-label="Tutup panel"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div ref={setWoDetailScrollRoot} className="flex-1 overflow-y-auto p-4 space-y-4">
              <section className="border border-border rounded-[12px] bg-surface p-4 space-y-3">
                <div className="space-y-1.5 min-w-0">
                  <div>
                    <StatusText status={selectedWo.status} size="default" />
                  </div>
                  <p className="font-code text-[20px] sm:text-[22px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
                    {selectedWo.ticketCode}
                  </p>
                  {(selectedWo.contractor || selectedWo.area) && (
                    <p className="text-[12.5px] font-medium text-ink-secondary">
                      {[selectedWo.contractor, selectedWo.area].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <dl className="divide-y divide-border border-t border-border pt-1 text-[13px]">
                {[
                  { label: 'Pelanggan', value: selectedWo.customerName || '—' },
                  { label: 'Customer ID', value: selectedWo.customerId || '—', code: true },
                  { label: 'Telepon', value: selectedWo.phone1 || '—', mono: true },
                  { label: 'Alamat', value: selectedWo.address || '—' },
                  { label: 'Kontraktor', value: selectedWo.contractor || '—' },
                  { label: 'Area', value: selectedWo.area || '—' },
                  { label: 'Jadwal / Slot', value: `${formatDateWIB(selectedWo.scheduledAt)} · ${selectedWo.slotTime || '—'}`, mono: true },
                  { label: 'Installer', value: selectedWo.installer || '—' },
                  { label: 'Kategori', value: selectedWo.serviceType || '—' },
                  { label: 'Kode FDT', value: selectedWo.fdtCode || '—', code: true },
                  { label: 'Kode FAT', value: selectedWo.fatCode || '—', code: true },
                ].map((f) => (
                  <div key={f.label} className="px-3 py-2 flex gap-3">
                    <dt className="w-28 shrink-0 text-ink-secondary">{f.label}</dt>
                    <dd
                      className={`text-ink min-w-0 break-words ${
                        f.code ? 'font-code' : f.mono ? 'tabular-nums' : ''
                      }`}
                    >
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
              </section>

              <TicketReportsSection
                orderId={selectedWo.id}
                scrollRoot={woDetailScrollRoot}
                woStatus={selectedWo.status}
                defaultInstallerName={selectedWo.installer || undefined}
              />

              {!isLeader && (
                <GlowButton
                  type="button"
                  isLightSurface
                  outerGlowColor="#9D5CFF"
                  onClick={() => {
                    const target = selectedWo;
                    setSelectedWo(null);
                    setHistSelectedWo(target);
                    switchTab('riwayat');
                  }}
                  className="w-full h-9 border border-primary bg-white hover:bg-selected text-primary rounded-[6px] text-[13px] font-bold inline-flex items-center justify-center cursor-pointer"
                >
                  Lihat Riwayat Progress (wo_events)
                </GlowButton>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ---------- PANEL SAMPING: Detail Dispatch ---------- */}
      {selectedDispatch && (
        <div className="fixed inset-0 z-drawer flex justify-end">
          <div className="fixed inset-0 bg-ink/35" onClick={() => setSelectedDispatch(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Detail verifikasi ${selectedDispatch.woNumber}`}
            className="relative z-10 w-full max-w-[540px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-[15px] font-semibold text-ink truncate">
                Detail Verifikasi
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDispatch(null)}
                aria-label="Tutup detail verifikasi"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <section className="border border-border rounded-[12px] bg-surface p-4 space-y-3">
                <div className="space-y-1.5 min-w-0">
                  <div>
                    <StatusText
                      status={selectedDispatch.decision === 'approve' ? 'approve' : 'revision'}
                      size="default"
                    />
                  </div>
                  <p className="font-code text-[20px] sm:text-[22px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
                    {selectedDispatch.woNumber}
                  </p>
                  {(selectedDispatch.contractor || selectedDispatch.area) && (
                    <p className="text-[12.5px] font-medium text-ink-secondary">
                      {[selectedDispatch.contractor, selectedDispatch.area].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <dl className="divide-y divide-border border-t border-border pt-1 text-[13px]">
                {[
                  { label: 'Waktu Verifikasi', value: formatDateTimeWIB(selectedDispatch.verifiedAt), mono: true },
                  { label: 'Dispatcher', value: selectedDispatch.dispatchName },
                  { label: 'Hasil Laporan', value: selectedDispatch.reportResult },
                  { label: 'Installer', value: selectedDispatch.installer },
                  { label: 'Pelanggan', value: selectedDispatch.customerName },
                  { label: 'Kontraktor / Area', value: `${selectedDispatch.contractor} · ${selectedDispatch.area}` },
                  { label: 'Catatan Dispatch', value: selectedDispatch.note || '—' },
                  { label: 'Catatan Laporan', value: selectedDispatch.reportNote || '—' },
                ].map((f) => (
                  <div key={f.label} className="px-3 py-2 flex gap-3">
                    <dt className="w-32 shrink-0 text-ink-secondary">{f.label}</dt>
                    <dd className={`text-ink min-w-0 break-words whitespace-pre-wrap ${f.mono ? 'tabular-nums' : ''}`}>
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
              </section>

              {selectedDispatch.checklist && (
                <div className="border border-border rounded-[6px] p-3 space-y-2">
                  <h4 className="font-display text-[13px] font-semibold text-ink">Checklist QC</h4>
                  <ul className="space-y-1 text-[12px]">
                    {QC_CHECKLIST_ITEMS.map((item) => {
                      const ok = Boolean(selectedDispatch.checklist?.[item.key]);
                      return (
                        <li key={item.key} className="flex items-center justify-between gap-2">
                          <span className="text-ink">{item.label}</span>
                          <span className={`font-bold shrink-0 ${ok ? 'text-status-done' : 'text-ink-secondary'}`}>
                            {ok ? 'OK' : 'Belum'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="font-display text-[13px] font-semibold text-ink">Foto Bukti</h4>
                {dispPhotosLoading ? (
                  <div className="py-6 text-center text-[12px] text-ink-secondary">Memuat foto bukti...</div>
                ) : dispEvidence.length === 0 ? (
                  <div className="border border-border bg-background rounded-[6px] px-3 py-5 text-center text-[12px] text-ink-secondary">
                    Belum ada foto bukti tersimpan.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {dispEvidence.map((ev) => {
                      const url = dispUrls[ev.id] ?? null;
                      const broken = !url || brokenIds.has(ev.id);
                      const label = getEvidenceSlotDisplayLabel(ev.slot);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          disabled={broken}
                          onClick={() => {
                            if (!broken && url) {
                              setLightbox({
                                url,
                                title: `${label} · ${selectedDispatch.woNumber}`,
                                subtitle: `${formatCoords(ev.lat, ev.lng)} · ${formatAccuracy(ev.accuracyM)} · ${formatDateTimeWIB(ev.createdAt)}`,
                              });
                            }
                          }}
                          className="text-left border border-border rounded-[6px] overflow-hidden bg-white cursor-pointer disabled:cursor-default"
                        >
                          <div className="aspect-[4/3] bg-background flex items-center justify-center overflow-hidden">
                            {broken ? (
                              <ImageOff className="w-5 h-5 text-ink-secondary" strokeWidth={1.5} />
                            ) : (
                              <img
                                src={url}
                                alt={label}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(ev.id);
                                    return next;
                                  })
                                }
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="px-2.5 py-1.5 text-[11px]">
                            <p className="font-bold text-ink truncate">{label}</p>
                            <p className="text-ink-secondary tabular-nums truncate">{formatDateTimeWIB(ev.createdAt)}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {geoPoints.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-display text-[13px] font-semibold text-ink">Peta Bukti</h4>
                  <EvidenceLeafletMap points={geoPoints} />
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ---------- PANEL SAMPING: Detail Rekap Kontraktor/Area ---------- */}
      {selectedRecap && (
        <div className="fixed inset-0 z-drawer flex justify-end">
          <div className="fixed inset-0 bg-ink/35" onClick={() => setSelectedRecap(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Detail ${selectedRecap.contractor} ${selectedRecap.area}`}
            className="relative z-10 w-full max-w-[480px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display text-[14px] font-semibold text-ink truncate">
                  {selectedRecap.contractor}
                </h3>
                <p className="text-[12px] text-ink-secondary truncate">{selectedRecap.area}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecap(null)}
                aria-label="Tutup panel rekap"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-border">
              {selectedRecapWos.slice(0, 100).map((wo) => (
                <div key={wo.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                  <div className="min-w-0">
                    <p className="font-code font-medium text-primary truncate">{wo.ticketCode}</p>
                    <p className="text-[12px] text-ink-secondary truncate">
                      {wo.customerName || '—'} · {wo.installer || 'Belum assign'}
                    </p>
                  </div>
                  <StatusText status={wo.status} />
                </div>
              ))}
              {selectedRecapWos.length > 100 && (
                <div className="px-4 py-2.5 text-[12px] text-ink-secondary">
                  Menampilkan 100 dari {selectedRecapWos.length} WO. Gunakan tab WO atau export Excel untuk melihat seluruh baris.
                </div>
              )}
              {!isLeader && onNavigate && (
                <div className="p-4">
                  <GlowButton
                    type="button"
                    isLightSurface
                    outerGlowColor="#9D5CFF"
                    onClick={() => {
                      const path = `/tiket-wo?date=${encodeURIComponent(recapDateFrom)}&contractor=${encodeURIComponent(selectedRecap.contractor)}`;
                      setSelectedRecap(null);
                      onNavigate(path);
                    }}
                    className="w-full h-9 border border-primary bg-white hover:bg-selected text-primary rounded-[6px] text-[13px] font-bold inline-flex items-center justify-center cursor-pointer"
                  >
                    Buka Daftar Tiket WO
                  </GlowButton>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto"
          className="fixed inset-0 z-lightbox bg-ink/85 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-4xl w-full bg-white rounded-[6px] overflow-hidden border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-[13px] font-semibold text-ink truncate">{lightbox.title}</p>
                <p className="text-[11px] text-ink-secondary tabular-nums truncate">{lightbox.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightbox.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tab Baru</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Tutup pratinjau"
                  className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <div className="bg-ink flex items-center justify-center max-h-[75dvh] overflow-hidden">
              <img
                src={lightbox.url}
                alt={lightbox.title}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
