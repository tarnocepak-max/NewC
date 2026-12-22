import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  ScanBarcode,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../lib/date';
import { buildGoogleMapsUrl, formatAccuracy, formatCoords, formatWorkDuration } from '../../lib/geo';
import { buildWhatsAppUrl } from '../../lib/whatsapp';
import { getDraftByWoId, saveDraft } from '../../lib/installerDb';
import {
  CHECKIN_KIND,
  CHECKIN_SLOT,
  EVIDENCE_SLOTS,
  fetchDroplists,
  fetchEvidenceForWo,
  isRevisionWorkOrder,
  queueEvidencePhoto,
  submitOrQueueReport,
} from '../../lib/installerOps';
import type {
  DroplistItem,
  EvidenceRecord,
  EvidenceSlot,
  InstallerStepId,
  InstallerWoDraft,
  QueuedUploadItem,
  ReportResultType,
  SpeedtestMeta,
  WorkOrderRow,
} from '../../types/app';
import { WatermarkCameraModal, type WatermarkCameraResult } from './WatermarkCameraModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SignaturePad } from './SignaturePad';
import { SignedEvidenceImage } from './SignedEvidenceImage';
import { InstallerWoChat } from './InstallerWoChat';
import { SyncStatusBanner } from './SyncStatusBanner';

interface InstallerWoFlowProps {
  order: WorkOrderRow;
  onBack: () => void;
  onCompleted: () => void;
}

const STEP_ORDER: Array<{ id: InstallerStepId; label: string }> = [
  { id: 'detail', label: 'Detail' },
  { id: 'checkin', label: 'Check-in' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'technical', label: 'Teknis' },
  { id: 'result', label: 'Hasil' },
  { id: 'summary', label: 'Ringkasan' },
];

const RESULT_OPTIONS: Array<{ value: ReportResultType; label: string; group: string }> = [
  { value: 'done', label: 'Complete (Done)', group: 'Selesai' },
  { value: 'pending', label: 'Unsuccess — Pending', group: 'Unsuccess' },
  { value: 'reschedule', label: 'Unsuccess — Reschedule', group: 'Unsuccess' },
  { value: 'cancel', label: 'Unsuccess — Cancel', group: 'Unsuccess' },
];

