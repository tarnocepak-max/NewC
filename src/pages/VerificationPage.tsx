import {
  TABLE_DESKTOP_BLOCK,
  TABLE_DESKTOP_FLEX,
  TABLE_MOBILE_BLOCK,
  TABLE_WRAPPER_GAP,
} from '../lib/tableBreakpoint';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSingleExpanded } from '../hooks/useSingleExpanded';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Camera,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Filter,
  ImageOff,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { EvidenceLeafletMap } from '../components/EvidenceLeafletMap';
import { RescheduleModal } from '../components/RescheduleModal';
import { MobileFilterSheet } from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { PaginationBar } from '../components/PaginationBar';
import { FloatingTopBar, TopBarButton } from '../components/FloatingTopBar';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import {
  CollapsibleCardSection,
  TicketDetailHeader,
  TicketReportsSection,
  TicketSummaryCard,
} from '../components/ticket/TicketDetailParts';
import { WoCustomerLocationCards } from '../components/installer/detail/WoCustomerLocationCards';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  GLOW_TOUCH_ON_LIGHT,
  GLOW_WHITE_COLOR,
  GlowButton,
  LiquidSubmitButton,
  type LiquidSubmitVariant,
  prefersReducedMotion,
  resolveStatusBadge,
} from '../components/ui';
import {
  formatDateTimeWIB,
  formatDateWIB,
  extractIsoDateWIB,
  getMsUntilNextMidnightWIB,
} from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { SCHEMA_MAPPING } from '../lib/schema';
import { useRealtimeTables } from '../lib/useRealtimeTables';
import {
  buildWorkOrderSummary,
  copyTextToClipboard,
  fetchWorkOrderFilterOptions,
} from '../lib/workOrders';
import { hasWorkOrderProgress } from '../lib/workOrderProgress';
import {
  DISPATCH_OUTCOME_LABELS,
  isRescheduleBlockedStatus,
  normalizeDispatchOutcome,
  normalizeWoStatusFilter,
  type DispatchOutcome,
} from '../lib/woStatus';
import { DispatchOutcomeDropdown } from '../components/verification/DispatchOutcomeDropdown';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import {
  DEFAULT_QC_CHECKLIST,
  EMPTY_VERIFICATION_SUMMARY_COUNTS,
  QC_CHECKLIST_ITEMS,
  emitVerificationRefresh,
  extractEvidenceGeoPoints,
  fetchVerificationQueue,
  fetchVerificationQueueItemById,
  fetchVerificationSummary,
  fetchWoVerificationBundle,
  getApproveOutcomeLabel,
  getEvidenceSlotDisplayLabel,
  submitVerificationRpc,
  type VerificationDataState,
  type VerificationQueueItem,
  type VerificationSummaryCounts,
} from '../lib/verificationOps';
import type {
  EvidenceGeoPoint,
  EvidenceRecord,
  QcChecklistState,
  VerificationDecision,
  VerificationRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../types/app';

interface VerificationPageProps {
  onOpenChat?: (order: WorkOrderRow) => void;
  onOpenWhatsApp?: (order: WorkOrderRow) => void;
  onNavigate?: (path: string) => void;
  initialWoId?: string | null;
}

const PRIORITY_SLOTS: Array<{
  slot: 'customer_house' | 'fat_pole' | 'fat_attenuation';
  label: string;
}> = [
  { slot: 'customer_house', label: 'Rumah' },
  { slot: 'fat_pole', label: 'FAT' },
  { slot: 'fat_attenuation', label: 'Redaman' },
];

interface VerificationLightboxItem {
  url: string;
  title: string;
  capturedAt: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
}

interface VerificationSectionsState {
  customerLocation: boolean;
  photos: boolean;
  map: boolean;
  report: boolean;
  qc: boolean;
  history: boolean;
}

const DEFAULT_VERIFICATION_SECTIONS: VerificationSectionsState = {
  customerLocation: true,
  photos: true,
  map: false,
  report: true,
  qc: true,
  history: true,
};

let verifyOverlaySeq = 0;

function getCurrentOverlayMarker(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state;
  if (state && typeof state === 'object' && '__moraVerifyOverlayId' in state) {
    const val = (state as { __moraVerifyOverlayId?: unknown }).__moraVerifyOverlayId;
    return typeof val === 'number' ? val : null;
  }
  return null;
}

function pushOverlayMarker(markerId: number) {
  if (typeof window === 'undefined') return;
  const base =
    window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {};
  window.history.pushState({ ...base, __moraVerifyOverlayId: markerId }, '', window.location.href);
}

function stripWoQueryParam() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('wo')) return;
  url.searchParams.delete('wo');
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(window.history.state, '', next);
}

const REVISION_OUTER_GLOW = GLOW_WHITE_COLOR;

function resolveApproveLiquidVariant(rawStatus: string | null | undefined): LiquidSubmitVariant {
  const { variant } = resolveStatusBadge(rawStatus);
  switch (variant) {
    case 'neon-pending':
      return 'warning';
    case 'neon-success':
      return 'success';
    case 'neon-danger':
      return 'danger';
    default:
      return 'primary';
  }
}

