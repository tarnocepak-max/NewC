import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Filter,
  History,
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
import {
  CollapsibleCardSection,
  TicketDetailHeader,
  TicketSummaryCard,
} from '../components/ticket/TicketDetailParts';
import { WoCustomerLocationCards } from '../components/installer/detail/WoCustomerLocationCards';
import { Badge, Button, Card, EmptyState } from '../components/ui';
import { formatDateTimeWIB, formatDateWIB, extractIsoDateWIB } from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import { sendWoEmailNotification } from '../lib/notifyClient';
import {
  buildWorkOrderSummary,
  copyTextToClipboard,
  fetchWorkOrderFilterOptions,
} from '../lib/workOrders';
import { hasWorkOrderProgress } from '../lib/workOrderProgress';
import { isRescheduleBlockedStatus } from '../lib/woStatus';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import {
  DEFAULT_QC_CHECKLIST,
  QC_CHECKLIST_ITEMS,
  extractEvidenceGeoPoints,
  fetchVerificationQueue,
  fetchVerificationQueueItemById,
  fetchWoVerificationBundle,
  getApproveOutcomeLabel,
  getEvidenceSlotDisplayLabel,
  submitVerificationRpc,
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

export function VerificationPage({
  onOpenChat,
  onOpenWhatsApp,
  onNavigate,
  initialWoId,
}: VerificationPageProps) {
  const { user, accessToken } = useAuth();
  const canVerify = user?.role === 'dispatch' || user?.role === 'superadmin';
  const { settings } = useSettings();
  const QUEUE_PAGE_SIZE = 25;

  const [queueItems, setQueueItems] = useState<VerificationQueueItem[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queuePage, setQueuePage] = useState(1);
  const [summaryCounts, setSummaryCounts] = useState<VerificationSummaryCounts>({
    total: 0,
    done: 0,
    pending: 0,
    reschedule: 0,
    cancel: 0,
  });
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueState, setQueueState] = useState<'ready' | 'unconfigured' | 'error'>('ready');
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
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(() => new Set());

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

  const [checklist, setChecklist] = useState<QcChecklistState>(DEFAULT_QC_CHECKLIST);
  const [decision, setDecision] = useState<VerificationDecision>('approve');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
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
  const lastInitialWoRef = useRef<string | null>(initialWoId ?? null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const overlayMarkerRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);
  const navigatingAwayRef = useRef(false);

  const checkedCount = Object.values(checklist).filter(Boolean).length;
  const isDirty = note.trim().length > 0 || checkedCount > 0;
  const isOverlayOpen = Boolean(selectedWoId);

  const isOverlayOpenRef = useRef(isOverlayOpen);
  const isDirtyRef = useRef(isDirty);
  const submittingRef = useRef(submitting);
  const lightboxRef = useRef(lightbox);
  const rescheduleTargetRef = useRef(rescheduleTarget);
  const showDiscardConfirmRef = useRef(showDiscardConfirm);

  isOverlayOpenRef.current = isOverlayOpen;
  isDirtyRef.current = isDirty;
  submittingRef.current = submitting;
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

  const loadQueue = useCallback(async () => {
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
    setQueueItems(res.items);
    setQueueTotal(res.total);
    setSummaryCounts(res.counts);
    setQueueState(res.state);
    setQueueMessage(res.message);
    setLoadingQueue(false);
  }, [areaFilter, contractorFilter, includeAllStatuses, queuePage, resultFilter, searchApplied]);

  useEffect(() => {
    if (!canVerify) return;
    void loadQueue();
  }, [canVerify, loadQueue]);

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
    setBrokenIds(new Set());
    const bundle = await fetchWoVerificationBundle(woId);
    setEvidence(bundle.evidence);
    setSignedUrlMap(bundle.signedUrlMap);
    setReports(bundle.reports);
    setVerifications(bundle.verifications);
    setSignatureUrl(bundle.signatureUrl);
    setVerificationsTableMissing(bundle.verificationsTableMissing);
    setDetailError(bundle.error);
    setLoadingDetail(false);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!canVerify || !selectedWoId) return;
    setChecklist(DEFAULT_QC_CHECKLIST);
    setDecision('approve');
    setNote('');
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
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
    void loadDetail(selectedWoId);
  }, [canVerify, selectedWoId, loadDetail]);

  const closeOverlay = useCallback(() => {
    setShowDiscardConfirm(false);
    setLightbox(null);
    setRescheduleTarget(null);
    setFeedback(null);
    setNote('');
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

  const handleSubmitVerification = async () => {
    if (!canVerify || !selectedItem || submitting) return;
    const reportId = activeReport?.id?.trim() ?? '';
    if (!reportId) {
      setFeedback({
        kind: 'error',
        text: 'ID laporan tidak ditemukan. Verifikasi tidak dapat disimpan.',
      });
      return;
    }
    if (decision === 'revision' && !note.trim()) {
      setFeedback({ kind: 'error', text: 'Catatan wajib diisi saat memilih Revisi.' });
      return;
    }

    const woId = selectedItem.order.id;
    const ticketCode = selectedItem.order.ticketCode;
    const currentDecision = decision;
    const currentApproveOutcome = approveOutcome;
    const currentReportRescheduleDate = reportRescheduleDate;
    const trimmedNote = note.trim();

    setSubmitting(true);
    setFeedback(null);
    const res = await submitVerificationRpc({
      reportId,
      decision: currentDecision,
      note,
    });

    if (!res.ok) {
      setSubmitting(false);
      setFeedback({
        kind: 'error',
        text: res.error || 'Gagal menyimpan keputusan verifikasi.',
      });
      return;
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

    const successText =
      currentDecision === 'approve'
        ? currentApproveOutcome.statusKey === 'rescheduled' && currentReportRescheduleDate
          ? `WO ${ticketCode} disetujui (${currentApproveOutcome.label}) ke ${formatDateWIB(currentReportRescheduleDate)} dan tercatat di laporan dispatch. Jika perlu tanggal lain, gunakan tombol Reschedule.`
          : `WO ${ticketCode} disetujui (${currentApproveOutcome.label}) dan tercatat di laporan dispatch.`
        : `WO ${ticketCode} dikembalikan untuk revisi dan tercatat di laporan dispatch.`;

    setSubmitting(false);
    closeOverlay();
    setQueueFeedback({ kind: 'success', text: successText });
    await loadQueue();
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
        className={`fixed inset-x-0 z-40 ${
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
              <p className="text-[11.5px] text-ink-secondary leading-tight truncate flex items-center gap-1.5 min-w-0">
                <span className="truncate font-medium text-ink-secondary">
                  {selectedItem.order.customerName || '—'}
                </span>
                <span className="text-border shrink-0" aria-hidden="true">
                  ·
                </span>
                <span className="shrink-0">{selectedItem.order.status || 'Menunggu'}</span>
              </p>
            }
            extraActions={
              canRescheduleSelected ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRescheduleTarget(selectedItem.order)}
                  leftIcon={<CalendarClock className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />}
                >
                  <span>Reschedule</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <header className="shrink-0 relative z-20 bg-surface/95 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]">
            <div className="max-w-[1240px] mx-auto h-[56px] px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Button
                  variant="secondary"
                  size="icon"
                  disabled={submitting}
                  onClick={requestClose}
                  aria-label="Kembali ke antrean verifikasi"
                >
                  <ArrowLeft className="w-5 h-5" strokeWidth={1.75} />
                </Button>
                <div className="min-w-0 flex-1">
                  <h1 className="font-display text-[14px] sm:text-[15px] font-semibold text-ink leading-tight truncate">
                    Detail Verifikasi
                  </h1>
                  <p className="text-[11.5px] text-ink-secondary leading-tight truncate">
                    Memuat data Work Order...
                  </p>
                </div>
              </div>
            </div>
          </header>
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
                      {activeReport?.status && (
                        <Badge tone="info">Hasil: {activeReport.status}</Badge>
                      )}
                      {hasProgress && <Badge tone="primary">Ada Progress</Badge>}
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
                            ...(approveOutcome.statusKey === 'rescheduled' || reportRescheduleDate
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

                      {/* Info Status Akhir & Tanggal Reschedule (hanya-baca) */}
                      <div className="space-y-2 pt-3 border-t border-border">
                        <p className="font-display text-[13px] font-semibold text-ink">
                          Keputusan Verifikasi
                        </p>
                        <p className="text-[12px] text-ink-secondary">
                          Pilih keputusan Approve atau Revisi pada bilah aksi tetap di bagian bawah layar.
                        </p>
                        {decision === 'approve' && (
                          <div className="rounded-[12px] bg-secondary/55 border border-border px-3.5 py-2.5 text-[12px] text-ink-secondary space-y-2">
                            <p>
                              Status akhir WO mengikuti hasil laporan:{' '}
                              <span className="font-semibold text-ink">
                                {approveOutcome.label}
                              </span>
                            </p>
                            {approveOutcome.statusKey === 'rescheduled' && (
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
                                  Hanya-baca. Jika perlu tanggal lain, gunakan tombol Reschedule setelah approve.
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Catatan Dispatch */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="ver-note"
                          className="block text-[12.5px] font-semibold text-ink-secondary"
                        >
                          Catatan Dispatch{' '}
                          {decision === 'revision' ? '(wajib untuk revisi)' : '(opsional)'}
                        </label>
                        <textarea
                          id="ver-note"
                          rows={3}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            window.setTimeout(() => {
                              el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                            }, 200);
                          }}
                          placeholder={
                            decision === 'revision'
                              ? 'Tuliskan bagian mana yang perlu diperbaiki teknisi...'
                              : 'Tambahkan catatan pemeriksaan bila diperlukan...'
                          }
                          className="w-full px-3 py-2.5 text-[13px] bg-surface border border-border rounded-[12px] text-ink placeholder:text-ink-muted resize-none focus:border-primary transition-colors"
                        />
                      </div>
                    </CollapsibleCardSection>

                    {/* Riwayat Verifikasi WO Ini (terbuka default) */}
                    <CollapsibleCardSection
                      id="ver-section-history"
                      ariaLabel="Riwayat Verifikasi WO Ini"
                      title="Riwayat Verifikasi WO Ini"
                      subtitle="Jejak keputusan verifikasi sebelumnya dari tim Dispatch."
                      icon={<History className="w-4 h-4" strokeWidth={1.75} />}
                      open={sectionsOpen.history}
                      onToggle={(next) => handleToggleSection('history', next)}
                      metaRight={
                        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
                          {verifications.length} catatan
                        </span>
                      }
                    >
                      {verificationsTableMissing ? (
                        <p className="text-[12.5px] text-ink-muted">
                          Tabel verifications belum tersedia di Supabase.
                        </p>
                      ) : verifications.length === 0 ? (
                        <EmptyState
                          icon={<History className="w-5 h-5" strokeWidth={1.75} />}
                          title="Belum ada riwayat verifikasi"
                          description="Belum ada keputusan verifikasi sebelumnya untuk tiket ini."
                        />
                      ) : (
                        <ol className="divide-y divide-border rounded-[14px] border border-border overflow-hidden bg-surface">
                          {verifications.map((ver) => (
                            <li
                              key={ver.id}
                              className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 text-[12px]"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <StatusText status={ver.decision} />
                                  {ver.resultStatus && (
                                    <span className="text-ink-secondary">· {ver.resultStatus}</span>
                                  )}
                                  <span className="text-ink font-semibold">
                                    · {ver.verifiedByName}
                                  </span>
                                </div>
                                {ver.note && (
                                  <p className="text-ink-secondary whitespace-pre-wrap break-words leading-relaxed">
                                    {ver.note}
                                  </p>
                                )}
                              </div>
                              <span className="font-code text-[11px] text-ink-muted tabular-nums shrink-0">
                                {formatDateTimeWIB(ver.createdAt)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </CollapsibleCardSection>
                  </>
                )}
              </>
            )}
          </div>
        </main>

        {/* Fixed Bottom Action Footer: Approve/Revisi & Simpan (aman saat keyboard Android muncul) */}
        {selectedItem && !loadingDetail && (
          <footer className="shrink-0 relative z-20 border-t border-border bg-surface/95 backdrop-blur-sm pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]">
            <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 pt-2.5 space-y-2">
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

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="grid grid-cols-2 gap-2 sm:w-[260px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setDecision('approve')}
                    className={`min-h-[44px] sm:min-h-[42px] px-3 rounded-[10px] border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      decision === 'approve'
                        ? 'border-status-done bg-status-done-bg text-status-done'
                        : 'border-border bg-surface text-ink-secondary hover:bg-hover'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecision('revision')}
                    className={`min-h-[44px] sm:min-h-[42px] px-3 rounded-[10px] border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      decision === 'revision'
                        ? 'border-status-cancel bg-status-cancel-bg text-status-cancel'
                        : 'border-border bg-surface text-ink-secondary hover:bg-hover'
                    }`}
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>Revisi</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={submitting || (decision === 'revision' && !note.trim())}
                  onClick={() => void handleSubmitVerification()}
                  className={`min-h-[46px] sm:min-h-[42px] w-full sm:flex-1 px-4 rounded-[10px] text-[13px] font-semibold text-surface disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-all ${
                    decision === 'approve'
                      ? 'bg-primary hover:bg-primary-hover shadow-[var(--shadow-tactile-primary)]'
                      : 'bg-status-cancel hover:opacity-95 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(186,26,26,0.32)]'
                  }`}
                >
                  {submitting
                    ? 'Menyimpan keputusan...'
                    : decision === 'approve'
                      ? `Simpan Approve (${approveOutcome.label})`
                      : 'Kirim Permintaan Revisi'}
                </button>
              </div>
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
        className="fixed inset-0 z-[60] bg-deep/55 backdrop-blur-[2px] flex items-center justify-center p-4"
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
        className="fixed inset-0 z-[55] bg-[#0B0912]/95 text-white flex flex-col overflow-hidden"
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
          {onNavigate && (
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
            onClick={() => void loadQueue()}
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

      <section className="wo-table-shell grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
        {[
          {
            label: includeAllStatuses ? 'Total WO' : 'Menunggu Verifikasi',
            value: summaryCounts.total,
            tone: 'text-ink',
          },
          { label: 'Hasil Done', value: summaryCounts.done, tone: 'text-status-done' },
          { label: 'Hasil Pending', value: summaryCounts.pending, tone: 'text-status-pending' },
          { label: 'Hasil Reschedule', value: summaryCounts.reschedule, tone: 'text-primary' },
          { label: 'Hasil Cancel', value: summaryCounts.cancel, tone: 'text-status-cancel' },
        ].map((metric) => (
          <div key={metric.label} className="px-3.5 py-2.5">
            <p className="text-[11px] text-ink-muted">{metric.label}</p>
            <p className={`text-[18px] font-semibold tabular-nums mt-0.5 ${metric.tone}`}>
              {metric.value}
            </p>
          </div>
        ))}
      </section>

      {/* Daftar Antrean Penuh (tanpa panel Pemeriksaan WO di bawah/samping) */}
      <div className="space-y-2 xl:space-y-0">
        <div className="wo-table-shell overflow-hidden">
          <div className="p-3 border-b border-border bg-secondary/45 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="w-4 h-4 md:w-3.5 md:h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari WO, nama, Customer ID..."
                  className="w-full min-h-[44px] xl:min-h-0 xl:h-8 pl-9 xl:pl-8 pr-2.5 text-[13px] xl:text-[12px] bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
                />
              </div>

              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className={`xl:hidden min-h-[44px] px-3.5 rounded-[10px] border text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  contractorFilter || areaFilter || resultFilter || includeAllStatuses
                    ? 'bg-selected border-lilac text-primary'
                    : 'bg-surface border-border text-ink hover:bg-hover'
                }`}
              >
                <Filter className="w-4 h-4" strokeWidth={1.85} />
                <span>Filter</span>
              </button>

              {/* Desktop inline queue filters */}
              <div className="hidden xl:flex items-center gap-2 shrink-0">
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
          </div>

          {/* Desktop queue list — diperluas memenuhi lebar area konten */}
          <div className="hidden xl:block divide-y divide-border">
            {loadingQueue ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div key={n} className="h-[68px] rounded-[10px] skeleton-shimmer" />
                ))}
              </div>
            ) : queueState !== 'ready' ? (
              <div className="p-4 text-[12px] text-status-cancel">
                {queueMessage || 'Gagal memuat antrean verifikasi.'}
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-ink-muted">
                {includeAllStatuses
                  ? 'Tidak ada Work Order yang cocok dengan filter.'
                  : 'Tidak ada Work Order yang menunggu verifikasi saat ini.'}
              </div>
            ) : (
              filteredQueue.map((item) => {
                const repRes = item.latestReport?.status || '';
                return (
                  <div
                    key={item.order.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openInspect(item.order.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openInspect(item.order.id);
                      }
                    }}
                    className="w-full text-left px-4 py-3 transition-colors cursor-pointer bg-surface hover:bg-hover flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 grid grid-cols-[190px_minmax(0,1fr)_minmax(0,1fr)] gap-4 items-center">
                      <div className="min-w-0">
                        <span className="font-code text-[13px] font-semibold text-primary truncate block tabular-nums">
                          {item.order.ticketCode}
                        </span>
                        <span className="font-code text-[11px] text-ink-muted truncate block tabular-nums">
                          {item.order.customerId || '—'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink truncate">
                          {item.order.customerName || '—'}
                        </p>
                        <p className="text-[11px] text-ink-secondary truncate mt-0.5 tabular-nums">
                          {[
                            item.order.slotTime || 'Slot —',
                            item.order.area || 'Tanpa area',
                            formatDateWIB(item.order.scheduledAt),
                          ].join(' · ')}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] text-ink truncate">
                          {item.order.contractor || '—'}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate mt-0.5">
                          {item.order.installer || 'Tanpa installer'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <StatusText status={repRes || item.order.status} />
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
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden xl:block">
            <PaginationBar
              page={queuePage}
              pageSize={QUEUE_PAGE_SIZE}
              total={queueTotal}
              loading={loadingQueue}
              onPageChange={setQueuePage}
            />
          </div>
        </div>

        {/* Mobile / tablet expandable 4-row cards */}
        <div className="xl:hidden space-y-2">
          {loadingQueue ? (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[104px] rounded-[14px] skeleton-shimmer" />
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
              const expanded = expandedCardIds.has(item.order.id);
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
                  onToggleExpand={() =>
                    setExpandedCardIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(item.order.id)) next.delete(item.order.id);
                      else next.add(item.order.id);
                      return next;
                    })
                  }
                  address={item.order.address}
                  fdtCode={item.order.fdtCode}
                  fatCode={item.order.fatCode}
                  category={item.order.serviceType}
                  contractor={item.order.contractor}
                  installer={item.order.installer}
                  phone={item.order.phone1}
                  extraDetailFields={[
                    { label: 'Jadwal', value: formatDateWIB(item.order.scheduledAt), mono: true },
                  ]}
                  actions={
                    <button
                      type="button"
                      onClick={() => openInspect(item.order.id)}
                      className="min-h-[44px] w-full px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-surface cursor-pointer"
                    >
                      Periksa WO
                    </button>
                  }
                />
              );
            })
          )}
        </div>

        <div className="xl:hidden wo-table-shell overflow-hidden">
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
          void loadQueue();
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
