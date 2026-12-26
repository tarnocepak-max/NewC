import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDateTimeWIB } from '../../../lib/date';
import { getDraftByWoId, saveDraft } from '../../../lib/installerDb';
import {
  CHECKIN_SLOT,
  EVIDENCE_SLOTS,
  fetchDroplists,
  fetchEvidenceForWo,
  queueEvidencePhoto,
  submitOrQueueReport,
} from '../../../lib/installerOps';
import type {
  DroplistItem,
  EvidenceRecord,
  EvidenceSlot,
  InstallerWoDraft,
  SpeedtestMeta,
  WorkOrderRow,
} from '../../../types/app';
import type { WatermarkCameraResult } from '../WatermarkCameraModal';
import type { CheckinEntry } from './WoCheckinCard';
import { validateReportSubmission } from './woDetailUtils';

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

export function useInstallerWoState(params: {
  order: WorkOrderRow;
  installerName: string;
  syncSnapshot: {
    uploads: import('../../../types/app').QueuedUploadItem[];
    reports: import('../../../types/app').QueuedReportItem[];
    syncing: boolean;
    lastSyncAt: string | null;
  };
  onCompleted: () => void;
}) {
  const { order, installerName, syncSnapshot, onCompleted } = params;
  const [draft, setDraft] = useState<InstallerWoDraft>(() => createEmptyDraft(order.id));
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const draftDirtyRef = useRef(false);
  const [remoteEvidence, setRemoteEvidence] = useState<EvidenceRecord[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(true);
  const [loadedEvidenceWoId, setLoadedEvidenceWoId] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [droplists, setDroplists] = useState<DroplistItem[]>([]);
  const [droplistFromCache, setDroplistFromCache] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setDraftLoaded(false);
    setDraftError(null);
    draftDirtyRef.current = false;
    void getDraftByWoId(order.id).then((saved) => {
      if (!active) return;
      setDraft(saved ?? createEmptyDraft(order.id));
      setDraftSavedAt(saved?.updatedAt ?? null);
      setDraftLoaded(true);
    });
    return () => { active = false; };
  }, [order.id]);

  useEffect(() => {
    if (!draftLoaded || !draftDirtyRef.current) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const savedIso = new Date().toISOString();
      setDraftSaving(true);
      void saveDraft({ ...draft, updatedAt: savedIso })
        .then(() => {
          setDraftSavedAt(savedIso);
          setDraftError(null);
        })
        .catch(() => {
          setDraftError('Gagal menyimpan draft otomatis di perangkat.');
        })
        .finally(() => {
          setDraftSaving(false);
        });
    }, 250);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [draft, draftLoaded]);

  const loadEvidence = useCallback(async () => {
    const targetWoId = order.id;
    setEvidenceLoading(true);
    const res = await fetchEvidenceForWo(targetWoId);
    setRemoteEvidence(res.items);
    setEvidenceError(res.error);
    setLoadedEvidenceWoId(targetWoId);
    setEvidenceLoading(false);
  }, [order.id]);

  const initialEvidenceLoading = loadedEvidenceWoId !== order.id;

  useEffect(() => { void loadEvidence(); }, [loadEvidence]);

  useEffect(() => {
    if (!syncSnapshot.syncing && syncSnapshot.lastSyncAt) void loadEvidence();
  }, [loadEvidence, syncSnapshot.lastSyncAt, syncSnapshot.syncing]);

  useEffect(() => {
    let active = true;
    void fetchDroplists().then((res) => {
      if (!active) return;
      setDroplists(res.items);
      setDroplistFromCache(res.fromCache);
    });
    return () => { active = false; };
  }, []);

  const queuedForThisWo = useMemo(
    () => syncSnapshot.uploads.filter((u) => u.woId === order.id && u.itemType === 'evidence'),
    [order.id, syncSnapshot.uploads],
  );
  const queuedReportForThisWo = useMemo(
    () => syncSnapshot.reports.find((r) => r.woId === order.id) ?? null,
    [order.id, syncSnapshot.reports],
  );

  const slotItemsMap = useMemo(() => {
    const map = new Map<string, CheckinEntry[]>();
    const add = (key: string, entry: CheckinEntry) => {
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    };
    for (const q of queuedForThisWo) add(q.kind === 'checkin' ? CHECKIN_SLOT : String(q.slot || ''), { source: 'queue', item: q });
    for (const r of remoteEvidence) add(r.kind === 'checkin' ? CHECKIN_SLOT : String(r.slot || ''), { source: 'remote', record: r });
    return map;
  }, [queuedForThisWo, remoteEvidence]);

  const hasCheckin = useMemo(
    () => (slotItemsMap.get(CHECKIN_SLOT)?.length ?? 0) > 0 || remoteEvidence.some((r) => r.kind === 'checkin') || queuedForThisWo.some((q) => q.kind === 'checkin'),
    [queuedForThisWo, remoteEvidence, slotItemsMap],
  );

  const checkinStartIso = useMemo(() => {
    const fromRemote = remoteEvidence.filter((r) => r.kind === 'checkin').map((r) => (typeof r.meta?.captured_at_iso === 'string' ? r.meta.captured_at_iso : r.createdAt));
    const fromQueue = queuedForThisWo.filter((q) => q.kind === 'checkin').map((q) => (typeof q.meta?.captured_at_iso === 'string' ? q.meta.captured_at_iso : q.createdAt));
    return [...fromRemote, ...fromQueue].filter((v): v is string => Boolean(v)).sort()[0] ?? null;
  }, [queuedForThisWo, remoteEvidence]);

  const hasSlot = useCallback((slot: EvidenceSlot) => (slotItemsMap.get(slot)?.length ?? 0) > 0, [slotItemsMap]);

  const photoCounts = useMemo(() => {
    const mandatoryFilled = (hasCheckin ? 1 : 0) + (hasSlot('fat_pole') ? 1 : 0) + (hasSlot('fat_attenuation') ? 1 : 0);
    const totalFilled = (hasCheckin ? 1 : 0) + EVIDENCE_SLOTS.filter((d) => hasSlot(d.slot)).length;
    return { mandatoryFilled, mandatoryTotal: 3, totalFilled, totalSlots: 1 + EVIDENCE_SLOTS.length };
  }, [hasCheckin, hasSlot]);

  const hasFatPole = hasSlot('fat_pole');
  const hasFatAttenuation = hasSlot('fat_attenuation');

  const missingRequiredForDone = useMemo(() => {
    const missing: string[] = [];
    if (!hasCheckin) missing.push('Check-in (foto rumah)');
    if (!hasFatPole) missing.push('FAT Pole');
    if (!hasFatAttenuation) missing.push('Redaman FAT');
    return missing;
  }, [hasCheckin, hasFatPole, hasFatAttenuation]);

  const validationErrors = useMemo(
    () =>
      validateReportSubmission({
        result: draft.result,
        hasCheckin,
        hasFatPole,
        hasFatAttenuation,
        rescheduleDate: draft.rescheduleDate,
        note: draft.note,
      }),
    [draft.note, draft.rescheduleDate, draft.result, hasCheckin, hasFatPole, hasFatAttenuation],
  );

  const filteredDroplists = useMemo(
    () => (draft.result ? droplists.filter((d) => d.active && d.result.trim().toLowerCase() === draft.result) : []),
    [draft.result, droplists],
  );
  const selectedReason = useMemo(() => droplists.find((d) => d.id === draft.reasonId) ?? null, [draft.reasonId, droplists]);
  const updateDraft = useCallback((patch: Partial<InstallerWoDraft>) => {
    draftDirtyRef.current = true;
    setDraft((prev) => ({ ...prev, ...patch, updatedAt: new Date().toISOString() }));
  }, []);

  const saveDraftNow = useCallback(async () => {
    if (draftSaving) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const savedIso = new Date().toISOString();
    const nextDraft: InstallerWoDraft = { ...draft, updatedAt: savedIso };
    draftDirtyRef.current = false;
    setDraftSaving(true);
    setDraftError(null);
    try {
      await saveDraft(nextDraft);
      setDraft(nextDraft);
      setDraftSavedAt(savedIso);
      setFeedback({ type: 'ok', text: `Draft berhasil disimpan di perangkat (${formatDateTimeWIB(savedIso)}).` });
    } catch {
      draftDirtyRef.current = true;
      setDraftError('Gagal menyimpan draft di perangkat.');
      setFeedback({ type: 'error', text: 'Gagal menyimpan draft di perangkat. Periksa penyimpanan browser.' });
    } finally {
      setDraftSaving(false);
    }
  }, [draft, draftSaving]);

  const capturePhoto = async (target: { kind: 'checkin' | 'evidence'; slot: EvidenceSlot; title: string }, result: WatermarkCameraResult) => {
    const speedtest: SpeedtestMeta | undefined = target.slot === 'speedtest'
      ? { download_mbps: parseOptionalNumber(draft.speedtestDownload), upload_mbps: parseOptionalNumber(draft.speedtestUpload), ping_ms: parseOptionalNumber(draft.speedtestPing) }
      : undefined;
    setFeedback({ type: 'info', text: 'Menyimpan foto...' });
    const res = await queueEvidencePhoto({ woId: order.id, woNumber: order.ticketCode, kind: target.kind, slot: target.slot, blob: result.blob, fix: result.fix, installerName, speedtest });
    if (res.syncedImmediately) {
      setFeedback({ type: 'ok', text: `Foto ${target.title} berhasil diunggah.` });
      await loadEvidence();
    } else if (res.error) {
      setFeedback({ type: 'info', text: `Foto ${target.title} disimpan di antrean offline dan akan dikirim ulang otomatis. (${res.error})` });
    } else {
      setFeedback({ type: 'info', text: `Offline: Foto ${target.title} disimpan di IndexedDB dengan waktu & GPS asli.` });
    }
  };

  const submitFinal = async (override?: {
    result?: import('../../../types/app').ReportResultType;
    reasonId?: string;
    rescheduleDate?: string;
    note?: string;
  }): Promise<boolean> => {
    const effectiveResult = override?.result ?? draft.result;
    const effectiveReasonId = override?.reasonId ?? draft.reasonId;
    const effectiveRescheduleDate = override?.rescheduleDate ?? draft.rescheduleDate;
    const effectiveNote = override?.note ?? draft.note;
    const currentErrors = validateReportSubmission({
      result: effectiveResult,
      hasCheckin,
      hasFatPole,
      hasFatAttenuation,
      rescheduleDate: effectiveRescheduleDate,
      note: effectiveNote,
    });
    if (currentErrors.length > 0 || !effectiveResult || submitting || queuedReportForThisWo) return false;
    if (effectiveResult === 'done') {
      const hasActiveDoneReasons = droplists.some(
        (d) => d.active && d.result.trim().toLowerCase() === 'done',
      );
      const validDoneReason = droplists.some(
        (d) =>
          d.active &&
          d.result.trim().toLowerCase() === 'done' &&
          d.id === effectiveReasonId,
      );
      if (!hasActiveDoneReasons) {
        setFeedback({
          type: 'error',
          text: 'Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin.',
        });
        return false;
      }
      if (!validDoneReason) {
        setFeedback({
          type: 'error',
          text: 'Pilih status penyelesaian / Reason WO (Level 2) terlebih dahulu.',
        });
        return false;
      }
    }
    setSubmitting(true);
    setFeedback(null);
    const res = await submitOrQueueReport({
      woId: order.id,
      woNumber: order.ticketCode,
      pResult: effectiveResult,
      pNote: effectiveNote.trim(),
      pDate: effectiveResult === 'reschedule' ? effectiveRescheduleDate.trim() : null,
      reasonId: effectiveReasonId || null,
      materials: draft.materials.trim() || null,
      opmDbm: parseOptionalNumber(draft.opmDbm),
      snOnt: draft.snOnt.trim() || null,
      signatureBlob: draft.signatureBlob,
      pendingUploadIdsForWo: queuedForThisWo.map((q) => q.id),
      hasCheckin,
      hasFatPole,
      hasFatAttenuation,
    });
    setSubmitting(false);
    if (res.ok && !res.queuedOffline) {
      setFeedback({ type: 'ok', text: 'Laporan berhasil dikirim ke server.' });
      window.setTimeout(() => onCompleted(), 600);
      return true;
    }
    if (res.ok && res.queuedOffline) {
      setFeedback({ type: 'info', text: 'Laporan disimpan di antrean offline IndexedDB dan akan dikirim ulang otomatis saat online.' });
      window.setTimeout(() => onCompleted(), 900);
      return true;
    }
    setFeedback({ type: 'error', text: res.error || 'Laporan masuk antrean sinkronisasi karena gagal terkirim.' });
    return false;
  };

  return {
    draft, updateDraft, saveDraftNow, draftSaving, draftSavedAt, draftError,
    nowMs, evidenceLoading, initialEvidenceLoading, evidenceError, slotItemsMap,
    hasCheckin, hasFatPole, hasFatAttenuation, checkinStartIso, photoCounts,
    missingRequiredForDone, validationErrors,
    droplists, filteredDroplists, droplistFromCache, selectedReason, queuedReportForThisWo,
    submitting, feedback, setFeedback, capturePhoto, submitFinal,
  };
}
