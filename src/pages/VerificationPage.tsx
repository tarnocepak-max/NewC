import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
import { MobileFilterSheet } from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { formatDateTimeWIB, formatDateWIB, extractIsoDateWIB } from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import {
  DEFAULT_QC_CHECKLIST,
  QC_CHECKLIST_ITEMS,
  extractEvidenceGeoPoints,
  fetchVerificationQueue,
  fetchWoVerificationBundle,
  getApproveOutcomeLabel,
  getEvidenceSlotDisplayLabel,
  submitVerificationRpc,
  type VerificationQueueItem,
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

const PRIORITY_SLOTS: Array<{ slot: 'customer_house' | 'fat_pole' | 'fat_attenuation'; label: string }> = [
  { slot: 'customer_house', label: 'Rumah' },
  { slot: 'fat_pole', label: 'FAT' },
  { slot: 'fat_attenuation', label: 'Redaman' },
];

export function VerificationPage({
  onOpenChat,
  onOpenWhatsApp,
  onNavigate,
  initialWoId,
}: VerificationPageProps) {
  const { accessToken } = useAuth();
  const { settings } = useSettings();
  const [queueItems, setQueueItems] = useState<VerificationQueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueState, setQueueState] = useState<'ready' | 'unconfigured' | 'error'>('ready');
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  const [includeAllStatuses, setIncludeAllStatuses] = useState(false);
  const [search, setSearch] = useState('');
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(() => new Set());

  const [selectedWoId, setSelectedWoId] = useState<string | null>(initialWoId ?? null);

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
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle: string } | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    const res = await fetchVerificationQueue({ includeAllStatuses });
    setQueueItems(res.items);
    setQueueState(res.state);
    setQueueMessage(res.message);
    setLoadingQueue(false);
  }, [includeAllStatuses]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (initialWoId) {
      setSelectedWoId(initialWoId);
    }
  }, [initialWoId]);

  const filterOptions = useMemo(() => {
    const contractors = new Set<string>();
    const areas = new Set<string>();
    const results = new Set<string>();
    for (const item of queueItems) {
      if (item.order.contractor) contractors.add(item.order.contractor);
      if (item.order.area) areas.add(item.order.area);
      const repRes = item.latestReport?.status?.trim().toLowerCase();
      if (repRes) results.add(repRes);
    }
    return {
      contractors: Array.from(contractors).sort((a, b) => a.localeCompare(b, 'id')),
      areas: Array.from(areas).sort((a, b) => a.localeCompare(b, 'id')),
      results: Array.from(results).sort((a, b) => a.localeCompare(b, 'id')),
    };
  }, [queueItems]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queueItems.filter((item) => {
      if (contractorFilter && item.order.contractor !== contractorFilter) return false;
      if (areaFilter && item.order.area !== areaFilter) return false;
      if (resultFilter && (item.latestReport?.status ?? '').trim().toLowerCase() !== resultFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.order.ticketCode} ${item.order.customerName} ${item.order.customerId} ${item.order.installer} ${item.order.area} ${item.order.contractor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [queueItems, search, contractorFilter, areaFilter, resultFilter]);

  const summaryCounts = useMemo(() => {
    let done = 0;
    let pending = 0;
    let reschedule = 0;
    let cancel = 0;
    for (const item of queueItems) {
      const r = (item.latestReport?.status ?? '').trim().toLowerCase();
      if (r === 'done' || r === 'selesai') done += 1;
      else if (r === 'pending') pending += 1;
      else if (r === 'reschedule' || r === 'rescheduled') reschedule += 1;
      else if (r === 'cancel' || r === 'cancelled' || r === 'batal') cancel += 1;
    }
    return { total: queueItems.length, done, pending, reschedule, cancel };
  }, [queueItems]);

  const selectedItem = useMemo(() => {
    if (!selectedWoId) return null;
    return queueItems.find((i) => i.order.id === selectedWoId) ?? null;
  }, [queueItems, selectedWoId]);

  // Pilih otomatis item pertama ketika daftar siap dan belum ada pilihan
  useEffect(() => {
    if (!selectedWoId && filteredQueue.length > 0) {
      setSelectedWoId(filteredQueue[0].order.id);
    }
  }, [selectedWoId, filteredQueue]);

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
    if (!selectedWoId) return;
    setChecklist(DEFAULT_QC_CHECKLIST);
    setDecision('approve');
    setNote('');
    setFeedback(null);
    void loadDetail(selectedWoId);
  }, [selectedWoId, loadDetail]);

  const activeReport = reports[0] ?? selectedItem?.latestReport ?? null;
  const activeReportRaw = (activeReport?.raw ?? {}) as Record<string, unknown>;
  const activeReportExtra =
    activeReportRaw.extra && typeof activeReportRaw.extra === 'object'
      ? (activeReportRaw.extra as Record<string, unknown>)
      : activeReportRaw;

  useEffect(() => {
    const rawDate =
      typeof activeReportRaw.reschedule_date === 'string'
        ? activeReportRaw.reschedule_date
        : typeof activeReportExtra.reschedule_date === 'string'
          ? activeReportExtra.reschedule_date
          : '';
    setRescheduleDate(rawDate ? extractIsoDateWIB(rawDate) : '');
  }, [activeReport?.id, activeReportRaw.reschedule_date, activeReportExtra.reschedule_date]);

  const geoPoints = useMemo(
    () => extractEvidenceGeoPoints(evidence, signedUrlMap),
    [evidence, signedUrlMap],
  );

  const priorityEvidenceCards = useMemo(() => {
    return PRIORITY_SLOTS.map((spec) => {
      const match =
        evidence.find((e) => e.slot === spec.slot) ?? null;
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
  const checkedCount = Object.values(checklist).filter(Boolean).length;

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
    if (!selectedItem || submitting) return;
    if (decision === 'revision' && !note.trim()) {
      setFeedback({ kind: 'error', text: 'Catatan wajib diisi saat memilih Revisi.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await submitVerificationRpc({
      woId: selectedItem.order.id,
      reportId: activeReport?.id ?? null,
      decision,
      note,
      checklist,
      rescheduleDate:
        decision === 'approve' && approveOutcome.statusKey === 'rescheduled'
          ? rescheduleDate || null
          : null,
    });
    setSubmitting(false);

    if (!res.ok) {
      setFeedback({
        kind: 'error',
        text: res.error || 'Gagal menyimpan keputusan verifikasi.',
      });
      return;
    }

    if (decision === 'revision' && settings.emailNotify.enabled && settings.emailNotify.onRevision) {
      void sendWoEmailNotification(accessToken, {
        event: 'revision',
        woId: selectedItem.order.id,
        woNumber: selectedItem.order.ticketCode,
        recipientUserId: selectedItem.order.installerId || undefined,
        recipientName: selectedItem.order.installer || undefined,
        customerName: selectedItem.order.customerName,
        contractor: selectedItem.order.contractor,
        area: selectedItem.order.area,
        appointmentDate: formatDateWIB(selectedItem.order.scheduledAt),
        note: note.trim(),
      });
    }

    const successText =
      decision === 'approve'
        ? `WO ${selectedItem.order.ticketCode} disetujui (${approveOutcome.label}) dan tercatat di laporan dispatch.`
        : `WO ${selectedItem.order.ticketCode} dikembalikan untuk revisi dan tercatat di laporan dispatch.`;

    setFeedback({ kind: 'success', text: successText });
    setNote('');
    setChecklist(DEFAULT_QC_CHECKLIST);

    await Promise.all([loadQueue(), loadDetail(selectedItem.order.id)]);
  };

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

      <section className="wo-table-shell grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
        {[
          { label: includeAllStatuses ? 'Total WO' : 'Menunggu Verifikasi', value: summaryCounts.total, tone: 'text-ink' },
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

      {/* Workspace Split: Antrean Kiri + Pemeriksaan Kanan */}
      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        {/* Panel Kiri: Daftar Antrean */}
        <aside className="space-y-2 xl:space-y-0">
          <div className="wo-table-shell overflow-hidden">
            <div className="p-3 border-b border-border bg-secondary/45 space-y-2">
              {/* Single search + mobile Filter sheet trigger */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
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
              </div>

              {/* Desktop queue filters */}
              <div className="hidden xl:grid grid-cols-2 gap-2">
                <select
                  aria-label="Filter kontraktor"
                  value={contractorFilter}
                  onChange={(e) => setContractorFilter(e.target.value)}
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
                  onChange={(e) => setAreaFilter(e.target.value)}
                  className="h-8 px-2 text-[12px] bg-surface border border-border rounded-[8px] text-ink-secondary"
                >
                  <option value="">Semua Area</option>
                  {filterOptions.areas.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hidden xl:flex items-center justify-between gap-2">
                <select
                  aria-label="Filter hasil laporan"
                  value={resultFilter}
                  onChange={(e) => setResultFilter(e.target.value)}
                  className="flex-1 h-8 px-2 text-[12px] bg-surface border border-border rounded-[8px] text-ink-secondary"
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
                  onClick={() => setIncludeAllStatuses((prev) => !prev)}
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

            {/* Desktop queue list */}
            <div className="hidden xl:block max-h-[680px] overflow-y-auto divide-y divide-border">
              {loadingQueue ? (
                <div className="p-3 space-y-2">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-[68px] rounded-[10px] skeleton-shimmer" />
                  ))}
                </div>
              ) : queueState !== 'ready' ? (
                <div className="p-4 text-[12px] text-status-cancel">
                  {queueMessage || 'Gagal memuat antrean verifikasi.'}
                </div>
              ) : filteredQueue.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-ink-muted">
                  {includeAllStatuses
                    ? 'Tidak ada Work Order yang cocok dengan filter.'
                    : 'Tidak ada Work Order yang menunggu verifikasi saat ini.'}
                </div>
              ) : (
                filteredQueue.map((item) => {
                  const isSelected = item.order.id === selectedWoId;
                  const repRes = item.latestReport?.status || '';
                  return (
                    <button
                      key={item.order.id}
                      type="button"
                      onClick={() => setSelectedWoId(item.order.id)}
                      className={`w-full text-left px-3 py-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-selected shadow-[inset_3px_0_0_0_var(--color-primary)]'
                          : 'bg-surface hover:bg-hover'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-code text-[13px] font-semibold text-primary truncate tabular-nums">
                          {item.order.ticketCode}
                        </span>
                        <StatusText status={repRes || item.order.status} />
                      </div>
                      <p className="text-[13px] font-medium text-ink truncate mt-0.5">
                        {item.order.customerName || '—'}
                      </p>
                      <p className="font-code text-[11px] text-ink-muted truncate tabular-nums">
                        {item.order.customerId || '—'}
                      </p>
                      <p className="text-[11px] text-ink-secondary truncate mt-0.5 tabular-nums">
                        {[
                          item.order.slotTime || 'Slot —',
                          item.order.area || 'Tanpa area',
                          item.order.installer || 'Tanpa installer',
                        ].join(' · ')}
                      </p>
                    </button>
                  );
                })
              )}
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
                const isSelected = item.order.id === selectedWoId;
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
                    selected={isSelected}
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
                        onClick={() => setSelectedWoId(item.order.id)}
                        className="min-h-[44px] w-full px-4 rounded-[10px] bg-primary hover:bg-primary-hover text-[13px] font-semibold text-surface cursor-pointer"
                      >
                        {isSelected ? 'Sedang Diperiksa' : 'Periksa WO'}
                      </button>
                    }
                  />
                );
              })
            )}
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
            }}
          >
            <div className="space-y-1">
              <label className="block text-[12px] font-semibold text-ink-secondary">Kontraktor</label>
              <select
                value={contractorFilter}
                onChange={(e) => setContractorFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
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
                className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
              >
                <option value="">Semua Area</option>
                {filterOptions.areas.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[12px] font-semibold text-ink-secondary">Hasil Laporan</label>
              <select
                value={resultFilter}
                onChange={(e) => setResultFilter(e.target.value)}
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
              onClick={() => setIncludeAllStatuses((prev) => !prev)}
              className={`w-full min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold cursor-pointer ${
                includeAllStatuses
                  ? 'border-lilac bg-selected text-primary'
                  : 'border-border bg-surface text-ink-secondary hover:bg-hover'
              }`}
            >
              {includeAllStatuses ? 'Menampilkan: Semua Status' : 'Menampilkan: Antrean Aktif'}
            </button>
          </MobileFilterSheet>
        </aside>

        {/* Panel Kanan: Inspeksi Bukti, Peta, Checklist QC & Keputusan */}
        <section className="min-w-0 space-y-4">
          {!selectedItem ? (
            <div className="border border-border bg-white rounded-[6px] p-10 text-center text-[13px] text-ink-muted">
              Pilih salah satu Work Order di daftar sebelah kiri untuk memeriksa foto bukti, peta lokasi, dan mengisi verifikasi QC.
            </div>
          ) : (
            <>
              {/* Header WO Terpilih */}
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
                      {selectedItem.order.customerName || '—'} · {selectedItem.order.address || 'Alamat belum diisi'}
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

                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenWhatsApp && (
                      <button
                        type="button"
                        onClick={() => onOpenWhatsApp(selectedItem.order)}
                        className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>WhatsApp</span>
                      </button>
                    )}
                    {onOpenChat && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(selectedItem.order)}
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
                                  <span>{record ? 'Gambar tidak dapat dimuat' : 'Belum diunggah'}</span>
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
                                GPS: {hasGeo ? formatCoords(record?.lat, record?.lng) : 'Tidak ada koordinat'}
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
                                    <ImageOff className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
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

                  {/* Detail Laporan Teknis + Checklist QC & Keputusan */}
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
                            { label: 'Pengirim', value: activeReport.author || selectedItem.order.installer || '—' },
                            { label: 'Waktu Lapor', value: formatDateTimeWIB(activeReport.createdAt), mono: true },
                            { label: 'SN ONT', value: String(activeReportExtra.sn_ont ?? activeReportRaw.sn_ont ?? '—'), mono: true },
                            {
                              label: 'OPM (dBm)',
                              value:
                                activeReportExtra.opm_dbm !== undefined && activeReportExtra.opm_dbm !== null
                                  ? `${activeReportExtra.opm_dbm} dBm`
                                  : '—',
                              mono: true,
                            },
                            { label: 'Tindakan', value: String(activeReportExtra.action_taken ?? activeReportRaw.action_taken ?? '—') },
                            { label: 'Material', value: String(activeReportExtra.materials ?? activeReportRaw.materials ?? '—') },
                            { label: 'Catatan Installer', value: activeReport.summary || '—' },
                          ].map((row) => (
                            <div key={row.label} className="py-2 flex gap-3">
                              <dt className="w-28 shrink-0 text-ink-muted">{row.label}</dt>
                              <dd className={`text-ink min-w-0 break-words whitespace-pre-wrap ${row.mono ? 'tabular-nums' : ''}`}>
                                {row.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {signatureUrl && (
                        <div className="pt-2 border-t border-border">
                          <p className="text-[12px] text-ink-muted mb-1.5">Tanda Tangan Pelanggan</p>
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

                    {/* Form Checklist QC & Keputusan Verifikasi */}
                    <div className="border border-border bg-white rounded-[6px] p-4 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[13px] font-semibold text-ink">
                          Checklist QC & Keputusan
                        </h4>
                        <span className="text-[12px] text-ink-muted tabular-nums">
                          {checkedCount}/{QC_CHECKLIST_ITEMS.length} diperiksa
                        </span>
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

                      {/* Pilihan Keputusan */}
                      <div className="space-y-2 pt-2 border-t border-border">
                        <p className="text-[12px] font-semibold text-ink">Keputusan Verifikasi</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDecision('approve')}
                            className={`h-9 px-3 rounded-[6px] border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                              decision === 'approve'
                                ? 'border-status-done bg-status-done-bg text-status-done'
                                : 'border-border bg-white text-ink-secondary hover:bg-hover'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDecision('revision')}
                            className={`h-9 px-3 rounded-[6px] border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                              decision === 'revision'
                                ? 'border-status-cancel bg-status-cancel-bg text-status-cancel'
                                : 'border-border bg-white text-ink-secondary hover:bg-hover'
                            }`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Revisi</span>
                          </button>
                        </div>

                        {decision === 'approve' && (
                          <div className="text-[12px] text-ink-secondary bg-secondary border border-border rounded-[6px] px-3 py-2 space-y-2">
                            <p>
                              Status akhir WO mengikuti hasil laporan:{' '}
                              <span className="font-semibold text-ink">{approveOutcome.label}</span>
                            </p>
                            {approveOutcome.statusKey === 'rescheduled' && (
                              <div className="flex items-center gap-2">
                                <label htmlFor="ver-reschedule-date" className="text-[11px] text-ink-secondary whitespace-nowrap">
                                  Tanggal jadwal baru:
                                </label>
                                <input
                                  id="ver-reschedule-date"
                                  type="date"
                                  value={rescheduleDate}
                                  onChange={(e) => setRescheduleDate(e.target.value)}
                                  className="h-7 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Catatan */}
                      <div className="space-y-1">
                        <label htmlFor="ver-note" className="block text-[12px] font-medium text-ink-secondary">
                          Catatan Dispatch {decision === 'revision' ? '(wajib untuk revisi)' : '(opsional)'}
                        </label>
                        <textarea
                          id="ver-note"
                          rows={3}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder={
                            decision === 'revision'
                              ? 'Tuliskan bagian mana yang perlu diperbaiki teknisi...'
                              : 'Tambahkan catatan pemeriksaan bila diperlukan...'
                          }
                          className="w-full px-2.5 py-2 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted resize-none"
                        />
                      </div>

                      {feedback && (
                        <div
                          className={`text-[12px] rounded-[6px] border px-3 py-2 ${
                            feedback.kind === 'success'
                              ? 'bg-status-done-bg border-status-done-border text-status-done'
                              : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                          }`}
                        >
                          {feedback.text}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={submitting || (decision === 'revision' && !note.trim())}
                        onClick={() => void handleSubmitVerification()}
                        className={`w-full h-9 px-4 rounded-[6px] text-[13px] font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                          decision === 'approve'
                            ? 'bg-primary hover:bg-primary-hover'
                            : 'bg-status-cancel hover:bg-status-cancel'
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
                          <li key={ver.id} className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 text-[12px]">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <StatusText status={ver.decision} />
                                {ver.resultStatus && (
                                  <span className="text-ink-secondary">· {ver.resultStatus}</span>
                                )}
                                <span className="text-ink font-medium">· {ver.verifiedByName}</span>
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
        </section>
      </div>

      {/* Lightbox Foto */}
      {lightbox && (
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
                <p className="text-[11px] text-ink-muted tabular-nums truncate">{lightbox.subtitle}</p>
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
        </div>
      )}
    </div>
  );
}