function createEmptyDraft(woId: string): InstallerWoDraft {
  return {
    woId,
    step: 'detail',
    snOnt: '',
    opmDbm: '',
    actionTaken: '',
    materials: '',
    result: '',
    reasonId: '',
    rescheduleDate: '',
    note: '',
    speedtestDownload: '',
    speedtestUpload: '',
    speedtestPing: '',
    signatureBlob: null,
    signatureUpdatedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function InstallerWoFlow({ order, onBack, onCompleted }: InstallerWoFlowProps) {
  const { user } = useAuth();
  const { syncSnapshot, isOnline } = useInstallerRuntime();
  const installerName = user?.fullName || user?.email || 'Installer';

  const [draft, setDraft] = useState<InstallerWoDraft>(() => createEmptyDraft(order.id));
  const [draftLoaded, setDraftLoaded] = useState(false);

  const [remoteEvidence, setRemoteEvidence] = useState<EvidenceRecord[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(true);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const [droplists, setDroplists] = useState<DroplistItem[]>([]);
  const [droplistFromCache, setDroplistFromCache] = useState(false);

  const [cameraTarget, setCameraTarget] = useState<{
    kind: 'checkin' | 'evidence';
    slot: EvidenceSlot;
    title: string;
  } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error' | 'info'; text: string } | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Load persisted IndexedDB draft
  useEffect(() => {
    let active = true;
    setDraftLoaded(false);
    void getDraftByWoId(order.id).then((saved) => {
      if (!active) return;
      if (saved) {
        setDraft(saved);
      } else {
        setDraft(createEmptyDraft(order.id));
      }
      setDraftLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [order.id]);

  // Auto-save draft whenever modified
  useEffect(() => {
    if (!draftLoaded) return;
    const handle = window.setTimeout(() => {
      void saveDraft({ ...draft, updatedAt: new Date().toISOString() });
    }, 200);
    return () => window.clearTimeout(handle);
  }, [draft, draftLoaded]);

  const loadEvidence = useCallback(async () => {
    setEvidenceLoading(true);
    const res = await fetchEvidenceForWo(order.id);
    setRemoteEvidence(res.items);
    setEvidenceError(res.error);
    setEvidenceLoading(false);
  }, [order.id]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  // Refresh evidence when sync finishes
  useEffect(() => {
    if (!syncSnapshot.syncing && syncSnapshot.lastSyncAt) {
      void loadEvidence();
    }
  }, [loadEvidence, syncSnapshot.lastSyncAt, syncSnapshot.syncing]);

  useEffect(() => {
    let active = true;
    void fetchDroplists().then((res) => {
      if (!active) return;
      setDroplists(res.items);
      setDroplistFromCache(res.fromCache);
    });
    return () => {
      active = false;
    };
  }, []);

  const queuedForThisWo = useMemo(
    () =>
      syncSnapshot.uploads.filter(
        (u) => u.woId === order.id && u.itemType === 'evidence',
      ),
    [order.id, syncSnapshot.uploads],
  );

  const queuedReportForThisWo = useMemo(
    () => syncSnapshot.reports.find((r) => r.woId === order.id) ?? null,
    [order.id, syncSnapshot.reports],
  );

  // Merge remote evidence + pending offline queue per slot
  const slotItemsMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{ source: 'remote'; record: EvidenceRecord } | { source: 'queue'; item: QueuedUploadItem }>
    >();
    const add = (
      key: string,
      entry: { source: 'remote'; record: EvidenceRecord } | { source: 'queue'; item: QueuedUploadItem },
    ) => {
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    };
    for (const q of queuedForThisWo) {
      const key = q.kind === 'checkin' ? CHECKIN_SLOT : String(q.slot || '');
      add(key, { source: 'queue', item: q });
    }
    for (const r of remoteEvidence) {
      const key = r.kind === 'checkin' ? CHECKIN_SLOT : String(r.slot || '');
      add(key, { source: 'remote', record: r });
    }
    return map;
  }, [queuedForThisWo, remoteEvidence]);

  const hasCheckin = useMemo(() => {
    const list = slotItemsMap.get(CHECKIN_SLOT) ?? [];
    if (list.length > 0) return true;
    return remoteEvidence.some((r) => r.kind === 'checkin') || queuedForThisWo.some((q) => q.kind === 'checkin');
  }, [queuedForThisWo, remoteEvidence, slotItemsMap]);

  const checkinStartIso = useMemo(() => {
    const remoteCheckins = remoteEvidence
      .filter((r) => r.kind === 'checkin')
      .map((r) => (typeof r.meta?.captured_at_iso === 'string' ? r.meta.captured_at_iso : r.createdAt))
      .filter((v): v is string => Boolean(v));
    const queuedCheckins = queuedForThisWo
      .filter((q) => q.kind === 'checkin')
      .map((q) => (typeof q.meta?.captured_at_iso === 'string' ? q.meta.captured_at_iso : q.createdAt))
      .filter((v): v is string => Boolean(v));
    const all = [...remoteCheckins, ...queuedCheckins].sort();
    return all[0] ?? null;
  }, [queuedForThisWo, remoteEvidence]);

  const hasSlot = useCallback(
    (slot: EvidenceSlot) => (slotItemsMap.get(slot)?.length ?? 0) > 0,
    [slotItemsMap],
  );

  const missingRequiredForDone = useMemo(() => {
    const missing: string[] = [];
    if (!hasCheckin) missing.push('Check-in (foto rumah)');
    if (!hasSlot('fat_pole')) missing.push('Foto wajib: fat_pole');
    if (!hasSlot('fat_attenuation')) missing.push('Foto wajib: fat_attenuation');
    return missing;
  }, [hasCheckin, hasSlot]);

  const validationErrors = useMemo(() => {
    const errs: string[] = [];
    if (!draft.result) {
      errs.push('Pilih hasil laporan (Complete / Pending / Reschedule / Cancel).');
      return errs;
    }
    if (draft.result === 'done') {
      errs.push(...missingRequiredForDone);
    } else if (draft.result === 'pending') {
      if (!hasCheckin) errs.push('Hasil Pending wajib melakukan Check-in (foto rumah).');
    }
    if (draft.result === 'reschedule' && !draft.rescheduleDate.trim()) {
      errs.push('Tanggal jadwal ulang wajib diisi untuk hasil Reschedule.');
    }
    if (!draft.note.trim()) {
      errs.push('Catatan laporan (p_note) wajib diisi.');
    }
    return errs;
  }, [draft.note, draft.rescheduleDate, draft.result, hasCheckin, missingRequiredForDone]);

  const filteredDroplists = useMemo(() => {
    if (!draft.result) return [];
    return droplists.filter(
      (d) => d.active && d.result.trim().toLowerCase() === draft.result,
    );
  }, [draft.result, droplists]);

  const selectedReason = useMemo(
    () => droplists.find((d) => d.id === draft.reasonId) ?? null,
    [draft.reasonId, droplists],
  );

  const updateDraft = useCallback((patch: Partial<InstallerWoDraft>) => {
    setDraft((prev) => ({
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const currentStepIdx = STEP_ORDER.findIndex((s) => s.id === draft.step);
  const goToStep = (step: InstallerStepId) => {
    setFeedback(null);
    updateDraft({ step });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoCaptured = async (result: WatermarkCameraResult) => {
    const target = cameraTarget;
    setCameraTarget(null);
    if (!target) return;

    let speedtest: SpeedtestMeta | undefined;
    if (target.slot === 'speedtest') {
      speedtest = {
        download_mbps: parseOptionalNumber(draft.speedtestDownload),
        upload_mbps: parseOptionalNumber(draft.speedtestUpload),
        ping_ms: parseOptionalNumber(draft.speedtestPing),
      };
    }

    setFeedback({ type: 'info', text: 'Menyimpan foto...' });
    const res = await queueEvidencePhoto({
      woId: order.id,
      woNumber: order.ticketCode,
      kind: target.kind,
      slot: target.slot,
      blob: result.blob,
      fix: result.fix,
      installerName,
      speedtest,
    });

    if (res.syncedImmediately) {
      setFeedback({ type: 'ok', text: `Foto ${target.title} berhasil diunggah.` });
      await loadEvidence();
    } else if (res.error) {
      setFeedback({
        type: 'info',
        text: `Foto ${target.title} disimpan di antrean offline dan akan dikirim ulang otomatis. (${res.error})`,
      });
    } else {
      setFeedback({
        type: 'info',
        text: `Offline: Foto ${target.title} disimpan di IndexedDB dengan waktu & GPS asli.`,
      });
    }
  };

  const handleSubmitFinal = async () => {
    if (validationErrors.length > 0 || !draft.result || submitting) return;
    setSubmitting(true);
    setFeedback(null);

    const res = await submitOrQueueReport({
      woId: order.id,
      woNumber: order.ticketCode,
      pResult: draft.result,
      pNote: draft.note.trim(),
      pDate: draft.result === 'reschedule' ? draft.rescheduleDate.trim() : null,
      reasonId: draft.reasonId || null,
      actionTaken: draft.actionTaken.trim() || null,
      materials: draft.materials.trim() || null,
      opmDbm: parseOptionalNumber(draft.opmDbm),
      snOnt: draft.snOnt.trim() || null,
      signatureBlob: draft.signatureBlob,
      pendingUploadIdsForWo: queuedForThisWo.map((q) => q.id),
    });

    setSubmitting(false);

    if (res.ok && !res.queuedOffline) {
      setFeedback({ type: 'ok', text: 'Laporan berhasil dikirim ke server.' });
      window.setTimeout(() => onCompleted(), 600);
      return;
    }

    if (res.ok && res.queuedOffline) {
      setFeedback({
        type: 'info',
        text: 'Laporan disimpan di antrean offline IndexedDB dan akan dikirim ulang otomatis saat online.',
      });
      window.setTimeout(() => onCompleted(), 900);
      return;
    }

    setFeedback({
      type: 'error',
      text: res.error || 'Laporan masuk antrean sinkronisasi karena gagal terkirim.',
    });
  };

  const primaryPhone = order.phone1 || order.phone2 || order.phone3 || '';
  const allPhones = [order.phone1, order.phone2, order.phone3].filter(Boolean);
  const fullAddress = [order.address, order.streetAlt, order.clusterName, order.area]
    .filter(Boolean)
    .join(', ');
  const mapsUrl = buildGoogleMapsUrl({
    address: order.address,
    streetAlt: order.streetAlt,
    clusterName: order.clusterName,
    area: order.area,
  });
  const waUrl = buildWhatsAppUrl(
    primaryPhone,
    `Halo ${order.customerName || 'Pelanggan'}, saya ${installerName} dari MoraJaws terkait instalasi WO ${order.ticketCode}.`,
  );
  const revision = isRevisionWorkOrder(order);

  const handleBottomPrimary = () => {
    if (draft.step === 'summary') {
      void handleSubmitFinal();
      return;
    }
    const next = STEP_ORDER[currentStepIdx + 1];
    if (next) goToStep(next.id);
  };

  const bottomPrimaryLabel = (() => {
    switch (draft.step) {
      case 'detail':
        return 'Lanjut ke Check-in Foto';
      case 'checkin':
        return hasCheckin ? 'Lanjut ke Evidence' : 'Lewati & Lanjut ke Evidence';
      case 'evidence':
        return 'Lanjut ke Laporan Teknis';
      case 'technical':
        return 'Lanjut ke Hasil Laporan';
      case 'result':
        return 'Lihat Ringkasan';
      case 'summary':
        if (submitting) return 'Mengirim...';
        if (!isOnline) return 'Simpan ke Antrean Offline';
        return 'Kirim Laporan';
    }
  })();

  const bottomDisabled =
    draft.step === 'summary' ? submitting || validationErrors.length > 0 : false;

  return (
    <div className="space-y-4 pb-24">
      {/* Header WO + Back */}
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali ke Tugas Saya"
          className="min-w-[44px] min-h-[44px] rounded-[6px] border border-border bg-white hover:bg-hover flex items-center justify-center text-ink-secondary shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-ink">
            <span className="tabular-nums truncate">{order.ticketCode}</span>
            {revision && (
              <>
                <span className="text-border" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12px] font-semibold text-status-cancel">Revisi</span>
              </>
            )}
          </div>
          <p className="text-[12px] text-ink-secondary truncate tabular-nums">
            {order.customerName || '—'} · Slot {order.slotTime || '—'} · Durasi{' '}
            {formatWorkDuration(checkinStartIso, nowMs)}
          </p>
        </div>
      </div>

      {/* Step Indicator */}
      <nav aria-label="Tahap pengerjaan WO" className="grid grid-cols-6 gap-1">
        {STEP_ORDER.map((step, idx) => {
          const active = draft.step === step.id;
          const past = idx < currentStepIdx;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => goToStep(step.id)}
              className={`min-h-[40px] px-1 rounded-[6px] text-[11px] font-medium text-center border cursor-pointer truncate ${
                active
                  ? 'bg-primary border-primary text-white'
                  : past
                    ? 'bg-secondary border-lilac-soft text-primary'
                    : 'bg-white border-border text-ink-secondary'
              }`}
            >
              {idx + 1}. {step.label}
            </button>
          );
        })}
      </nav>

      {/* Missing required warning strip */}
      {missingRequiredForDone.length > 0 && draft.step !== 'summary' && (
        <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[6px] px-3 py-2 text-[12px]">
          Syarat wajib untuk Complete belum lengkap: {missingRequiredForDone.join(', ')}.
        </div>
      )}

      {queuedReportForThisWo && (
        <div className="border border-lilac-soft bg-secondary text-deep rounded-[6px] px-3 py-2 text-[12px]">
          WO ini sudah memiliki laporan ({queuedReportForThisWo.pResult}) di antrean sinkronisasi offline.
        </div>
      )}

      <SyncStatusBanner />

      {feedback && (
        <div
          className={`border rounded-[6px] px-3 py-2 text-[13px] ${
            feedback.type === 'ok'
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : feedback.type === 'error'
                ? 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                : 'bg-secondary border-lilac-soft text-deep'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* ---------------- STEP 1: DETAIL WO ---------------- */}
      {draft.step === 'detail' && (
        <div className="space-y-4">
          <section className="bg-white border border-border rounded-[6px] p-4 space-y-3">
            <div className="space-y-1">
              <p className="text-[12px] text-ink-muted">Pelanggan</p>
              <p className="text-[16px] font-semibold text-ink">
                {order.customerName || '—'}
              </p>
              <p className="text-[12px] text-ink-secondary tabular-nums">
                ID: {order.customerId || '—'} · Status: {order.status} ·{' '}
                {formatDateWIB(order.scheduledAt)} · Slot {order.slotTime || '—'}
              </p>
            </div>

            <div className="border-t border-border pt-3 space-y-1">
              <p className="text-[12px] text-ink-muted">Alamat</p>
              <p className="text-[14px] text-ink leading-5">{fullAddress || '—'}</p>
            </div>

            <div className="border-t border-border pt-3 grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <p className="text-[12px] text-ink-muted">Jaringan</p>
                <p className="font-medium text-ink tabular-nums">
                  FDT {order.fdtCode || '—'} / FAT {order.fatCode || '—'}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-ink-muted">Kategori / Durasi</p>
                <p className="font-medium text-ink tabular-nums">
                  {order.serviceType || '—'} · {formatWorkDuration(checkinStartIso, nowMs)}
                </p>
              </div>
            </div>

            {allPhones.length > 0 && (
              <div className="border-t border-border pt-3 space-y-1">
                <p className="text-[12px] text-ink-muted">Nomor Telepon</p>
                <p className="text-[13px] text-ink tabular-nums">{allPhones.join(' · ')}</p>
              </div>
            )}

            <div className="border-t border-border pt-3 grid grid-cols-3 gap-2">
              <a
                href={primaryPhone ? `tel:${primaryPhone}` : undefined}
                aria-disabled={!primaryPhone}
                className={`min-h-[44px] px-2 rounded-[6px] border border-border text-[13px] font-medium flex items-center justify-center gap-1.5 ${
                  primaryPhone
                    ? 'bg-white hover:bg-hover text-ink'
                    : 'bg-hover text-ink-muted pointer-events-none'
                }`}
              >
                <Phone className="w-4 h-4" strokeWidth={1.75} />
                <span>Telepon</span>
              </a>
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-2 rounded-[6px] border border-border bg-white hover:bg-hover text-status-done text-[13px] font-medium flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>WhatsApp</span>
              </a>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-2 rounded-[6px] border border-border bg-white hover:bg-hover text-primary text-[13px] font-medium flex items-center justify-center gap-1.5"
              >
                <MapPin className="w-4 h-4" strokeWidth={1.75} />
                <span>Maps</span>
                <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
              </a>
            </div>
          </section>

          <InstallerWoChat woId={order.id} />
        </div>
      )}

      {/* ---------------- STEP 2: CHECK-IN FOTO ---------------- */}
      {draft.step === 'checkin' && (
        <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
          <div className="space-y-1">
            <h2 className="text-[15px] font-semibold text-ink">
              Check-in Foto Rumah Pelanggan
            </h2>
            <p className="text-[13px] text-ink-secondary">
              Ambil foto tampak depan rumah pelanggan langsung dari kamera aplikasi (tanpa galeri).
              Otomatis disimpan sebagai <span className="font-mono text-[12px]">kind=checkin</span>{' '}
              dan <span className="font-mono text-[12px]">slot=customer_house</span>.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px] border-t border-b border-border py-2.5">
            <span className="text-ink-secondary">Status Check-in</span>
            <span className={`font-semibold ${hasCheckin ? 'text-status-done' : 'text-status-cancel'}`}>
              {hasCheckin
                ? `Sudah check-in · Durasi ${formatWorkDuration(checkinStartIso, nowMs)}`
                : 'Belum check-in'}
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              setCameraTarget({
                kind: CHECKIN_KIND,
                slot: CHECKIN_SLOT,
                title: 'Check-in Foto Rumah',
              })
            }
            className="w-full min-h-[48px] px-4 rounded-[6px] border border-primary bg-secondary hover:bg-hover text-primary text-[14px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" strokeWidth={1.75} />
            <span>{hasCheckin ? 'Ambil Ulang Foto Check-in' : 'Buka Kamera Check-in'}</span>
          </button>

          {evidenceLoading && <p className="text-[12px] text-ink-muted">Memuat foto check-in...</p>}
          {evidenceError && <p className="text-[12px] text-status-cancel">{evidenceError}</p>}

          {(slotItemsMap.get(CHECKIN_SLOT) ?? []).length > 0 && (
            <div className="space-y-3">
              {(slotItemsMap.get(CHECKIN_SLOT) ?? []).map((entry) => {
                if (entry.source === 'queue') {
                  return (
                    <div
                      key={entry.item.id}
                      className="border border-status-pending-border rounded-[6px] overflow-hidden bg-status-pending-bg"
                    >
                      <SignedEvidenceImage blob={entry.item.blob} alt="Foto check-in antrean" />
                      <div className="px-3 py-2 text-[12px] text-status-pending tabular-nums">
                        Menunggu sinkron · {formatDateTimeWIB(entry.item.createdAt)} ·{' '}
                        {formatCoords(entry.item.lat, entry.item.lng)} ({formatAccuracy(entry.item.accuracyM)})
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={entry.record.id}
                    className="border border-border rounded-[6px] overflow-hidden bg-white"
                  >
                    <SignedEvidenceImage
                      storagePath={entry.record.storagePath}
                      alt="Foto check-in rumah pelanggan"
                    />
                    <div className="px-3 py-2 text-[12px] text-ink-secondary tabular-nums">
                      Tersimpan · {entry.record.createdAt ? formatDateTimeWIB(entry.record.createdAt) : '—'} ·{' '}
                      {formatCoords(entry.record.lat, entry.record.lng)} ({formatAccuracy(entry.record.accuracyM)})
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---------------- STEP 3: EVIDENCE PER SLOT ---------------- */}
      {draft.step === 'evidence' && (
        <div className="space-y-3">
          {EVIDENCE_SLOTS.map((def) => {
            const entries = slotItemsMap.get(def.slot) ?? [];
            const filled = entries.length > 0;
            return (
              <section
                key={def.slot}
                className="bg-white border border-border rounded-[6px] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                      <span>{def.label}</span>
                      <span className="text-border" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-[12px] font-medium ${
                          def.requiredForDone
                            ? filled
                              ? 'text-status-done'
                              : 'text-status-cancel'
                            : 'text-ink-muted'
                        }`}
                      >
                        {def.requiredForDone
                          ? filled
                            ? 'Wajib · Terisi'
                            : 'Wajib · Belum diisi'
                          : def.isKendala
                            ? 'Kendala'
                            : filled
                              ? 'Opsional · Terisi'
                              : 'Opsional'}
                      </span>
                    </div>
                    <p className="text-[12px] text-ink-secondary">{def.description}</p>
                    <p className="text-[11px] font-mono text-ink-muted">slot={def.slot}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setCameraTarget({
                        kind: 'evidence',
                        slot: def.slot,
                        title: def.label,
                      })
                    }
                    className="min-h-[44px] px-3 rounded-[6px] border border-border bg-white hover:bg-hover text-[13px] font-medium text-ink inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" strokeWidth={1.75} />
                    <span>{filled ? 'Tambah' : 'Foto'}</span>
                  </button>
                </div>

                {def.isSpeedtest && (
                  <div className="grid grid-cols-3 gap-2 border-t border-border pt-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-ink-secondary">Download (Mbps)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={draft.speedtestDownload}
                        onChange={(e) => updateDraft({ speedtestDownload: e.target.value })}
                        placeholder="0"
                        className="w-full min-h-[40px] px-2.5 rounded-[6px] border border-border text-[13px] tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-ink-secondary">Upload (Mbps)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={draft.speedtestUpload}
                        onChange={(e) => updateDraft({ speedtestUpload: e.target.value })}
                        placeholder="0"
                        className="w-full min-h-[40px] px-2.5 rounded-[6px] border border-border text-[13px] tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-ink-secondary">Ping (ms)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        value={draft.speedtestPing}
                        onChange={(e) => updateDraft({ speedtestPing: e.target.value })}
                        placeholder="0"
                        className="w-full min-h-[40px] px-2.5 rounded-[6px] border border-border text-[13px] tabular-nums"
                      />
                    </label>
                  </div>
                )}

                {entries.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {entries.map((entry) => {
                      if (entry.source === 'queue') {
                        return (
                          <div
                            key={entry.item.id}
                            className="border border-status-pending-border rounded-[6px] overflow-hidden bg-status-pending-bg"
                          >
                            <SignedEvidenceImage
                              blob={entry.item.blob}
                              alt={`Foto ${def.label} menunggu sinkron`}
                              className="w-full h-28 object-cover"
                            />
                            <p className="px-2 py-1 text-[11px] text-status-pending truncate">
                              Antrean offline
                            </p>
                          </div>
                        );
                      }
                      const sp =
                        entry.record.meta?.speedtest &&
                        typeof entry.record.meta.speedtest === 'object'
                          ? (entry.record.meta.speedtest as SpeedtestMeta)
                          : null;
                      return (
                        <div
                          key={entry.record.id}
                          className="border border-border rounded-[6px] overflow-hidden bg-white"
                        >
                          <SignedEvidenceImage
                            storagePath={entry.record.storagePath}
                            alt={`Foto ${def.label}`}
                            className="w-full h-28 object-cover"
                          />
                          <p className="px-2 py-1 text-[11px] text-ink-secondary truncate tabular-nums">
                            {sp
                              ? `DL ${sp.download_mbps ?? '—'} · UL ${sp.upload_mbps ?? '—'} · ${sp.ping_ms ?? '—'}ms`
                              : entry.record.createdAt
                                ? formatDateTimeWIB(entry.record.createdAt)
                                : 'Tersimpan'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* ---------------- STEP 4: LAPORAN TEKNIS ---------------- */}
      {draft.step === 'technical' && (
        <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="sn-ont" className="block text-[13px] font-medium text-ink">
              SN / MAC ONT
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sn-ont"
                type="text"
                value={draft.snOnt}
                onChange={(e) => updateDraft({ snOnt: e.target.value })}
                placeholder="Scan barcode atau ketik manual..."
                className="flex-1 min-h-[44px] px-3 rounded-[6px] border border-border text-[14px] font-mono text-ink"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[44px] px-3.5 rounded-[6px] bg-primary hover:bg-primary-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <ScanBarcode className="w-4 h-4" strokeWidth={1.75} />
                <span>Scan</span>
              </button>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">Redaman OPM (dBm)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.opmDbm}
              onChange={(e) => updateDraft({ opmDbm: e.target.value })}
              placeholder="Contoh: -18.5"
              className="w-full min-h-[44px] px-3 rounded-[6px] border border-border text-[14px] tabular-nums text-ink"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">Tindakan</span>
            <textarea
              rows={3}
              value={draft.actionTaken}
              onChange={(e) => updateDraft({ actionTaken: e.target.value })}
              placeholder="Jelaskan tindakan instalasi / perbaikan..."
              className="w-full px-3 py-2.5 rounded-[6px] border border-border text-[14px] text-ink"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">Material</span>
            <textarea
              rows={3}
              value={draft.materials}
              onChange={(e) => updateDraft({ materials: e.target.value })}
              placeholder="Contoh: Dropcore 100m, 2x fast connector, 1x rosette..."
              className="w-full px-3 py-2.5 rounded-[6px] border border-border text-[14px] text-ink"
            />
          </label>

          <div className="border-t border-border pt-4">
            <SignaturePad
              existingBlob={draft.signatureBlob}
              onChange={(blob) =>
                updateDraft({
                  signatureBlob: blob,
                  signatureUpdatedAt: blob ? new Date().toISOString() : null,
                })
              }
            />
          </div>
        </section>
      )}

      {/* ---------------- STEP 5: HASIL & CATATAN ---------------- */}
      {draft.step === 'result' && (
        <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-ink">Hasil Pekerjaan</p>
            <div className="space-y-2">
              {RESULT_OPTIONS.map((opt) => {
                const selected = draft.result === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      updateDraft({
                        result: opt.value,
                        reasonId: '',
                        rescheduleDate: opt.value === 'reschedule' ? draft.rescheduleDate : '',
                      })
                    }
                    className={`w-full min-h-[48px] px-3.5 rounded-[6px] border text-left text-[14px] font-medium flex items-center justify-between cursor-pointer ${
                      selected
                        ? 'bg-secondary border-primary text-primary'
                        : 'bg-white border-border text-ink hover:bg-hover'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected && <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />}
                  </button>
                );
              })}
            </div>
          </div>

          {draft.result && (
            <label className="block space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">
                Alasan (droplists)
                {droplistFromCache ? ' · dari cache offline' : ''}
              </span>
              <select
                value={draft.reasonId}
                onChange={(e) => updateDraft({ reasonId: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-[6px] border border-border bg-white text-[14px] text-ink"
              >
                <option value="">
                  {filteredDroplists.length > 0
                    ? '— Pilih alasan —'
                    : 'Tidak ada alasan aktif untuk hasil ini'}
                </option>
                {filteredDroplists.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.reason}
                  </option>
                ))}
              </select>
              {selectedReason?.remark && (
                <p className="text-[12px] text-ink-secondary">{selectedReason.remark}</p>
              )}
            </label>
          )}

          {draft.result === 'reschedule' && (
            <label className="block space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">
                Tanggal Jadwal Ulang (Wajib)
              </span>
              <input
                type="date"
                min={getTodayIsoWIB()}
                value={draft.rescheduleDate}
                onChange={(e) => updateDraft({ rescheduleDate: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-[6px] border border-border text-[14px] tabular-nums text-ink"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">
              Catatan Laporan (Wajib)
            </span>
            <textarea
              rows={4}
              value={draft.note}
              onChange={(e) => updateDraft({ note: e.target.value })}
              placeholder="Tuliskan ringkasan kondisi instalasi / alasan kendala..."
              className="w-full px-3 py-2.5 rounded-[6px] border border-border text-[14px] text-ink"
            />
          </label>
        </section>
      )}

      {/* ---------------- STEP 6: RINGKASAN & KIRIM ---------------- */}
      {draft.step === 'summary' && (
        <div className="space-y-3">
          {validationErrors.length > 0 && (
            <section className="bg-status-cancel-bg border border-status-cancel-border rounded-[6px] p-4 space-y-1.5">
              <p className="text-[13px] font-semibold text-status-cancel">
                Belum dapat dikirim — lengkapi syarat berikut:
              </p>
              <ul className="list-disc pl-5 text-[13px] text-status-cancel space-y-0.5">
                {validationErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="bg-white border border-border rounded-[6px] p-4 space-y-3 text-[13px]">
            <h2 className="text-[15px] font-semibold text-ink">Ringkasan Laporan</h2>

            <div className="grid grid-cols-2 gap-y-2 gap-x-3 border-t border-border pt-3">
              <span className="text-ink-muted">WO</span>
              <span className="font-medium text-ink tabular-nums">{order.ticketCode}</span>

              <span className="text-ink-muted">Hasil</span>
              <span className="font-medium text-ink">
                {draft.result ? draft.result.toUpperCase() : '—'}
              </span>

              <span className="text-ink-muted">Alasan</span>
              <span className="text-ink">{selectedReason?.reason || '—'}</span>

              {draft.result === 'reschedule' && (
                <>
                  <span className="text-ink-muted">Jadwal Ulang</span>
                  <span className="text-ink tabular-nums">
                    {draft.rescheduleDate ? formatDateWIB(draft.rescheduleDate) : '—'}
                  </span>
                </>
              )}

              <span className="text-ink-muted">Check-in</span>
              <span className={`font-medium ${hasCheckin ? 'text-status-done' : 'text-status-cancel'}`}>
                {hasCheckin ? 'Ada' : 'Belum'}
              </span>

              <span className="text-ink-muted">Slot Wajib</span>
              <span className="text-ink">
                fat_pole: {hasSlot('fat_pole') ? 'Ada' : 'Belum'} · fat_attenuation:{' '}
                {hasSlot('fat_attenuation') ? 'Ada' : 'Belum'}
              </span>

              <span className="text-ink-muted">SN / MAC ONT</span>
              <span className="font-mono text-ink break-all">{draft.snOnt || '—'}</span>

              <span className="text-ink-muted">Redaman OPM</span>
              <span className="text-ink tabular-nums">
                {draft.opmDbm ? `${draft.opmDbm} dBm` : '—'}
              </span>

              <span className="text-ink-muted">Tanda Tangan</span>
              <span className="text-ink">
                {draft.signatureBlob ? 'Tersimpan (PNG)' : 'Belum ada'}
              </span>

              <span className="text-ink-muted">Foto Antrean</span>
              <span className="text-ink tabular-nums">
                {queuedForThisWo.length} item menunggu unggah
              </span>
            </div>

            <div className="border-t border-border pt-3 space-y-1">
              <p className="text-[12px] text-ink-muted">Tindakan</p>
              <p className="text-ink whitespace-pre-wrap">{draft.actionTaken || '—'}</p>
            </div>

            <div className="border-t border-border pt-3 space-y-1">
              <p className="text-[12px] text-ink-muted">Material</p>
              <p className="text-ink whitespace-pre-wrap">{draft.materials || '—'}</p>
            </div>

            <div className="border-t border-border pt-3 space-y-1">
              <p className="text-[12px] text-ink-muted">Catatan (p_note)</p>
              <p className="text-ink whitespace-pre-wrap">{draft.note || '—'}</p>
            </div>
          </section>
        </div>
      )}

      {/* Sticky Single Primary Bottom CTA */}
      <div className="fixed bottom-14 left-0 right-0 z-20 px-4 py-2.5 bg-background/95 border-t border-border">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            disabled={bottomDisabled}
            onClick={handleBottomPrimary}
            className="w-full min-h-[48px] px-4 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted text-white text-[14px] font-semibold cursor-pointer disabled:cursor-not-allowed"
          >
            {bottomPrimaryLabel}
          </button>
        </div>
      </div>

      {/* In-app Watermark Camera Modal */}
      <WatermarkCameraModal
        open={Boolean(cameraTarget)}
        title={cameraTarget?.title || 'Ambil Foto'}
        woNumber={order.ticketCode}
        installerName={installerName}
        initialFacingMode="environment"
        onCapture={(res) => void handlePhotoCaptured(res)}
        onClose={() => setCameraTarget(null)}
      />

      {/* In-app ZXing Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        onDetected={(val) => {
          updateDraft({ snOnt: val });
          setScannerOpen(false);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