function formatApproveStatusName(rawStatus: string | null | undefined, fallbackLabel: string): string {
  const cleaned = (rawStatus ?? '').trim();
  if (!cleaned) {
    return fallbackLabel.split('/')[0].trim() || 'Approve';
  }
  return cleaned
    .replace(/_/g, ' ')
    .replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

export function VerificationPage({
  onOpenChat,
  onOpenWhatsApp,
  onNavigate,
  initialWoId,
}: VerificationPageProps) {
  const { user, accessToken, isConfigured, isPreviewMode } = useAuth();
  const canVerify = user?.role === 'dispatch' || user?.role === 'superadmin';
  const { settings } = useSettings();
  const QUEUE_PAGE_SIZE = 25;

  const [queueItems, setQueueItems] = useState<VerificationQueueItem[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queuePage, setQueuePage] = useState(1);
  const [summaryCounts, setSummaryCounts] = useState<VerificationSummaryCounts>(
    EMPTY_VERIFICATION_SUMMARY_COUNTS,
  );
  const [summaryState, setSummaryState] = useState<VerificationDataState>('ready');
  const [summaryMessage, setSummaryMessage] = useState<string | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueState, setQueueState] = useState<VerificationDataState>('ready');
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [includeAllStatuses, setIncludeAllStatuses] = useState(false);
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [filterOptions, setFilterOptions] = useState<{
    contractors: string[];
    areas: string[];
    results: string[];
  }>({
    contractors: [],
    areas: [],
    results: ['done', 'pending', 'reschedule', 'cancel'],
  });
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const { expandedId: expandedCardId, toggle: toggleExpandCard } = useSingleExpanded();

  const [selectedWoId, setSelectedWoId] = useState<string | null>(initialWoId ?? null);
  const [deepLinkedItem, setDeepLinkedItem] = useState<VerificationQueueItem | null>(null);
  const [loadingDeepLink, setLoadingDeepLink] = useState(false);

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [signedUrlMap, setSignedUrlMap] = useState<Record<string, string | null>>({});
  const [reports, setReports] = useState<WoReportRecord[]>([]);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [verificationsTableMissing, setVerificationsTableMissing] = useState(false);
  const [dispatchOutcomesTableMissing, setDispatchOutcomesTableMissing] = useState(false);
  const [savedDispatchOutcome, setSavedDispatchOutcome] = useState<DispatchOutcome | null>(null);
  const [dispatchOutcome, setDispatchOutcome] = useState<DispatchOutcome | ''>('');
  const [outcomeError, setOutcomeError] = useState<string | null>(null);

  const [checklist, setChecklist] = useState<QcChecklistState>(DEFAULT_QC_CHECKLIST);
  const [decision, setDecision] = useState<VerificationDecision>('approve');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitSucceeded, setSubmitSucceeded] = useState(false);
  const [morphBusy, setMorphBusy] = useState(false);
  const pendingSuccessTextRef = useRef<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<WorkOrderRow | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const [lightbox, setLightbox] = useState<VerificationLightboxItem | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState<VerificationSectionsState>(
    DEFAULT_VERIFICATION_SECTIONS,
  );

  const [viewportBox, setViewportBox] = useState<{ top: number; height: number } | null>(null);

  const savedScrollYRef = useRef<number>(0);
  const copyTimerRef = useRef<number | null>(null);
  const successCloseTimerRef = useRef<number | null>(null);
  const focusNoteTimerRef = useRef<number | null>(null);
  const submitInFlightRef = useRef(false);
  const lastInitialWoRef = useRef<string | null>(initialWoId ?? null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const overlayMarkerRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);
  const navigatingAwayRef = useRef(false);
  const summaryReqIdRef = useRef(0);
  const queueReqIdRef = useRef(0);

  const checkedCount = Object.values(checklist).filter(Boolean).length;
  const allQcChecked = checkedCount === QC_CHECKLIST_ITEMS.length;
  const isDirty =
    note.trim().length > 0 ||
    checkedCount > 0 ||
    (dispatchOutcome !== '' && dispatchOutcome !== (savedDispatchOutcome ?? ''));
  const isOverlayOpen = Boolean(selectedWoId);

  const isOverlayOpenRef = useRef(isOverlayOpen);
  const isDirtyRef = useRef(isDirty);
  const submittingRef = useRef(submitting || submitSucceeded || morphBusy);
  const lightboxRef = useRef(lightbox);
  const rescheduleTargetRef = useRef(rescheduleTarget);
  const showDiscardConfirmRef = useRef(showDiscardConfirm);

  isOverlayOpenRef.current = isOverlayOpen;
  isDirtyRef.current = isDirty;
  submittingRef.current = submitting || submitSucceeded || morphBusy;
  lightboxRef.current = lightbox;
  rescheduleTargetRef.current = rescheduleTarget;
  showDiscardConfirmRef.current = showDiscardConfirm;

  // Debounce pencarian agar tidak membanjiri query server
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchApplied((prev) => {
        if (prev === search) return prev;
        setQueuePage(1);
        return search;
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Muat opsi filter kontraktor & area lengkap dari server (tidak terbatas halaman 1)
  useEffect(() => {
    let active = true;
    void fetchWorkOrderFilterOptions().then((opts) => {
      if (!active) return;
      setFilterOptions((prev) => ({
        ...prev,
        contractors: opts.contractors,
        areas: opts.areas,
      }));
    });
    return () => {
      active = false;
    };
  }, []);

  const loadSummary = useCallback(async () => {
    const reqId = ++summaryReqIdRef.current;
    const res = await fetchVerificationSummary();
    if (summaryReqIdRef.current !== reqId) return;
    setSummaryCounts(res.counts);
    setSummaryState(res.state);
    setSummaryMessage(res.message);
  }, []);

  const loadQueue = useCallback(async () => {
    const reqId = ++queueReqIdRef.current;
    setLoadingQueue(true);
    const res = await fetchVerificationQueue({
      includeAllStatuses,
      search: searchApplied,
      contractor: contractorFilter,
      area: areaFilter,
      resultFilter,
      page: queuePage,
      pageSize: QUEUE_PAGE_SIZE,
    });
    if (queueReqIdRef.current !== reqId) return;
    setQueueItems(res.items);
    setQueueTotal(res.total);
    setQueueState(res.state);
    setQueueMessage(res.message);
    setLoadingQueue(false);
  }, [areaFilter, contractorFilter, includeAllStatuses, queuePage, resultFilter, searchApplied]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadSummary(), loadQueue()]);
    emitVerificationRefresh();
  }, [loadQueue, loadSummary]);

  // KPI global dimuat terpisah dari filter daftar agar selalu mencerminkan total sesuai RLS
  useEffect(() => {
    if (!canVerify) return;
    void loadSummary();
  }, [canVerify, loadSummary]);

  useEffect(() => {
    if (!canVerify) return;
    void loadQueue();
  }, [canVerify, loadQueue]);

  // Pembaruan realtime Supabase (work_orders, reports, verifications, wo_dispatch_outcomes)
  useRealtimeTables({
    channelName: 'verification-page',
    tables: [
      SCHEMA_MAPPING.workOrdersTable,
      SCHEMA_MAPPING.reportsTable,
      SCHEMA_MAPPING.verificationsTable,
      SCHEMA_MAPPING.woDispatchOutcomesTable,
    ],
    enabled: Boolean(canVerify && isConfigured && !isPreviewMode),
    debounceMs: 350,
    onChange: () => {
      void refreshAll();
    },
  });

  // Reset otomatis KPI "Terverifikasi Hari Ini" tepat pukul 00:00 WIB
  useEffect(() => {
    if (!canVerify || !isConfigured || isPreviewMode) return;
    let timeoutId: number | null = null;
    const scheduleNext = () => {
      timeoutId = window.setTimeout(() => {
        void refreshAll();
        scheduleNext();
      }, getMsUntilNextMidnightWIB());
    };
    scheduleNext();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [canVerify, isConfigured, isPreviewMode, refreshAll]);

  // Sinkronisasi ulang saat tab/aplikasi kembali aktif setelah idle di latar belakang
  useEffect(() => {
    if (!canVerify || !isConfigured || isPreviewMode || typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshAll();
      }
    };
    const handleFocus = () => {
      void refreshAll();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [canVerify, isConfigured, isPreviewMode, refreshAll]);

  const hasActiveListFilter = Boolean(
    searchApplied.trim() || contractorFilter || areaFilter || resultFilter,
  );

  // Sinkronkan link /verifikasi?wo=<id> ketika initialWoId berubah
  useEffect(() => {
    const nextId = initialWoId ?? null;
    if (nextId && nextId !== lastInitialWoRef.current) {
      lastInitialWoRef.current = nextId;
      savedScrollYRef.current = window.scrollY;
      setSelectedWoId(nextId);
    } else if (!nextId) {
      lastInitialWoRef.current = null;
    }
  }, [initialWoId]);

  const filteredQueue = queueItems;

  const selectedItem = useMemo(() => {
    if (!selectedWoId) return null;
    const fromPage = queueItems.find((i) => i.order.id === selectedWoId);
    if (fromPage) return fromPage;
    if (deepLinkedItem?.order.id === selectedWoId) return deepLinkedItem;
    return null;
  }, [deepLinkedItem, queueItems, selectedWoId]);

  // Jika WO dipilih lewat query param /verifikasi?wo=<id> namun berada di halaman lain, ambil langsung
  useEffect(() => {
    if (!canVerify || !selectedWoId) {
      setLoadingDeepLink(false);
      return;
    }
    if (queueItems.some((i) => i.order.id === selectedWoId)) {
      setDeepLinkedItem(null);
      setLoadingDeepLink(false);
      return;
    }
    if (deepLinkedItem?.order.id === selectedWoId) {
      setLoadingDeepLink(false);
      return;
    }
    let active = true;
    setLoadingDeepLink(true);
    void fetchVerificationQueueItemById(selectedWoId)
      .then((found) => {
        if (!active) return;
        if (found) setDeepLinkedItem(found);
      })
      .finally(() => {
        if (active) setLoadingDeepLink(false);
      });
    return () => {
      active = false;
    };
  }, [canVerify, deepLinkedItem?.order.id, queueItems, selectedWoId]);

  const loadDetail = useCallback(async (woId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    setOutcomeError(null);
    setBrokenIds(new Set());
    const bundle = await fetchWoVerificationBundle(woId);
    setEvidence(bundle.evidence);
    setSignedUrlMap(bundle.signedUrlMap);
    setReports(bundle.reports);
    setVerifications(bundle.verifications);
    setSignatureUrl(bundle.signatureUrl);
    setVerificationsTableMissing(bundle.verificationsTableMissing);
    setDispatchOutcomesTableMissing(bundle.dispatchOutcomesTableMissing);
    const latestSaved = bundle.latestDispatchOutcome?.outcome ?? null;
    setSavedDispatchOutcome(latestSaved);
    if (latestSaved) {
      setDispatchOutcome(latestSaved);
    }
    setDetailError(bundle.error);
    setLoadingDetail(false);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (successCloseTimerRef.current !== null) {
        window.clearTimeout(successCloseTimerRef.current);
      }
      if (focusNoteTimerRef.current !== null) {
        window.clearTimeout(focusNoteTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!canVerify || !selectedWoId) return;
    setChecklist(DEFAULT_QC_CHECKLIST);
    setDecision('approve');
    setSavedDispatchOutcome(null);
    setDispatchOutcome('');
    setOutcomeError(null);
    setDispatchOutcomesTableMissing(false);
    setNote('');
    setNoteError(null);
    setSubmitSucceeded(false);
    setFeedback(null);
    setShowDiscardConfirm(false);
    setLightbox(null);
    setCopied(false);
    setCopyError(false);
    setSectionsOpen(DEFAULT_VERIFICATION_SECTIONS);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (successCloseTimerRef.current !== null) {
      window.clearTimeout(successCloseTimerRef.current);
      successCloseTimerRef.current = null;
    }
    if (focusNoteTimerRef.current !== null) {
      window.clearTimeout(focusNoteTimerRef.current);
      focusNoteTimerRef.current = null;
    }
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
    void loadDetail(selectedWoId);
  }, [canVerify, selectedWoId, loadDetail]);

  const closeOverlay = useCallback(() => {
    if (successCloseTimerRef.current !== null) {
      window.clearTimeout(successCloseTimerRef.current);
      successCloseTimerRef.current = null;
    }
    if (focusNoteTimerRef.current !== null) {
      window.clearTimeout(focusNoteTimerRef.current);
      focusNoteTimerRef.current = null;
    }
    setSubmitSucceeded(false);
    setShowDiscardConfirm(false);
    setLightbox(null);
    setRescheduleTarget(null);
    setFeedback(null);
    setNote('');
    setNoteError(null);
    setSavedDispatchOutcome(null);
    setDispatchOutcome('');
    setOutcomeError(null);
    setDispatchOutcomesTableMissing(false);
    setChecklist(DEFAULT_QC_CHECKLIST);
    setDecision('approve');
    setCopied(false);
    setCopyError(false);
    setSectionsOpen(DEFAULT_VERIFICATION_SECTIONS);
    setDeepLinkedItem(null);
    setSelectedWoId(null);
  }, []);

  const openInspect = useCallback((woId: string) => {
    savedScrollYRef.current = window.scrollY;
    setQueueFeedback(null);
    setSelectedWoId(woId);
  }, []);

  const requestClose = useCallback(() => {
    if (submittingRef.current) return;
    if (isDirtyRef.current) {
      setShowDiscardConfirm(true);
      return;
    }
    closeOverlay();
  }, [closeOverlay]);

  // Kunci scroll halaman belakang dan pulihkan posisi gulir persis saat fullview ditutup
  useEffect(() => {
    if (!isOverlayOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    const scrollToRestore = savedScrollYRef.current;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      if (!navigatingAwayRef.current) {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: scrollToRestore, behavior: 'auto' });
        });
      }
    };
  }, [isOverlayOpen]);

  // Sinkronkan tinggi fullview dengan visualViewport agar footer aman saat keyboard virtual Android muncul
  useEffect(() => {
    if (!isOverlayOpen || typeof window === 'undefined' || !window.visualViewport) {
      setViewportBox(null);
      return;
    }
    const vv = window.visualViewport;
    const updateBox = () => {
      const keyboardActive =
        Math.abs((vv.scale || 1) - 1) < 0.05 &&
        (vv.height < window.innerHeight - 2 || vv.offsetTop > 0);
      if (keyboardActive) {
        setViewportBox({
          top: Math.max(0, vv.offsetTop),
          height: vv.height,
        });
      } else {
        setViewportBox(null);
      }
    };
    updateBox();
    vv.addEventListener('resize', updateBox);
    vv.addEventListener('scroll', updateBox);
    return () => {
      vv.removeEventListener('resize', updateBox);
      vv.removeEventListener('scroll', updateBox);
      setViewportBox(null);
    };
  }, [isOverlayOpen]);

  // Manajemen tombol Escape (prioritas: lightbox -> confirm -> fullview)
  useEffect(() => {
    if (!isOverlayOpen || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rescheduleTargetRef.current) return;
      if (lightboxRef.current) {
        setLightbox(null);
        return;
      }
      if (showDiscardConfirmRef.current) {
        setShowDiscardConfirm(false);
        return;
      }
      requestClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOverlayOpen, requestClose]);

  // Manajemen tombol Kembali Android melalui History API
  useEffect(() => {
    if (!isOverlayOpen || typeof window === 'undefined') return;

    const markerId = ++verifyOverlaySeq;
    overlayMarkerRef.current = markerId;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushOverlayMarker(markerId);

    const handlePopState = () => {
      if (!isOverlayOpenRef.current || !pushedHistoryRef.current) return;

      if (submittingRef.current) {
        pushOverlayMarker(markerId);
        return;
      }
      if (lightboxRef.current) {
        pushOverlayMarker(markerId);
        setLightbox(null);
        return;
      }
      if (rescheduleTargetRef.current) {
        pushOverlayMarker(markerId);
        setRescheduleTarget(null);
        return;
      }
      if (showDiscardConfirmRef.current) {
        pushOverlayMarker(markerId);
        setShowDiscardConfirm(false);
        return;
      }
      if (isDirtyRef.current) {
        pushOverlayMarker(markerId);
        setShowDiscardConfirm(true);
        return;
      }

      closedViaPopRef.current = true;
      pushedHistoryRef.current = false;
      stripWoQueryParam();
      closeOverlay();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      const needsBack =
        !navigatingAwayRef.current &&
        pushedHistoryRef.current &&
        !closedViaPopRef.current &&
        getCurrentOverlayMarker() === markerId;
      pushedHistoryRef.current = false;
      overlayMarkerRef.current = null;
      if (needsBack) {
        const clearQueryAfterPop = () => {
          stripWoQueryParam();
          window.removeEventListener('popstate', clearQueryAfterPop);
        };
        window.addEventListener('popstate', clearQueryAfterPop);
        window.history.back();
      } else if (!navigatingAwayRef.current && closedViaPopRef.current) {
        stripWoQueryParam();
      }
    };
  }, [closeOverlay, isOverlayOpen]);

  const activeReport = reports[0] ?? selectedItem?.latestReport ?? null;
  const activeReportRaw = (activeReport?.raw ?? {}) as Record<string, unknown>;
  const activeReportExtra =
    activeReportRaw.extra && typeof activeReportRaw.extra === 'object'
      ? (activeReportRaw.extra as Record<string, unknown>)
      : activeReportRaw;

  const rawReportRescheduleDate =
    typeof activeReportRaw.reschedule_date === 'string'
      ? activeReportRaw.reschedule_date
      : typeof activeReportExtra.reschedule_date === 'string'
        ? activeReportExtra.reschedule_date
        : '';
  const reportRescheduleDate = rawReportRescheduleDate
    ? extractIsoDateWIB(rawReportRescheduleDate)
    : '';

  const geoPoints = useMemo(
    () => extractEvidenceGeoPoints(evidence, signedUrlMap),
    [evidence, signedUrlMap],
  );

  const priorityEvidenceCards = useMemo(() => {
    return PRIORITY_SLOTS.map((spec) => {
      const match = evidence.find((e) => e.slot === spec.slot) ?? null;
      return {
        ...spec,
        record: match,
        url: match ? (signedUrlMap[match.id] ?? null) : null,
      };
    });
  }, [evidence, signedUrlMap]);

  const otherEvidence = useMemo(() => {
    const primarySet = new Set<string>(PRIORITY_SLOTS.map((p) => p.slot));
    return evidence.filter((e) => !primarySet.has(e.slot));
  }, [evidence]);

  const approveOutcome = getApproveOutcomeLabel(activeReport?.status);

  // Jika belum ada row di wo_dispatch_outcomes, isi default dropdown bila status WO tersimpan termasuk 4 pilihan
  useEffect(() => {
    if (!selectedItem || savedDispatchOutcome) return;
    const normalizedStatus = normalizeWoStatusFilter(selectedItem.order.status);
    const matchedOutcome = normalizeDispatchOutcome(normalizedStatus);
    if (matchedOutcome) {
      setDispatchOutcome((prev) => prev || matchedOutcome);
    }
  }, [selectedItem, savedDispatchOutcome]);

  const hasProgress = hasWorkOrderProgress({
    order: selectedItem?.order,
    reportsCount: reports.length > 0 ? reports.length : selectedItem?.latestReport ? 1 : 0,
    hasEvidence: evidence.length > 0,
  });

  const handleToggleSection = (key: keyof VerificationSectionsState, nextOpen: boolean) => {
    setSectionsOpen((prev) => (prev[key] === nextOpen ? prev : { ...prev, [key]: nextOpen }));
  };

  const handleCopySummary = useCallback(async () => {
    if (!selectedItem) return;
    const summary = buildWorkOrderSummary(selectedItem.order);
    const ok = await copyTextToClipboard(summary);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopyError(false);
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      setCopied(false);
      setCopyError(true);
      copyTimerRef.current = window.setTimeout(() => setCopyError(false), 2500);
    }
  }, [selectedItem]);

  const handleToggleChecklist = (key: keyof QcChecklistState) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectPointPhoto = (pt: EvidenceGeoPoint) => {
    if (!pt.signedUrl) return;
    setLightbox({
      url: pt.signedUrl,
      title: `Foto ${pt.label}`,
      capturedAt: pt.capturedAt,
      lat: pt.lat,
      lng: pt.lng,
      accuracyM: pt.accuracyM,
    });
  };

  const scrollAndFocusRemarks = useCallback(() => {
    setSectionsOpen((prev) => (prev.qc ? prev : { ...prev, qc: true }));
    if (focusNoteTimerRef.current !== null) {
      window.clearTimeout(focusNoteTimerRef.current);
    }
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    focusNoteTimerRef.current = window.setTimeout(() => {
      focusNoteTimerRef.current = null;
      const noteEl = document.getElementById('ver-note');
      if (!(noteEl instanceof HTMLTextAreaElement)) return;
      const targetBlock = noteEl.closest('[data-ver-note-field]') ?? noteEl;
      const scrollContainer = bodyScrollRef.current;
      if (scrollContainer) {
        const containerRect = scrollContainer.getBoundingClientRect();
        const blockRect = targetBlock.getBoundingClientRect();
        const safeMargin = 20;
        const headerEl = scrollContainer.previousElementSibling;
        const footerEl = scrollContainer.nextElementSibling;
        const headerBottom =
          headerEl instanceof HTMLElement ? headerEl.getBoundingClientRect().bottom : containerRect.top;
        const footerTop =
          footerEl instanceof HTMLElement ? footerEl.getBoundingClientRect().top : containerRect.bottom;
        const visibleTop = Math.max(containerRect.top, headerBottom) + safeMargin;
        const visibleBottom = Math.min(containerRect.bottom, footerTop) - safeMargin;
        if (blockRect.top < visibleTop || blockRect.bottom > visibleBottom) {
          const desiredOffset = (visibleTop + visibleBottom) / 2 - (blockRect.top + blockRect.bottom) / 2;
          const nextTop = Math.max(0, scrollContainer.scrollTop - desiredOffset);
          scrollContainer.scrollTo({ top: nextTop, behavior });
        }
      } else {
        targetBlock.scrollIntoView({ block: 'center', behavior });
      }
      noteEl.focus({ preventScroll: true });
    }, 80);
  }, []);

  const handleToggleRevisionMode = () => {
    if (submitting || submitSucceeded) return;
    setNoteError(null);
    if (decision === 'revision') {
      setDecision('approve');
      return;
    }
    setDecision('revision');
    scrollAndFocusRemarks();
  };

  const validateBeforeSubmitVerification = (): boolean => {
    if (!canVerify || !selectedItem || submitting || submitSucceeded || submitInFlightRef.current) {
      return false;
    }
    const reportId = activeReport?.id?.trim() ?? '';
    if (!reportId) {
      setFeedback({
        kind: 'error',
        text: 'ID laporan tidak ditemukan. Verifikasi tidak dapat disimpan.',
      });
      return false;
    }
    if (decision === 'approve') {
      if (!allQcChecked) {
        setOutcomeError('Lengkapi seluruh item checklist QC terlebih dahulu.');
        setFeedback({
          kind: 'error',
          text: 'Lengkapi seluruh item wajib checklist QC sebelum memilih Status WO Baru dan menyimpan Approve.',
        });
        setSectionsOpen((prev) => (prev.qc ? prev : { ...prev, qc: true }));
        return false;
      }
      if (!normalizeDispatchOutcome(dispatchOutcome)) {
        setOutcomeError('Pilih Status WO Baru (Done, Pending, Cancelled, atau Reschedule).');
        setFeedback({
          kind: 'error',
          text: 'Status WO Baru wajib dipilih sebelum menyimpan Approve.',
        });
        setSectionsOpen((prev) => (prev.qc ? prev : { ...prev, qc: true }));
        return false;
      }
      if (!note.trim()) {
        setNoteError('Remarks wajib diisi');
        scrollAndFocusRemarks();
        return false;
      }
    }
    if (decision === 'revision' && !note.trim()) {
      setFeedback({ kind: 'error', text: 'Catatan wajib diisi saat memilih Revisi.' });
      return false;
    }
    setOutcomeError(null);
    return true;
  };

  const handleSubmitVerification = async (): Promise<boolean> => {
    if (!validateBeforeSubmitVerification() || !selectedItem) {
      return false;
    }
    const reportId = activeReport?.id?.trim() ?? '';
    const woId = selectedItem.order.id;
    const ticketCode = selectedItem.order.ticketCode;
    const currentDecision = decision;
    const currentOutcome = normalizeDispatchOutcome(dispatchOutcome);
    const currentReportRescheduleDate = reportRescheduleDate;
    const trimmedNote = note.trim();

    submitInFlightRef.current = true;
    setNoteError(null);
    setOutcomeError(null);
    setSubmitting(true);
    setSubmitSucceeded(false);
    setFeedback(null);
    pendingSuccessTextRef.current = null;
    const res = await submitVerificationRpc({
      reportId,
      decision: currentDecision,
      note,
      dispatchOutcome: currentDecision === 'approve' ? currentOutcome : null,
      qcChecklistComplete: currentDecision === 'approve' ? allQcChecked : false,
    });
    submitInFlightRef.current = false;

    if (!res.ok) {
      setSubmitting(false);
      setSubmitSucceeded(false);
      setFeedback({
        kind: 'error',
        text: res.error || 'Gagal menyimpan keputusan verifikasi.',
      });
      return false;
    }

    if (
      currentDecision === 'revision' &&
      settings.emailNotify.enabled &&
      settings.emailNotify.onRevision
    ) {
      void sendWoEmailNotification(accessToken, {
        event: 'revision',
        woId,
        woNumber: ticketCode,
        recipientUserId: selectedItem.order.installerId || undefined,
        recipientName: selectedItem.order.installer || undefined,
        customerName: selectedItem.order.customerName,
        contractor: selectedItem.order.contractor,
        area: selectedItem.order.area,
        appointmentDate: formatDateWIB(selectedItem.order.scheduledAt),
        note: trimmedNote,
      });
    }

    const outcomeLabel = currentOutcome ? DISPATCH_OUTCOME_LABELS[currentOutcome] : approveOutcome.label;
    const successText =
      currentDecision === 'approve'
        ? currentOutcome === 'reschedule' && currentReportRescheduleDate
          ? `WO ${ticketCode} disetujui dengan status ${outcomeLabel} (jadwal laporan ${formatDateWIB(currentReportRescheduleDate)}) dan tercatat di riwayat Approval Dispatch.`
          : `WO ${ticketCode} disetujui dengan status ${outcomeLabel} dan tercatat di riwayat Approval Dispatch.`
        : `WO ${ticketCode} dikembalikan untuk revisi dan tercatat di laporan dispatch.`;

    pendingSuccessTextRef.current = successText;
    setSubmitting(false);
    setSubmitSucceeded(true);
    return true;
  };

  const handleSubmitVerificationDone = (ok: boolean) => {
    if (!ok) return;
    const successText = pendingSuccessTextRef.current;
    pendingSuccessTextRef.current = null;
    setSubmitSucceeded(false);
    closeOverlay();
    if (successText) {
      setQueueFeedback({ kind: 'success', text: successText });
    }
    void refreshAll();
  };

  if (!canVerify) {
    return (
      <div className="border border-border bg-white rounded-[6px] p-6 text-[13px] text-ink-secondary">
        <p className="font-semibold text-ink mb-1">Akses terbatas</p>
        <p>Halaman Verifikasi hanya dapat diakses oleh peran Dispatch dan Superadmin.</p>
      </div>
    );
  }

  const canRescheduleSelected = Boolean(
    selectedItem && !isRescheduleBlockedStatus(selectedItem.order.status),
  );

  const fullAddress = selectedItem
    ? [
        selectedItem.order.address,
        selectedItem.order.streetAlt,
        selectedItem.order.clusterName,
        selectedItem.order.area,
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const contactName = selectedItem?.order.installer || 'Tim MoraJaws';

  const fullviewOverlay =
    isOverlayOpen &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          selectedItem
            ? `Pemeriksaan WO ${selectedItem.order.ticketCode}`
            : 'Pemeriksaan Work Order'
        }
        style={
          viewportBox
            ? { top: `${viewportBox.top}px`, height: `${viewportBox.height}px` }
            : undefined
        }
        className={`fixed inset-x-0 z-drawer ${
          viewportBox ? '' : 'top-0 h-[100dvh]'
        } bg-canvas text-ink flex flex-col overflow-hidden`}
      >
        {/* 1. Header Detail WO — Reuse TicketDetailHeader dengan aksi Salin Ringkasan & Reschedule */}
        {selectedItem ? (
          <TicketDetailHeader
            order={selectedItem.order}
            copied={copied}
            copyError={copyError}
            onCopySummary={() => void handleCopySummary()}
            onBack={requestClose}
            title={selectedItem.order.ticketCode || 'Detail Verifikasi'}
            backAriaLabel="Kembali ke antrean verifikasi"
            stickyMode="inline"
            compactCopyOnMobile
            subtitle={
              <p className="text-[11.5px] text-ink-secondary leading-tight truncate font-medium min-w-0">
                {selectedItem.order.customerName || '—'}
              </p>
            }
            extraActions={
              canRescheduleSelected ? (
                <TopBarButton
                  fitContent
                  onClick={() => setRescheduleTarget(selectedItem.order)}
                  className="px-3 gap-1.5 text-[12px] font-semibold whitespace-nowrap"
                >
                  <CalendarClock className="w-4 h-4 text-primary shrink-0" strokeWidth={1.85} />
                  <span>Reschedule</span>
                </TopBarButton>
              ) : undefined
            }
          />
        ) : (
          <FloatingTopBar
            position="sticky"
            wrapperClassName="relative !z-sticky-header pb-2"
            innerMaxWidthClassName="max-w-[1240px] mx-auto w-full"
            innerClassName="gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-visible">
              <TopBarButton
                disabled={submitting}
                onClick={requestClose}
                aria-label="Kembali ke antrean verifikasi"
                title="Kembali ke antrean verifikasi"
              >
                <ArrowLeft className="w-[19px] h-[19px]" strokeWidth={1.85} />
              </TopBarButton>
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[14px] sm:text-[15px] font-semibold text-ink leading-tight truncate">
                  Detail Verifikasi
                </h1>
                <p className="text-[11.5px] text-ink-secondary leading-tight truncate">
                  Memuat data Work Order...
                </p>
              </div>
            </div>
          </FloatingTopBar>
        )}

        {/* Scrollable Body */}
        <main
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-canvas"
        >
          <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 py-4 pb-6 space-y-4">
            {!selectedItem ? (
              loadingDeepLink || loadingDetail ? (
                <Card padding="lg" radius="md" className="text-center text-[13px] text-ink-muted">
                  Memuat data Work Order, foto bukti, dan laporan lapangan...
                </Card>
              ) : (
                <Card padding="lg" radius="md" className="text-center space-y-3">
                  <p className="text-[13px] text-ink-secondary">
                    Work Order tidak ditemukan atau tidak tersedia untuk diverifikasi.
                  </p>
                  <Button variant="secondary" size="sm" onClick={closeOverlay}>
                    Kembali ke Antrean
                  </Button>
                </Card>
              )
            ) : (
              <>
                {/* 2. Card Ringkasan WO dan Status Verifikasi (terbuka default) */}
                <TicketSummaryCard
                  order={selectedItem.order}
                  extraBadges={
                    <>
                      {activeReport?.status && (() => {
                        const resultBadge = resolveStatusBadge(activeReport.status);
                        return (
                          <Badge
                            variant={resultBadge.variant}
                            dot={resultBadge.showDot}
                            size="default"
                          >
                            Hasil: {activeReport.status}
                          </Badge>
                        );
                      })()}
                      {hasProgress && (
                        <Badge variant="neon-progress" dot size="default">
                          Ada Progress
                        </Badge>
                      )}
                    </>
                  }
                  actions={
                    onOpenWhatsApp || onOpenChat ? (
                      <>
                        {onOpenWhatsApp && (
                          <Button
                            variant="secondary"
                            size="sm"
                            fullWidth
                            onClick={() => {
                              navigatingAwayRef.current = true;
                              onOpenWhatsApp(selectedItem.order);
                            }}
                            leftIcon={
                              <Phone className="w-3.5 h-3.5 text-status-done shrink-0" strokeWidth={1.75} />
                            }
                            className="sm:w-auto bg-status-done-bg/70 hover:bg-status-done-bg border-status-done-border text-status-done"
                          >
                            WhatsApp
                          </Button>
                        )}
                        {onOpenChat && (
                          <Button
                            variant="soft"
                            size="sm"
                            fullWidth
                            onClick={() => {
                              navigatingAwayRef.current = true;
                              onOpenChat(selectedItem.order);
                            }}
                            leftIcon={<MessageSquare className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />}
                            className="sm:w-auto"
                          >
                            LiveChat
                          </Button>
                        )}
                      </>
                    ) : undefined
                  }
                  footerContent={
                    detailError ? (
                      <div
                        role="alert"
                        className="rounded-[12px] border border-status-cancel-border bg-status-cancel-bg px-3.5 py-2.5 text-[12px] text-status-cancel flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                        <span className="break-words leading-relaxed">{detailError}</span>
                      </div>
                    ) : undefined
                  }
                />

                {/* 3. Informasi Pelanggan dan Lokasi (terbuka default) */}
                <CollapsibleCardSection
                  id="ver-section-customer-location"
                  ariaLabel="Informasi Pelanggan dan Lokasi"
                  title="Informasi Pelanggan & Lokasi"
                  subtitle="Kontak pelanggan, alamat lengkap, jaringan FDT/FAT, dan tautan navigasi."
                  icon={<Users className="w-4 h-4" strokeWidth={1.75} />}
                  open={sectionsOpen.customerLocation}
                  onToggle={(next) => handleToggleSection('customerLocation', next)}
                >
                  <WoCustomerLocationCards
                    order={selectedItem.order}
                    installerName={contactName}
                    fullAddress={fullAddress}
                  />
                </CollapsibleCardSection>

                {loadingDetail ? (
                  <Card padding="lg" radius="md" className="text-center text-[13px] text-ink-muted">
                    Memuat foto bukti, koordinat GPS, dan data laporan...
                  </Card>
                ) : (
                  <>
                    {/* 4. Foto Utama dan Bukti Pendukung (terbuka default) */}
                    <CollapsibleCardSection
                      id="ver-section-photos"
                      ariaLabel="Foto Utama dan Bukti Pendukung"
                      title="Foto Utama & Bukti Pendukung"
                      subtitle="Ketuk foto untuk membuka pratinjau penuh layar gelap dengan detail GPS."
                      icon={<Camera className="w-4 h-4" strokeWidth={1.75} />}
                      open={sectionsOpen.photos}
                      onToggle={(next) => handleToggleSection('photos', next)}
                      metaRight={
                        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
                          {evidence.length} bukti
                        </span>
                      }
                    >
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {priorityEvidenceCards.map(({ slot, label, record, url }) => {
                          const broken = !url || (record ? brokenIds.has(record.id) : true);
                          const hasGeo =
                            record &&
                            typeof record.lat === 'number' &&
                            typeof record.lng === 'number';
                          return (
                            <div
                              key={slot}
                              className="group/photo rounded-[14px] border border-border overflow-hidden bg-surface flex flex-col transition-colors hover:border-primary/60"
                            >
                              <div className="px-3 py-2 border-b border-border bg-secondary/55 flex items-center justify-between gap-2 text-[12px]">
                                <span className="font-display font-semibold text-ink">{label}</span>
                                <span
                                  className={`text-[11px] font-medium ${
                                    record ? 'text-status-done' : 'text-ink-muted'
                                  }`}
                                >
                                  {record ? 'Tersedia' : 'Belum ada'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={broken}
                                onClick={() => {
                                  if (!broken && url && record) {
                                    setLightbox({
                                      url,
                                      title: `Foto ${label}`,
                                      capturedAt: record.createdAt,
                                      lat: record.lat ?? null,
                                      lng: record.lng ?? null,
                                      accuracyM: record.accuracyM ?? null,
                                    });
                                  }
                                }}
                                className={`relative aspect-[4/3] bg-secondary flex items-center justify-center overflow-hidden ${
                                  broken ? 'cursor-default' : 'cursor-pointer'
                                }`}
                              >
                                {broken ? (
                                  <div className="flex flex-col items-center gap-1.5 text-ink-muted text-[12px] px-3 text-center">
                                    <ImageOff className="w-5 h-5" strokeWidth={1.5} />
                                    <span>
                                      {record ? 'Gambar tidak dapat dimuat' : 'Belum diunggah'}
                                    </span>
                                  </div>
                                ) : (
                                  <>
                                    <img
                                      src={url}
                                      alt={`Foto ${label} ${selectedItem.order.ticketCode}`}
                                      referrerPolicy="no-referrer"
                                      onError={() => {
                                        if (record) {
                                          setBrokenIds((prev) => {
                                            const next = new Set(prev);
                                            next.add(record.id);
                                            return next;
                                          });
                                        }
                                      }}
                                      className="w-full h-full object-cover"
                                    />
                                    <span
                                      aria-hidden="true"
                                      className="absolute bottom-2 right-2 w-8 h-8 rounded-[10px] bg-deep/75 text-white flex items-center justify-center opacity-90 group-hover/photo:opacity-100 transition-opacity"
                                    >
                                      <ZoomIn className="w-4 h-4" strokeWidth={2} />
                                    </span>
                                  </>
                                )}
                              </button>
                              <div className="px-3 py-2.5 text-[11px] text-ink-secondary space-y-0.5 font-code tabular-nums">
                                <p className="truncate">
                                  Waktu: {formatDateTimeWIB(record?.createdAt)}
                                </p>
                                <p className="truncate">
                                  GPS:{' '}
                                  {hasGeo
                                    ? formatCoords(record?.lat, record?.lng)
                                    : 'Tidak ada koordinat'}
                                  {record?.accuracyM !== null && record?.accuracyM !== undefined
                                    ? ` (${formatAccuracy(record.accuracyM)})`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Bukti Pendukung Lainnya */}
                      {otherEvidence.length > 0 && (
                        <div className="pt-3 border-t border-border space-y-2.5">
                          <h3 className="font-display text-[13px] font-semibold text-ink">
                            Bukti Pendukung Lainnya ({otherEvidence.length})
                          </h3>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {otherEvidence.map((item) => {
                              const url = signedUrlMap[item.id] ?? null;
                              const broken = !url || brokenIds.has(item.id);
                              const label = getEvidenceSlotDisplayLabel(item.slot);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  disabled={broken}
                                  onClick={() => {
                                    if (!broken && url) {
                                      setLightbox({
                                        url,
                                        title: label,
                                        capturedAt: item.createdAt,
                                        lat: item.lat ?? null,
                                        lng: item.lng ?? null,
                                        accuracyM: item.accuracyM ?? null,
                                      });
                                    }
                                  }}
                                  className="group/other text-left rounded-[14px] border border-border overflow-hidden bg-surface hover:border-primary transition-colors cursor-pointer disabled:cursor-default min-w-0"
                                >
                                  <div className="relative aspect-[4/3] bg-secondary flex items-center justify-center overflow-hidden">
                                    {broken ? (
                                      <ImageOff
                                        className="w-4 h-4 text-ink-muted"
                                        strokeWidth={1.5}
                                      />
                                    ) : (
                                      <>
                                        <img
                                          src={url}
                                          alt={label}
                                          referrerPolicy="no-referrer"
                                          onError={() =>
                                            setBrokenIds((prev) => {
                                              const next = new Set(prev);
                                              next.add(item.id);
                                              return next;
                                            })
                                          }
                                          className="w-full h-full object-cover"
                                        />
                                        <span
                                          aria-hidden="true"
                                          className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-[7px] bg-deep/75 text-white flex items-center justify-center opacity-90 group-hover/other:opacity-100 transition-opacity"
                                        >
                                          <ZoomIn className="w-3 h-3" strokeWidth={2} />
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="px-2.5 py-2 space-y-0.5">
                                    <p className="text-[11.5px] font-semibold text-ink truncate">
                                      {label}
                                    </p>
                                    <p className="text-[11px] font-code text-ink-muted tabular-nums truncate">
                                      {formatDateTimeWIB(item.createdAt)}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </CollapsibleCardSection>

                    {/* 5. Lokasi Bukti di Peta (tertutup default agar fokus pemeriksaan utama terjaga) */}
                    <CollapsibleCardSection
                      id="ver-section-map"
                      ariaLabel="Lokasi Bukti di Peta"
                      title="Lokasi Bukti di Peta"
                      subtitle="Peta OpenStreetMap penanda Rumah, FAT, dan Redaman beserta jarak antar titik."
                      icon={<MapPin className="w-4 h-4" strokeWidth={1.75} />}
                      open={sectionsOpen.map}
                      onToggle={(next) => handleToggleSection('map', next)}
                      metaRight={
                        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
                          {geoPoints.length > 0 ? `${geoPoints.length} titik GPS` : '0 GPS'}
                        </span>
                      }
                    >
                      {sectionsOpen.map && (
                        <EvidenceLeafletMap
                          points={geoPoints}
                          onSelectPointPhoto={handleSelectPointPhoto}
                        />
                      )}
                    </CollapsibleCardSection>

                    {/* 6. Data Laporan Lapangan (terbuka default) */}
                    <CollapsibleCardSection
                      id="ver-section-report"
                      ariaLabel="Data Laporan Lapangan"
                      title="Data Laporan Lapangan"
                      subtitle="Hasil pekerjaan teknisi, parameter optik, tindakan, material, dan tanda tangan."
                      icon={<FileText className="w-4 h-4" strokeWidth={1.75} />}
                      open={sectionsOpen.report}
                      onToggle={(next) => handleToggleSection('report', next)}
                      metaRight={
                        activeReport?.status ? (
                          <StatusText status={activeReport.status} />
                        ) : undefined
                      }
                    >
                      {!activeReport ? (
                        <EmptyState
                          icon={<FileText className="w-5 h-5" strokeWidth={1.75} />}
                          title="Belum ada laporan"
                          description="Belum ada laporan lapangan tercatat untuk Work Order ini."
                        />
                      ) : (
                        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {[
                            { label: 'Hasil', value: activeReport.status || '—' },
                            ...(approveOutcome.statusKey === 'reschedule' || reportRescheduleDate
                              ? [
                                  {
                                    label: 'Tgl Reschedule',
                                    value: reportRescheduleDate
                                      ? formatDateWIB(reportRescheduleDate)
                                      : '—',
                                    mono: true,
                                  },
                                ]
                              : []),
                            {
                              label: 'Pengirim',
                              value: activeReport.author || selectedItem.order.installer || '—',
                            },
                            {
                              label: 'Waktu Lapor (WIB)',
                              value: formatDateTimeWIB(activeReport.createdAt),
                              mono: true,
                            },
                            {
                              label: 'SN ONT',
                              value: String(
                                activeReportExtra.sn_ont ?? activeReportRaw.sn_ont ?? '—',
                              ),
                              mono: true,
                            },
                            {
                              label: 'OPM (dBm)',
                              value:
                                activeReportExtra.opm_dbm !== undefined &&
                                activeReportExtra.opm_dbm !== null
                                  ? `${activeReportExtra.opm_dbm} dBm`
                                  : '—',
                              mono: true,
                            },
                            {
                              label: 'Tindakan',
                              value: (() => {
                                const rawVal =
                                  activeReportExtra.action_taken ?? activeReportRaw.action_taken;
                                const text =
                                  rawVal === null || rawVal === undefined
                                    ? ''
                                    : String(rawVal).trim();
                                return text || '-';
                              })(),
                              full: true,
                            },
                            {
                              label: 'Material',
                              value: String(
                                activeReportExtra.materials ?? activeReportRaw.materials ?? '—',
                              ),
                              full: true,
                            },
                            {
                              label: 'Catatan Installer',
                              value: activeReport.summary || '—',
                              full: true,
                            },
                          ].map((row) => (
                            <div
                              key={row.label}
                              className={`min-w-0 rounded-[12px] bg-secondary/45 border border-border px-3 py-2.5 space-y-0.5 ${
                                row.full ? 'sm:col-span-2 lg:col-span-3' : ''
                              }`}
                            >
                              <dt className="text-[11px] font-medium text-ink-secondary">
                                {row.label}
                              </dt>
                              <dd
                                className={`text-[13px] font-semibold text-ink break-words whitespace-pre-wrap ${
                                  row.mono ? 'font-code tabular-nums' : ''
                                }`}
                              >
                                {row.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {signatureUrl && (
                        <div className="pt-3 border-t border-border space-y-2">
                          <p className="text-[12px] font-medium text-ink-secondary">
                            Tanda Tangan Pelanggan
                          </p>
                          <div className="rounded-[12px] border border-border bg-secondary/45 p-3 inline-block">
                            <img
                              src={signatureUrl}
                              alt="Tanda tangan pelanggan"
                              referrerPolicy="no-referrer"
                              className="h-20 w-auto object-contain"
                            />
                          </div>
                        </div>
                      )}
                    </CollapsibleCardSection>

                    {/* 7. Checklist QC dan Catatan Verifikasi (terbuka default) */}
                    <CollapsibleCardSection
                      id="ver-section-qc"
                      ariaLabel="Checklist QC dan Catatan Verifikasi"
                      title="Checklist QC & Catatan Verifikasi"
                      subtitle="Checklist hanya panduan, tidak disimpan · catatan keputusan dispatch."
                      icon={<ClipboardCheck className="w-4 h-4" strokeWidth={1.75} />}
                      open={sectionsOpen.qc}
                      onToggle={(next) => handleToggleSection('qc', next)}
                      metaRight={
                        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
                          {checkedCount}/{QC_CHECKLIST_ITEMS.length} diperiksa
                        </span>
                      }
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {QC_CHECKLIST_ITEMS.map((item) => (
                          <label
                            key={item.key}
                            className={`flex items-start gap-2.5 p-3 rounded-[12px] border transition-colors cursor-pointer ${
                              checklist[item.key]
                                ? 'bg-selected/60 border-lilac'
                                : 'bg-surface border-border hover:bg-hover/60'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checklist[item.key]}
                              onChange={() => handleToggleChecklist(item.key)}
                              className="mt-0.5 w-4 h-4 rounded-[4px] accent-primary shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-ink leading-snug">
                                {item.label}
                              </p>
                              <p className="text-[11.5px] text-ink-muted leading-snug mt-0.5">
                                {item.hint}
                              </p>
                            </div>
                          </label>
                        ))}
                      </div>

                      {/* Keputusan Approval Dispatch & Dropdown Status WO Baru */}
                      <div className="space-y-3 pt-3 border-t border-border">
                        <div>
                          <p className="font-display text-[13px] font-semibold text-ink">
                            Keputusan Approval Dispatch
                          </p>
                          <p className="text-[12px] text-ink-secondary">
                            Pilih keputusan Approve atau Revisi pada bilah aksi tetap di bagian bawah layar.
                          </p>
                        </div>

                        <DispatchOutcomeDropdown
                          role={user?.role}
                          decision={decision}
                          qcChecklistComplete={allQcChecked}
                          value={dispatchOutcome}
                          savedOutcome={savedDispatchOutcome}
                          loading={loadingDetail || submitting || submitSucceeded}
                          unavailable={Boolean(detailError) || dispatchOutcomesTableMissing}
                          error={outcomeError}
                          onChange={(next) => {
                            setDispatchOutcome(next);
                            if (outcomeError) setOutcomeError(null);
                          }}
                        />

                        {dispatchOutcomesTableMissing && (
                          <p role="alert" className="text-[11.5px] font-medium text-status-cancel">
                            Tabel audit <code>wo_dispatch_outcomes</code> belum tersedia di Supabase. Jalankan migrasi SQL 20261229 sebelum menyimpan Approval Dispatch.
                          </p>
                        )}

                        {decision === 'approve' && (
                          <div className="rounded-[12px] bg-secondary/55 border border-border px-3.5 py-2.5 text-[12px] text-ink-secondary space-y-2">
                            <p>
                              Referensi hasil laporan teknisi:{' '}
                              <span className="font-semibold text-ink">
                                {approveOutcome.label}
                              </span>
                            </p>
                            {approveOutcome.statusKey === 'reschedule' && (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11.5px] text-ink-secondary whitespace-nowrap">
                                    Tanggal reschedule (dari laporan installer):
                                  </span>
                                  <span
                                    id="ver-reschedule-date"
                                    className="inline-flex items-center h-7 px-2.5 text-[12px] font-code font-semibold bg-surface border border-border rounded-[8px] text-ink tabular-nums"
                                  >
                                    {reportRescheduleDate
                                      ? formatDateWIB(reportRescheduleDate)
                                      : 'Belum diisi di laporan'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-ink-muted">
                                  Hanya referensi. Jika perlu tanggal lain, gunakan tombol Reschedule setelah approve.
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Remarks / Catatan Dispatch */}
                      <div className="space-y-1.5" data-ver-note-field="">
                        <label
                          htmlFor="ver-note"
                          className="block text-[12.5px] font-semibold text-ink-secondary"
                        >
                          {decision === 'approve'
                            ? 'Remarks / Catatan Dispatch (wajib diisi)'
                            : 'Catatan Dispatch (wajib untuk revisi)'}
                        </label>
                        <textarea
                          id="ver-note"
                          rows={3}
                          value={note}
                          aria-invalid={Boolean(noteError)}
                          aria-describedby={noteError ? 'ver-note-error' : undefined}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setNote(nextVal);
                            if (noteError && nextVal.length > 0) {
                              setNoteError(null);
                            }
                          }}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            window.setTimeout(() => {
                              el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                            }, 200);
                          }}
                          placeholder={
                            decision === 'revision'
                              ? 'Tuliskan bagian mana yang perlu diperbaiki teknisi...'
                              : 'Tuliskan remarks atau catatan pemeriksaan sebelum approve...'
                          }
                          className={`w-full px-3 py-2.5 text-[13px] bg-surface border rounded-[12px] text-ink placeholder:text-ink-muted resize-none transition-colors ${
                            noteError
                              ? 'border-status-cancel focus:border-status-cancel focus-visible:border-status-cancel focus-visible:shadow-[0_0_0_3px_rgba(186,26,26,0.16)]'
                              : 'border-border focus:border-primary'
                          }`}
                        />
                        {noteError && (
                          <p
                            id="ver-note-error"
                            role="alert"
                            className="text-[12px] font-medium text-status-cancel"
                          >
                            {noteError}
                          </p>
                        )}
                      </div>
                    </CollapsibleCardSection>

                    {/* History Report — Satu Accordion per Sesi Report (gabungan Installer & Dispatch) */}
                    <TicketReportsSection
                      orderId={selectedItem.order.id}
                      scrollRoot={bodyScrollRef.current}
                      woStatus={selectedItem.order.status}
                      sectionId="ver-section-history"
                      prefetchedReports={reports}
                      prefetchedVerifications={verifications}
                      prefetchedLoading={loadingDetail}
                      prefetchedError={detailError}
                      verificationsTableMissing={verificationsTableMissing}
                      onRefresh={() => void loadDetail(selectedItem.order.id)}
                      open={sectionsOpen.history}
                      onOpenChange={(next) => handleToggleSection('history', next)}
                      defaultInstallerName={selectedItem.order.installer || undefined}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </main>

        {/* Fixed Bottom Action Footer: Approve/Revisi & Simpan (aman saat keyboard Android muncul) */}
        {selectedItem && !loadingDetail && (
          <footer className="shrink-0 relative z-sticky-header overflow-visible border-t border-border bg-surface/95 backdrop-blur-sm pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]">
            <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 pt-2.5 space-y-2 overflow-visible">
              {feedback && (
                <div
                  role={feedback.kind === 'error' ? 'alert' : 'status'}
                  className={`text-[12px] rounded-[10px] border px-3 py-2 ${
                    feedback.kind === 'success'
                      ? 'bg-status-done-bg border-status-done-border text-status-done'
                      : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {(() => {
                const isBusy = submitting || submitSucceeded || morphBusy;
                const isRevisionMode = decision === 'revision';
                const selectedOutcomeLabel = dispatchOutcome
                  ? DISPATCH_OUTCOME_LABELS[dispatchOutcome]
                  : '';
                const approveStatusText =
                  selectedOutcomeLabel ||
                  formatApproveStatusName(activeReport?.status, approveOutcome.label);
                const liquidVariant: LiquidSubmitVariant = isRevisionMode
                  ? 'revision'
                  : resolveApproveLiquidVariant(dispatchOutcome || activeReport?.status);
                const approveDisabled =
                  !isRevisionMode &&
                  (!allQcChecked || !dispatchOutcome || dispatchOutcomesTableMissing || Boolean(detailError));
                return (
                  <div className="flex flex-col gap-2 overflow-visible">
                    <GlowButton
                      aria-pressed={isRevisionMode}
                      disabled={isBusy}
                      outerGlowColor={REVISION_OUTER_GLOW}
                      touchGlowGradient={GLOW_TOUCH_ON_LIGHT}
                      onClick={handleToggleRevisionMode}
                      className={`min-h-[44px] sm:min-h-[42px] w-full px-4 rounded-[10px] border text-[13px] font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${
                        isRevisionMode
                          ? 'border-[#E8590C] bg-[#FFF4EE] text-[#C2410C] dark:bg-[#E8590C]/20 dark:text-[#FDBA74]'
                          : 'bg-white border-[#D9CCF2] text-ink-secondary hover:bg-hover'
                      }`}
                    >
                      {isRevisionMode ? (
                        <>
                          <X className="w-4 h-4 shrink-0" strokeWidth={2} />
                          <span>Batal Revisi</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          <span>Revisi</span>
                        </>
                      )}
                    </GlowButton>

                    <LiquidSubmitButton
                      variant={liquidVariant}
                      disabled={isRevisionMode ? !note.trim() : approveDisabled}
                      beforeSubmit={validateBeforeSubmitVerification}
                      onSubmit={handleSubmitVerification}
                      onDone={handleSubmitVerificationDone}
                      onStateChange={(st) => setMorphBusy(st !== 'idle')}
                      resetRetryKey={`${selectedItem.order.id}-${decision}-${dispatchOutcome}`}
                    >
                      {isRevisionMode
                        ? 'Kirim Revisi'
                        : selectedOutcomeLabel
                          ? `Simpan Approve ${approveStatusText}`
                          : 'Simpan Approve'}
                    </LiquidSubmitButton>
                  </div>
                );
              })()}
            </div>
          </footer>
        )}
      </div>,
      document.body,
    );

  const discardDialog =
    showDiscardConfirm &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="Buang isian pemeriksaan?"
        className="fixed inset-0 z-stacked-alert bg-deep/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) setShowDiscardConfirm(false);
        }}
      >
        <div
          className="w-full max-w-md bg-surface border border-border rounded-[16px] p-5 shadow-[var(--shadow-tactile-menu)] space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="w-5 h-5 text-status-pending shrink-0 mt-0.5"
              strokeWidth={2}
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[14px] font-semibold text-ink">Buang isian pemeriksaan?</p>
              <p className="text-[12px] text-ink-secondary leading-relaxed">
                Catatan atau checklist QC yang sudah diisi belum dikirim dan akan hilang jika Anda
                menutup pemeriksaan ini.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              className="flex-1"
              onClick={() => setShowDiscardConfirm(false)}
            >
              Lanjut Periksa
            </Button>
            <Button
              variant="danger"
              size="sm"
              fullWidth
              className="flex-1"
              onClick={closeOverlay}
            >
              Tutup Tanpa Simpan
            </Button>
          </div>
        </div>
      </div>,
      document.body,
    );

  const lightboxHasGeo = Boolean(
    lightbox && typeof lightbox.lat === 'number' && typeof lightbox.lng === 'number',
  );

  const lightboxDialog =
    lightbox &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pratinjau ${lightbox.title}`}
        className="fixed inset-0 z-lightbox bg-[#0B0912]/95 text-white flex flex-col overflow-hidden"
        onClick={() => setLightbox(null)}
      >
        {/* Header Gelap Safe-Area */}
        <header
          className="shrink-0 bg-black/50 backdrop-blur-sm border-b border-white/10 pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-7xl mx-auto pt-2.5 flex items-start sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-display text-[14px] sm:text-[15px] font-semibold text-white truncate">
                {lightbox.title}
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-white/75 font-code tabular-nums">
                <span>{formatDateTimeWIB(lightbox.capturedAt)}</span>
                {lightboxHasGeo && (
                  <>
                    <span className="text-white/30" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      GPS: {formatCoords(lightbox.lat, lightbox.lng)}
                      {lightbox.accuracyM !== null && lightbox.accuracyM !== undefined
                        ? ` (${formatAccuracy(lightbox.accuracyM)})`
                        : ''}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={lightbox.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] sm:min-h-[38px] px-3 rounded-[10px] border border-white/20 bg-white/10 hover:bg-white/20 text-[12px] font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span className="hidden sm:inline">Tab Baru</span>
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Tutup pratinjau foto"
                className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] rounded-[10px] border border-white/20 bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>
          </div>
        </header>

        {/* Area Foto Penuh (portrait & landscape optimal tanpa crop) */}
        <div
          className="flex-1 min-h-0 w-full flex items-center justify-center p-2 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] overflow-auto"
          onClick={() => setLightbox(null)}
        >
          <img
            src={lightbox.url}
            alt={lightbox.title}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full w-auto h-auto object-contain select-none"
          />
        </div>
      </div>,
      document.body,
    );

  return (
    <div className="space-y-4">
      {/* Header & Ringkasan Antrean */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Antrean Verifikasi</h2>
          <p className="text-[12px] text-ink-muted">
            Periksa foto rumah, FAT, redaman, lokasi peta, dan checklist QC sebelum approve atau revisi.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onNavigate && user?.role === 'superadmin' && (
            <button
              type="button"
              onClick={() => onNavigate('/laporan')}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary whitespace-nowrap cursor-pointer"
            >
              Buka Laporan Dispatch
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </section>

      {queueFeedback && (
        <div
          role={queueFeedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-[6px] border px-3.5 py-2.5 text-[12px] ${
            queueFeedback.kind === 'success'
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
          }`}
        >
          <p className="min-w-0 leading-relaxed">{queueFeedback.text}</p>
          <button
            type="button"
            onClick={() => setQueueFeedback(null)}
            aria-label="Tutup pesan"
            className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      <section className="wo-table-shell kpi-lift-strip grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y lg:divide-y-0 sm:divide-x divide-border">
        {[
          { label: 'Menunggu Verifikasi', value: summaryCounts.total, tone: 'text-ink' },
          { label: 'Hasil Done', value: summaryCounts.done, tone: 'text-status-done' },
          { label: 'Hasil Pending', value: summaryCounts.pending, tone: 'text-status-pending' },
          { label: 'Hasil Reschedule', value: summaryCounts.reschedule, tone: 'text-primary' },
          { label: 'Hasil Cancel', value: summaryCounts.cancel, tone: 'text-status-cancel' },
          {
            label: 'Terverifikasi Hari Ini',
            value: summaryCounts.verifiedTodayApproved,
            tone: 'text-[#1D4ED8]',
          },
        ].map((metric, idx) => {
          const cornerClass =
            idx === 0
              ? 'rounded-tl-[15px] lg:rounded-l-[15px]'
              : idx === 1
                ? 'rounded-tr-[15px] sm:rounded-tr-none'
                : idx === 2
                  ? 'sm:rounded-tr-[15px] lg:rounded-tr-none'
                  : idx === 3
                    ? 'sm:rounded-bl-[15px] lg:rounded-bl-none'
                    : idx === 4
                      ? 'rounded-bl-[15px] sm:rounded-bl-none'
                      : 'rounded-br-[15px] lg:rounded-r-[15px]';
          return (
            <KpiLiftBox
              key={metric.label}
              tone="surface"
              stripCell
              className={`bg-white px-3.5 py-2.5 ${cornerClass}`}
            >
              <p className="text-[11px] text-ink-muted">{metric.label}</p>
              <p className={`text-[18px] font-semibold tabular-nums mt-0.5 ${metric.tone}`}>
                {summaryState === 'ready' ? metric.value : '—'}
              </p>
            </KpiLiftBox>
          );
        })}
      </section>

      {summaryState !== 'ready' && summaryMessage && (
        <div
          role="alert"
          className="rounded-[6px] border border-status-cancel-border bg-status-cancel-bg px-3.5 py-2.5 text-[12px] text-status-cancel"
        >
          {summaryMessage}
        </div>
      )}

      {/* Daftar Antrean Penuh (tanpa panel Pemeriksaan WO di bawah/samping) */}
      <div className={TABLE_WRAPPER_GAP}>
        <div className="wo-table-shell neu-mobile-seamless overflow-hidden">
          <div className="p-3 border-b border-border bg-secondary/45 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mj-search-morph mj-search-morph-wrap relative flex-1 min-w-[200px]">
                <Search
                  className="mj-search-morph-icon w-4 h-4 md:w-3.5 md:h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari WO, nama, Customer ID..."
                  className="w-full min-h-[44px] md:min-h-0 md:h-8 pl-9 md:pl-8 pr-2.5 text-[13px] md:text-[12px] bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
                />
              </div>

              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className={`${TABLE_MOBILE_BLOCK} min-h-[44px] px-3.5 rounded-[10px] border text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  contractorFilter || areaFilter || resultFilter || includeAllStatuses
                    ? 'bg-selected border-lilac text-primary'
                    : 'bg-surface border-border text-ink hover:bg-hover'
                }`}
              >
                <Filter className="w-4 h-4" strokeWidth={1.85} />
                <span>Filter</span>
              </button>

              {/* Desktop inline queue filters */}
              <div className={`${TABLE_DESKTOP_FLEX} items-center gap-2 shrink-0`}>
                <select
                  aria-label="Filter kontraktor"
                  value={contractorFilter}
                  onChange={(e) => {
                    setContractorFilter(e.target.value);
                    setQueuePage(1);
                  }}
                  className="h-8 px-2 text-[12px] bg-surface border border-border rounded-[8px] text-ink-secondary"
                >
                  <option value="">Semua Kontraktor</option>
                  {filterOptions.contractors.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter area"
                  value={areaFilter}
                  onChange={(e) => {
                    setAreaFilter(e.target.value);
                    setQueuePage(1);
                  }}
                  className="h-8 px-2 text-[12px] bg-surface border border-border rounded-[8px] text-ink-secondary"
                >
                  <option value="">Semua Area</option>
                  {filterOptions.areas.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter hasil laporan"
                  value={resultFilter}
                  onChange={(e) => {
                    setResultFilter(e.target.value);
                    setQueuePage(1);
                  }}
                  className="h-8 px-2 text-[12px] bg-surface border border-border rounded-[8px] text-ink-secondary"
                >
                  <option value="">Semua Hasil</option>
                  {filterOptions.results.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeAllStatuses((prev) => !prev);
                    setQueuePage(1);
                  }}
                  className={`h-8 px-2.5 border rounded-[8px] text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                    includeAllStatuses
                      ? 'border-lilac bg-selected text-primary'
                      : 'border-border bg-surface text-ink-secondary hover:bg-hover'
                  }`}
                >
                  {includeAllStatuses ? 'Semua Status' : 'Antrean Aktif'}
                </button>
              </div>
            </div>
            {hasActiveListFilter && queueState === 'ready' && (
              <p className="text-[12px] text-ink-secondary tabular-nums">
                {includeAllStatuses
                  ? `Menampilkan ${queueTotal} WO (Semua Status)`
                  : `Menampilkan ${queueTotal} dari ${summaryCounts.total}`}
              </p>
            )}
          </div>

          {/* Desktop queue table (>= 768px) */}
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="wo-table-thead text-[12px] text-ink-secondary">
                <tr>
                  <th className="p-3 font-semibold whitespace-nowrap">WO / Customer ID</th>
                  <th className="p-3 font-semibold whitespace-nowrap">Pelanggan / Jadwal</th>
                  <th className="p-3 font-semibold whitespace-nowrap">Kontraktor / Installer</th>
                  <th className="p-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="p-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loadingQueue ? (
                  [1, 2, 3, 4, 5].map((n) => (
                    <tr key={n} className="wo-table-row">
                      <td colSpan={5} className="p-2.5">
                        <div className="h-[46px] rounded-[8px] skeleton-shimmer" />
                      </td>
                    </tr>
                  ))
                ) : queueState !== 'ready' ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-[12px] text-status-cancel">
                      {queueMessage || 'Gagal memuat antrean verifikasi.'}
                    </td>
                  </tr>
                ) : filteredQueue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[13px] text-ink-muted">
                      {includeAllStatuses
                        ? 'Tidak ada Work Order yang cocok dengan filter.'
                        : 'Tidak ada Work Order yang menunggu verifikasi saat ini.'}
                    </td>
                  </tr>
                ) : (
                  filteredQueue.map((item) => {
                    const repRes = item.latestReport?.status || '';
                    return (
                      <tr
                        key={item.order.id}
                        tabIndex={0}
                        onClick={() => openInspect(item.order.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openInspect(item.order.id);
                          }
                        }}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="wo-table-cell align-middle min-w-[180px] whitespace-nowrap">
                          <span className="font-code text-[13px] font-semibold text-primary truncate block tabular-nums">
                            {item.order.ticketCode}
                          </span>
                          <span className="font-code text-[11px] text-ink-muted truncate block tabular-nums">
                            {item.order.customerId || '—'}
                          </span>
                        </td>
                        <td className="wo-table-cell align-middle min-w-[240px]">
                          <p className="text-[13px] font-medium text-ink truncate max-w-[320px]">
                            {item.order.customerName || '—'}
                          </p>
                          <p className="text-[11px] text-ink-secondary truncate max-w-[320px] mt-0.5 tabular-nums">
                            {[
                              item.order.slotTime || 'Slot —',
                              item.order.area || 'Tanpa area',
                              formatDateWIB(item.order.scheduledAt),
                            ].join(' · ')}
                          </p>
                        </td>
                        <td className="wo-table-cell align-middle min-w-[180px]">
                          <p className="text-[12px] text-ink truncate max-w-[240px]">
                            {item.order.contractor || '—'}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate max-w-[240px] mt-0.5">
                            {item.order.installer || 'Tanpa installer'}
                          </p>
                        </td>
                        <td className="wo-table-cell align-middle whitespace-nowrap">
                          <StatusText status={repRes || item.order.status} />
                        </td>
                        <td className="wo-table-cell align-middle text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openInspect(item.order.id);
                            }}
                            className="h-8 px-3 rounded-[6px] bg-primary hover:bg-primary-hover text-[12px] font-semibold text-surface whitespace-nowrap cursor-pointer"
                          >
                            Periksa WO
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className={TABLE_DESKTOP_BLOCK}>
            <PaginationBar
              page={queuePage}
              pageSize={QUEUE_PAGE_SIZE}
              total={queueTotal}
              loading={loadingQueue}
              onPageChange={setQueuePage}
            />
          </div>
        </div>

        {/* Mobile expandable cards (< 768px) */}
        <div className={`${TABLE_MOBILE_BLOCK} neu-card-list`}>
          {loadingQueue ? (
            <div className="neu-card-list">
              {[1, 2, 3].map((n) => (
                <div key={n} className="wo-mobile-card h-[160px] skeleton-shimmer" />
              ))}
            </div>
          ) : queueState !== 'ready' ? (
            <div className="wo-mobile-card p-4 text-[13px] text-status-cancel">
              {queueMessage || 'Gagal memuat antrean verifikasi.'}
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="wo-mobile-card p-6 text-center text-[13px] text-ink-muted">
              {includeAllStatuses
                ? 'Tidak ada Work Order yang cocok dengan filter.'
                : 'Tidak ada Work Order yang menunggu verifikasi saat ini.'}
            </div>
          ) : (
            filteredQueue.map((item) => {
              const repRes = item.latestReport?.status || '';
              const expanded = expandedCardId === item.order.id;
              return (
                <WorkOrderMobileCard
                  key={item.order.id}
                  ticketCode={item.order.ticketCode}
                  status={repRes || item.order.status}
                  customerName={item.order.customerName}
                  customerId={item.order.customerId}
                  slotTime={item.order.slotTime}
                  area={item.order.area}
                  expanded={expanded}
                  onToggleExpand={() => toggleExpandCard(item.order.id)}
                  address={item.order.address}
                  fdtCode={item.order.fdtCode}
                  fatCode={item.order.fatCode}
                  category={item.order.serviceType}
                  contractor={item.order.contractor}
                  installer={item.order.installer}
                  phone={item.order.phone1}
                  primaryAction={{
                    label: `Periksa WO ${item.order.ticketCode || item.order.id}`,
                    ariaLabel: `Periksa WO ${item.order.ticketCode || item.order.id}`,
                    title: 'Periksa WO',
                    onClick: () => openInspect(item.order.id),
                  }}
                  extraDetailFields={[
                    { label: 'Jadwal', value: formatDateWIB(item.order.scheduledAt), mono: true },
                  ]}
                />
              );
            })
          )}
        </div>

        <div className={`${TABLE_MOBILE_BLOCK} wo-table-shell overflow-hidden`}>
          <PaginationBar
            page={queuePage}
            pageSize={QUEUE_PAGE_SIZE}
            total={queueTotal}
            loading={loadingQueue}
            onPageChange={setQueuePage}
          />
        </div>

        <MobileFilterSheet
          open={mobileFilterOpen}
          title="Filter Antrean Verifikasi"
          onClose={() => setMobileFilterOpen(false)}
          onReset={() => {
            setContractorFilter('');
            setAreaFilter('');
            setResultFilter('');
            setIncludeAllStatuses(false);
            setQueuePage(1);
          }}
        >
          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-ink-secondary">
              Kontraktor
            </label>
            <select
              value={contractorFilter}
              onChange={(e) => {
                setContractorFilter(e.target.value);
                setQueuePage(1);
              }}
              className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
            >
              <option value="">Semua Kontraktor</option>
              {filterOptions.contractors.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-ink-secondary">Area</label>
            <select
              value={areaFilter}
              onChange={(e) => {
                setAreaFilter(e.target.value);
                setQueuePage(1);
              }}
              className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
            >
              <option value="">Semua Area</option>
              {filterOptions.areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-ink-secondary">
              Hasil Laporan
            </label>
            <select
              value={resultFilter}
              onChange={(e) => {
                setResultFilter(e.target.value);
                setQueuePage(1);
              }}
              className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
            >
              <option value="">Semua Hasil</option>
              {filterOptions.results.map((r) => (
                <option key={r} value={r}>
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setIncludeAllStatuses((prev) => !prev);
              setQueuePage(1);
            }}
            className={`w-full min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold cursor-pointer ${
              includeAllStatuses
                ? 'border-lilac bg-selected text-primary'
                : 'border-border bg-surface text-ink-secondary hover:bg-hover'
            }`}
          >
            {includeAllStatuses ? 'Menampilkan: Semua Status' : 'Menampilkan: Antrean Aktif'}
          </button>
        </MobileFilterSheet>
      </div>

      {fullviewOverlay}
      {discardDialog}
      {lightboxDialog}

      <RescheduleModal
        orders={rescheduleTarget ? [rescheduleTarget] : []}
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        onNavigate={onNavigate}
        onCompleted={() => {
          const woId = rescheduleTarget?.id ?? selectedWoId;
          void refreshAll();
          if (woId) {
            void loadDetail(woId);
            void fetchVerificationQueueItemById(woId).then((item) => {
              if (item) setDeepLinkedItem(item);
            });
          }
        }}
      />
    </div>
  );
}
