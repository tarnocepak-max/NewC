import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Filter,
  ImageOff,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { EvidenceLeafletMap } from '../components/EvidenceLeafletMap';
import { RescheduleModal } from '../components/RescheduleModal';
import { MobileFilterSheet } from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { PaginationBar } from '../components/PaginationBar';
import { Button } from '../components/ui';
import { formatDateTimeWIB, formatDateWIB, extractIsoDateWIB } from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { fetchWorkOrderFilterOptions } from '../lib/workOrders';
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

  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle: string } | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());

  const [viewportBox, setViewportBox] = useState<{ top: number; height: number } | null>(null);

  const savedScrollYRef = useRef<number>(0);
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
    if (!canVerify || !selectedWoId) return;
    setChecklist(DEFAULT_QC_CHECKLIST);
    setDecision('approve');
    setNote('');
    setFeedback(null);
    setShowDiscardConfirm(false);
    setLightbox(null);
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

  const handleToggleChecklist = (key: keyof QcChecklistState) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectPointPhoto = (pt: EvidenceGeoPoint) => {
    if (!pt.signedUrl) return;
    setLightbox({
      url: pt.signedUrl,
      title: `Foto ${pt.label}`,
      subtitle: `${formatCoords(pt.lat, pt.lng)} · ${formatAccuracy(pt.accuracyM)} · ${formatDateTimeWIB(pt.capturedAt)}`,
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
        className={`fixed inset-x-0 z-40 h-[100dvh] bg-background flex flex-col overflow-hidden ${
          viewportBox ? '' : 'top-0'
        }`}
      >
        {/* Fixed Header: tombol kembali, nomor WO, nama pelanggan, status */}
        <header className="shrink-0 bg-surface border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]">
          <div className="max-w-7xl mx-auto min-h-[56px] px-3 sm:px-5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                disabled={submitting}
                onClick={requestClose}
                aria-label="Kembali ke antrean verifikasi"
                className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] rounded-[10px] border border-border bg-surface hover:bg-hover disabled:opacity-50 inline-flex items-center justify-center text-ink shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-code text-[14px] font-semibold text-primary tabular-nums truncate leading-tight">
                  {selectedItem?.order.ticketCode || 'Memuat WO...'}
                </p>
                <p className="text-[12px] text-ink-secondary truncate leading-tight mt-0.5">
                  {selectedItem?.order.customerName || '—'}
                </p>
              </div>
            </div>
            {selectedItem && (
              <div className="shrink-0">
                <StatusText status={selectedItem.order.status} />
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Body */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-background"
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-5 py-4 space-y-4">
            {!selectedItem ? (
              loadingDeepLink || loadingDetail ? (
                <div className="border border-border bg-white rounded-[6px] p-8 text-center text-[13px] text-ink-muted">
                  Memuat data Work Order, foto bukti, dan laporan lapangan...
                </div>
              ) : (
                <div className="border border-border bg-white rounded-[6px] p-8 text-center space-y-3">
                  <p className="text-[13px] text-ink-secondary">
                    Work Order tidak ditemukan atau tidak tersedia untuk diverifikasi.
                  </p>
                  <Button variant="secondary" size="sm" onClick={closeOverlay}>
                    Kembali ke Antrean
                  </Button>
                </div>
              )
            ) : (
              <>
                {/* Info WO Terpilih */}
                <div className="border border-border bg-white rounded-[6px] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15px] font-semibold text-ink tabular-nums">
                          {selectedItem.order.ticketCode}
                        </h3>
                        <StatusText status={selectedItem.order.status} />
                        {activeReport?.status && (
                          <>
                            <span className="text-border" aria-hidden="true">·</span>
                            <span className="text-[12px] font-medium text-ink-secondary">
                              Hasil laporan: {activeReport.status}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-[13px] text-ink-secondary mt-1">
                        {selectedItem.order.customerName || '—'} ·{' '}
                        {selectedItem.order.address || 'Alamat belum diisi'}
                      </p>
                      <p className="text-[12px] text-ink-muted mt-0.5 tabular-nums">
                        {[
                          `Kontraktor: ${selectedItem.order.contractor || '—'}`,
                          `Area: ${selectedItem.order.area || '—'}`,
                          `Installer: ${selectedItem.order.installer || '—'}`,
                          `Jadwal: ${formatDateWIB(selectedItem.order.scheduledAt)}`,
                        ].join(' · ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canRescheduleSelected && selectedItem && (
                        <button
                          type="button"
                          onClick={() => setRescheduleTarget(selectedItem.order)}
                          className="h-8 px-2.5 border border-primary bg-primary hover:bg-primary-hover rounded-[6px] text-[12px] font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Reschedule</span>
                        </button>
                      )}
                      {onOpenWhatsApp && (
                        <button
                          type="button"
                          onClick={() => {
                            navigatingAwayRef.current = true;
                            onOpenWhatsApp(selectedItem.order);
                          }}
                          className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>WhatsApp</span>
                        </button>
                      )}
                      {onOpenChat && (
                        <button
                          type="button"
                          onClick={() => {
                            navigatingAwayRef.current = true;
                            onOpenChat(selectedItem.order);
                          }}
                          className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>LiveChat</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {detailError && (
                    <p className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
                      {detailError}
                    </p>
                  )}
                </div>

                {loadingDetail ? (
                  <div className="border border-border bg-white rounded-[6px] p-8 text-center text-[13px] text-ink-muted">
                    Memuat foto bukti, koordinat GPS, dan data laporan...
                  </div>
                ) : (
                  <>
                    {/* Foto Utama: Rumah, FAT, Redaman */}
                    <div className="border border-border bg-white rounded-[6px] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[13px] font-semibold text-ink">
                          Foto Utama (Rumah, FAT, Redaman)
                        </h4>
                        <span className="text-[12px] text-ink-muted tabular-nums">
                          {evidence.length} total bukti
                        </span>
                      </div>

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
                              className="border border-border rounded-[6px] overflow-hidden bg-white flex flex-col"
                            >
                              <div className="px-2.5 py-1.5 border-b border-border bg-secondary flex items-center justify-between text-[12px]">
                                <span className="font-semibold text-ink">{label}</span>
                                <span className="text-[11px] text-ink-muted">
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
                                      subtitle: `${formatCoords(record.lat, record.lng)} · ${formatAccuracy(record.accuracyM)} · ${formatDateTimeWIB(record.createdAt)}`,
                                    });
                                  }
                                }}
                                className={`aspect-[4/3] bg-hover flex items-center justify-center overflow-hidden ${
                                  broken ? 'cursor-default' : 'cursor-pointer hover:opacity-95'
                                }`}
                              >
                                {broken ? (
                                  <div className="flex flex-col items-center gap-1 text-ink-muted text-[12px]">
                                    <ImageOff className="w-5 h-5" strokeWidth={1.5} />
                                    <span>
                                      {record ? 'Gambar tidak dapat dimuat' : 'Belum diunggah'}
                                    </span>
                                  </div>
                                ) : (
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
                                )}
                              </button>
                              <div className="px-2.5 py-2 text-[11px] text-ink-secondary space-y-0.5 tabular-nums">
                                <p>Waktu: {formatDateTimeWIB(record?.createdAt)}</p>
                                <p>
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
                        <div className="pt-3 border-t border-border space-y-2">
                          <h5 className="text-[12px] font-semibold text-ink-secondary">
                            Bukti Pendukung Lainnya ({otherEvidence.length})
                          </h5>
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
                                        subtitle: `${formatDateTimeWIB(item.createdAt)} · ${formatCoords(item.lat, item.lng)}`,
                                      });
                                    }
                                  }}
                                  className="text-left border border-border rounded-[6px] overflow-hidden bg-white hover:border-ink-muted cursor-pointer disabled:cursor-default"
                                >
                                  <div className="aspect-[4/3] bg-hover flex items-center justify-center overflow-hidden">
                                    {broken ? (
                                      <ImageOff
                                        className="w-4 h-4 text-ink-muted"
                                        strokeWidth={1.5}
                                      />
                                    ) : (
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
                                    )}
                                  </div>
                                  <div className="px-2 py-1.5">
                                    <p className="text-[11px] font-medium text-ink truncate">
                                      {label}
                                    </p>
                                    <p className="text-[11px] text-ink-muted tabular-nums truncate">
                                      {formatDateTimeWIB(item.createdAt)}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Peta Lokasi Bukti (Leaflet + OpenStreetMap) */}
                    <div className="border border-border bg-white rounded-[6px] p-4 space-y-3">
                      <h4 className="text-[13px] font-semibold text-ink">
                        Lokasi Bukti di Peta (OpenStreetMap)
                      </h4>
                      <EvidenceLeafletMap
                        points={geoPoints}
                        onSelectPointPhoto={handleSelectPointPhoto}
                      />
                    </div>

                    {/* Detail Laporan Teknis + Checklist QC & Catatan */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                      {/* Data Laporan Installer */}
                      <div className="border border-border bg-white rounded-[6px] p-4 space-y-3">
                        <h4 className="text-[13px] font-semibold text-ink">
                          Data Laporan Lapangan
                        </h4>
                        {!activeReport ? (
                          <p className="text-[13px] text-ink-muted">
                            Belum ada laporan lapangan tercatat untuk Work Order ini.
                          </p>
                        ) : (
                          <dl className="divide-y divide-border text-[12px]">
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
                                label: 'Waktu Lapor',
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
                              },
                              {
                                label: 'Material',
                                value: String(
                                  activeReportExtra.materials ?? activeReportRaw.materials ?? '—',
                                ),
                              },
                              { label: 'Catatan Installer', value: activeReport.summary || '—' },
                            ].map((row) => (
                              <div key={row.label} className="py-2 flex gap-3">
                                <dt className="w-28 shrink-0 text-ink-muted">{row.label}</dt>
                                <dd
                                  className={`text-ink min-w-0 break-words whitespace-pre-wrap ${
                                    row.mono ? 'tabular-nums' : ''
                                  }`}
                                >
                                  {row.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}

                        {signatureUrl && (
                          <div className="pt-2 border-t border-border">
                            <p className="text-[12px] text-ink-muted mb-1.5">
                              Tanda Tangan Pelanggan
                            </p>
                            <div className="border border-border rounded-[6px] bg-secondary p-2 inline-block">
                              <img
                                src={signatureUrl}
                                alt="Tanda tangan pelanggan"
                                referrerPolicy="no-referrer"
                                className="h-16 w-auto object-contain"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Form Checklist QC, Tanggal Reschedule & Catatan Dispatch */}
                      <div className="border border-border bg-white rounded-[6px] p-4 space-y-4">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-[13px] font-semibold text-ink">
                              Checklist QC & Catatan
                            </h4>
                            <span className="text-[12px] text-ink-muted tabular-nums">
                              {checkedCount}/{QC_CHECKLIST_ITEMS.length} diperiksa
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-muted">
                            Checklist hanya panduan, tidak disimpan
                          </p>
                        </div>

                        <div className="space-y-2">
                          {QC_CHECKLIST_ITEMS.map((item) => (
                            <label
                              key={item.key}
                              className="flex items-start gap-2.5 p-2 border border-border rounded-[6px] hover:bg-hover cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checklist[item.key]}
                                onChange={() => handleToggleChecklist(item.key)}
                                className="mt-0.5 rounded-[4px] accent-primary"
                              />
                              <div className="min-w-0">
                                <p className="text-[12px] font-medium text-ink">{item.label}</p>
                                <p className="text-[11px] text-ink-muted">{item.hint}</p>
                              </div>
                            </label>
                          ))}
                        </div>

                        {/* Info Status Akhir & Tanggal Reschedule (hanya-baca) */}
                        <div className="space-y-2 pt-2 border-t border-border">
                          <p className="text-[12px] font-semibold text-ink">Keputusan Verifikasi</p>
                          <p className="text-[11px] text-ink-muted">
                            Pilih keputusan Approve atau Revisi pada bilah aksi di bawah layar.
                          </p>
                          {decision === 'approve' && (
                            <div className="text-[12px] text-ink-secondary bg-secondary border border-border rounded-[6px] px-3 py-2 space-y-2">
                              <p>
                                Status akhir WO mengikuti hasil laporan:{' '}
                                <span className="font-semibold text-ink">
                                  {approveOutcome.label}
                                </span>
                              </p>
                              {approveOutcome.statusKey === 'rescheduled' && (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[11px] text-ink-secondary whitespace-nowrap">
                                      Tanggal reschedule (dari laporan installer):
                                    </span>
                                    <span
                                      id="ver-reschedule-date"
                                      className="inline-flex items-center h-7 px-2.5 text-[12px] font-medium bg-white border border-border rounded-[6px] text-ink tabular-nums"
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

                        {/* Catatan */}
                        <div className="space-y-1">
                          <label
                            htmlFor="ver-note"
                            className="block text-[12px] font-medium text-ink-secondary"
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
                            className="w-full px-2.5 py-2 text-[13px] sm:text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted resize-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Riwayat Verifikasi WO Ini */}
                    <div className="border border-border bg-white rounded-[6px] p-4 space-y-2.5">
                      <h4 className="text-[13px] font-semibold text-ink">
                        Riwayat Verifikasi WO Ini
                      </h4>
                      {verificationsTableMissing ? (
                        <p className="text-[12px] text-ink-muted">
                          Tabel verifications belum tersedia di Supabase.
                        </p>
                      ) : verifications.length === 0 ? (
                        <p className="text-[12px] text-ink-muted">
                          Belum ada keputusan verifikasi sebelumnya untuk tiket ini.
                        </p>
                      ) : (
                        <ol className="divide-y divide-border border border-border rounded-[6px]">
                          {verifications.map((ver) => (
                            <li
                              key={ver.id}
                              className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 text-[12px]"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <StatusText status={ver.decision} />
                                  {ver.resultStatus && (
                                    <span className="text-ink-secondary">· {ver.resultStatus}</span>
                                  )}
                                  <span className="text-ink font-medium">
                                    · {ver.verifiedByName}
                                  </span>
                                </div>
                                {ver.note && (
                                  <p className="text-ink-secondary whitespace-pre-wrap break-words">
                                    {ver.note}
                                  </p>
                                )}
                              </div>
                              <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                                {formatDateTimeWIB(ver.createdAt)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Fixed Bottom Action Footer: Approve/Revisi & Kirim (aman saat keyboard muncul) */}
        {selectedItem && !loadingDetail && (
          <footer className="shrink-0 border-t border-border bg-surface pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.12)]">
            <div className="max-w-7xl mx-auto px-3 sm:px-5 pt-2.5 space-y-2">
              {feedback && (
                <div
                  role={feedback.kind === 'error' ? 'alert' : 'status'}
                  className={`text-[12px] rounded-[6px] border px-3 py-2 ${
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
                    className={`min-h-[44px] sm:min-h-[40px] px-3 rounded-[6px] border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      decision === 'approve'
                        ? 'border-status-done bg-status-done-bg text-status-done'
                        : 'border-border bg-white text-ink-secondary hover:bg-hover'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecision('revision')}
                    className={`min-h-[44px] sm:min-h-[40px] px-3 rounded-[6px] border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      decision === 'revision'
                        ? 'border-status-cancel bg-status-cancel-bg text-status-cancel'
                        : 'border-border bg-white text-ink-secondary hover:bg-hover'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Revisi</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={submitting || (decision === 'revision' && !note.trim())}
                  onClick={() => void handleSubmitVerification()}
                  className={`min-h-[44px] sm:min-h-[40px] w-full sm:flex-1 px-4 rounded-[6px] text-[13px] font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${
                    decision === 'approve'
                      ? 'bg-primary hover:bg-primary-hover'
                      : 'bg-status-cancel hover:opacity-95'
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

  const lightboxDialog =
    lightbox &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pratinjau foto verifikasi"
        className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        onClick={() => setLightbox(null)}
      >
        <div
          className="max-w-4xl w-full bg-white rounded-[6px] overflow-hidden border border-border"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink truncate">{lightbox.title}</p>
              <p className="text-[11px] text-ink-muted tabular-nums truncate">
                {lightbox.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={lightbox.url}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tab Baru</span>
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Tutup pratinjau"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
          <div className="bg-ink flex items-center justify-center max-h-[75vh] overflow-hidden">
            <img
              src={lightbox.url}
              alt={lightbox.title}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] w-auto object-contain"
            />
          </div>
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
