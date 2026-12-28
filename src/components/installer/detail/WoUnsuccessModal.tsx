import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Gauge,
  Radio,
  XCircle,
} from 'lucide-react';
import { formatDateWIB, getTodayIsoWIB } from '../../../lib/date';
import type { DroplistItem, EvidenceSlot, InstallerWoDraft, WorkOrderRow } from '../../../types/app';
import { Badge, Button } from '../../ui';
import { SignedEvidenceImage } from '../SignedEvidenceImage';
import {
  SearchableReasonDropdown,
  type SearchableReasonAccentTone,
} from './SearchableReasonDropdown';
import type { CheckinEntry } from './WoCheckinCard';
import {
  WoStatusModalErrorBanner,
  WoStatusModalFooter,
  WoStatusModalQueueNotices,
  WoStatusModalShell,
} from './WoStatusModalShell';
import {
  getLatestCheckinEntry,
  getMissingMandatoryPhotos,
  getUnsuccessResults,
  type UnsuccessResultType,
} from './woDetailUtils';

interface SemanticCategoryStyle {
  title: string;
  description: string;
  cardSelected: string;
  cardIdle: string;
  iconSelected: string;
  iconIdle: string;
  radioSelected: string;
  badge: string;
  focusRing: string;
  dot: string;
  dropdownTone: SearchableReasonAccentTone;
}

const UNSUCCESS_CATEGORY_META: Record<UnsuccessResultType, SemanticCategoryStyle> = {
  pending: {
    title: 'Pending',
    description:
      'Pekerjaan tertunda atau terkendala di lapangan (termasuk kendala teknis, akses lokasi, atau material).',
    cardSelected:
      'bg-status-pending-bg border-status-pending text-status-pending shadow-[0_2px_10px_-2px_rgba(180,83,9,0.2)]',
    cardIdle: 'bg-surface border-border text-ink hover:border-status-pending-border',
    iconSelected: 'bg-status-pending text-white',
    iconIdle: 'bg-status-pending-bg text-status-pending',
    radioSelected: 'bg-status-pending border-status-pending text-white',
    badge: 'bg-status-pending-bg text-status-pending border-status-pending-border',
    focusRing: 'focus:ring-status-pending',
    dot: 'bg-status-pending',
    dropdownTone: 'amber',
  },
  reschedule: {
    title: 'Reschedule',
    description:
      'Kunjungan perlu dijadwalkan ulang sesuai ketersediaan pelanggan atau kondisi teknis.',
    cardSelected:
      'bg-status-info-bg border-status-info text-status-info shadow-[0_2px_10px_-2px_rgba(37,99,235,0.22)]',
    cardIdle: 'bg-surface border-border text-ink hover:border-status-info-border',
    iconSelected: 'bg-status-info text-white',
    iconIdle: 'bg-status-info-bg text-status-info',
    radioSelected: 'bg-status-info border-status-info text-white',
    badge: 'bg-status-info-bg text-status-info border-status-info-border',
    focusRing: 'focus:ring-status-info',
    dot: 'bg-status-info',
    dropdownTone: 'blue',
  },
  cancel: {
    title: 'Cancel',
    description:
      'Pekerjaan dibatalkan di lapangan berdasarkan permintaan pelanggan atau validasi kondisi lokasi.',
    cardSelected:
      'bg-status-cancel-bg border-status-cancel text-status-cancel shadow-[0_2px_10px_-2px_rgba(186,26,26,0.2)]',
    cardIdle: 'bg-surface border-border text-ink hover:border-status-cancel-border',
    iconSelected: 'bg-status-cancel text-white',
    iconIdle: 'bg-status-cancel-bg text-status-cancel',
    radioSelected: 'bg-status-cancel border-status-cancel text-white',
    badge: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
    focusRing: 'focus:ring-status-cancel',
    dot: 'bg-status-cancel',
    dropdownTone: 'red',
  },
};

function renderCategoryIcon(key: UnsuccessResultType) {
  if (key === 'pending') return <Clock className="w-4 h-4" />;
  if (key === 'reschedule') return <CalendarClock className="w-4 h-4" />;
  return <XCircle className="w-4 h-4" />;
}

export interface WoUnsuccessSubmitOverride {
  result: UnsuccessResultType;
  reasonId: string;
  rescheduleDate: string;
  note: string;
}

export interface WoUnsuccessModalProps {
  open: boolean;
  order: WorkOrderRow;
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  hasFatPole?: boolean;
  hasFatAttenuation?: boolean;
  checkinEntries?: CheckinEntry[];
  fatPoleEntries?: CheckinEntry[];
  fatAttenuationEntries?: CheckinEntry[];
  locked: boolean;
  hasQueuedReport: boolean;
  isOnline: boolean;
  submitting: boolean;
  cameraOpen?: boolean;
  droplists?: DroplistItem[];
  filteredDroplists: DroplistItem[];
  droplistFromCache: boolean;
  selectedReason?: DroplistItem | null;
  feedback?: { type: 'ok' | 'error' | 'info'; text: string } | null;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onOpenCheckinCamera?: () => void;
  onOpenCameraSlot?: (slot: EvidenceSlot, title: string) => void;
  onSubmit: (override?: WoUnsuccessSubmitOverride) => Promise<boolean> | boolean | void;
  onSubmitDone?: (ok: boolean) => void;
  onClose: () => void;
}

export function WoUnsuccessModal({
  open,
  order,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  checkinEntries = [],
  fatPoleEntries = [],
  fatAttenuationEntries = [],
  locked,
  hasQueuedReport,
  isOnline,
  submitting,
  cameraOpen = false,
  droplists,
  filteredDroplists,
  droplistFromCache,
  selectedReason = null,
  feedback = null,
  onUpdateDraft,
  onOpenCheckinCamera,
  onOpenCameraSlot,
  onSubmit,
  onSubmitDone,
  onClose,
}: WoUnsuccessModalProps) {
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<UnsuccessResultType | null>(null);
  const [selectedReasonId, setSelectedReasonId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [dismissedFeedbackText, setDismissedFeedbackText] = useState<string | null>(null);
  const [hasUserEdited, setHasUserEdited] = useState(false);
  const [morphBusy, setMorphBusy] = useState(false);
  const pendingOverrideRef = useRef<WoUnsuccessSubmitOverride | null>(null);
  const prevOpenRef = useRef(false);
  const prevOrderIdRef = useRef(order.id);

  // Reset category, reason, and error every time the modal opens or switches WO
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    const orderChanged = order.id !== prevOrderIdRef.current;
    if (justOpened || (open && orderChanged)) {
      setSelectedCategoryKey(null);
      setSelectedReasonId('');
      setFormError(null);
      setDismissedFeedbackText(null);
      setHasUserEdited(false);
    }
    prevOpenRef.current = open;
    prevOrderIdRef.current = order.id;
  }, [open, order.id]);

  // Clear dismissal whenever parent reports a new error text
  useEffect(() => {
    if (feedback?.type === 'error' && feedback.text !== dismissedFeedbackText) {
      setDismissedFeedbackText(null);
    }
  }, [feedback, dismissedFeedbackText]);

  const categoryKeys = useMemo(() => getUnsuccessResults(hasCheckin), [hasCheckin]);

  const reasonsByCategory = useMemo(() => {
    const source = droplists && droplists.length > 0 ? droplists : filteredDroplists;
    const grouped: Record<UnsuccessResultType, DroplistItem[]> = {
      pending: [],
      reschedule: [],
      cancel: [],
    };
    for (const item of source) {
      if (!item || !item.active) continue;
      const key = String(item.result || '').trim().toLowerCase();
      if (key === 'pending' || key === 'reschedule' || key === 'cancel') {
        grouped[key].push(item);
      }
    }
    return grouped;
  }, [droplists, filteredDroplists]);

  const activeCategoryMeta = selectedCategoryKey
    ? UNSUCCESS_CATEGORY_META[selectedCategoryKey]
    : null;
  const activeReasons = selectedCategoryKey ? reasonsByCategory[selectedCategoryKey] : [];

  const effectiveSelectedReason = useMemo(() => {
    if (!selectedCategoryKey || activeReasons.length === 0) return null;
    if (selectedReasonId) {
      const found = activeReasons.find((r) => r.id === selectedReasonId);
      if (found) return found;
    }
    if (
      selectedReason &&
      selectedReason.active &&
      String(selectedReason.result || '').trim().toLowerCase() === selectedCategoryKey
    ) {
      return selectedReason;
    }
    return null;
  }, [selectedCategoryKey, activeReasons, selectedReasonId, selectedReason]);

  if (!open) return null;

  const latestCheckin = getLatestCheckinEntry(checkinEntries);
  const latestFatPole = getLatestCheckinEntry(fatPoleEntries);
  const latestFatAttenuation = getLatestCheckinEntry(fatAttenuationEntries);

  // Only backend-confirmed Check-in (hasCheckin) counts; queued local entries never unlock Unsuccess
  const effectiveHasCheckin = Boolean(hasCheckin);
  const effectiveHasFatPole = Boolean(hasFatPole || fatPoleEntries.length > 0);
  const effectiveHasFatAttenuation = Boolean(hasFatAttenuation || fatAttenuationEntries.length > 0);

  const missingPhotos = getMissingMandatoryPhotos({
    hasCheckin: effectiveHasCheckin,
    hasFatPole: effectiveHasFatPole,
    hasFatAttenuation: effectiveHasFatAttenuation,
  });
  const mandatoryFilled = 3 - missingPhotos.length;
  const allPhotosReady = missingPhotos.length === 0;

  const openSlotCamera = (slot: EvidenceSlot, title: string) => {
    if (slot === 'customer_house') {
      if (onOpenCameraSlot) {
        onOpenCameraSlot(slot, title);
      } else {
        onOpenCheckinCamera?.();
      }
      return;
    }
    onOpenCameraSlot?.(slot, title);
  };

  const canCaptureSlot = (slot: EvidenceSlot) => {
    if (locked || hasQueuedReport || submitting) return false;
    if (slot === 'customer_house') return Boolean(onOpenCameraSlot || onOpenCheckinCamera);
    return Boolean(onOpenCameraSlot);
  };

  const handleChooseCategory = (key: UnsuccessResultType) => {
    if (locked || submitting) return;
    setFormError(null);
    setSelectedCategoryKey(key);
    const list = reasonsByCategory[key];
    const autoReasonId = list.length === 1 ? list[0].id : '';
    setSelectedReasonId(autoReasonId);
    onUpdateDraft({
      result: key,
      reasonId: autoReasonId,
      rescheduleDate: key === 'reschedule' ? draft.rescheduleDate : '',
    });
  };

  const validateBeforeSave = (): boolean => {
    if (locked || submitting || hasQueuedReport) return false;
    if (!effectiveHasCheckin) {
      setFormError('Check-in wajib dikonfirmasi oleh server terlebih dahulu sebelum mengirim laporan.');
      return false;
    }
    if (!selectedCategoryKey || !activeCategoryMeta) {
      setFormError('Pilih kategori Unsuccess terlebih dahulu (Pending, Reschedule, atau Cancel).');
      return false;
    }
    if (!allPhotosReady) {
      setFormError(
        `Foto bukti wajib belum lengkap (${mandatoryFilled}/3). Lengkapi: ${missingPhotos.join(', ')}.`,
      );
      return false;
    }
    if (activeReasons.length === 0) {
      setFormError(
        `Status WO "${activeCategoryMeta.title}" belum memiliki Reason WO aktif di Setting Droplist.`,
      );
      return false;
    }
    if (!effectiveSelectedReason) {
      setFormError(`Pilih alasan (Reason WO) untuk status ${activeCategoryMeta.title}.`);
      return false;
    }
    if (selectedCategoryKey === 'reschedule' && !draft.rescheduleDate.trim()) {
      setFormError('Tanggal jadwal ulang wajib diisi untuk status Reschedule.');
      return false;
    }
    if (!draft.note.trim()) {
      setFormError('Remarks wajib diisi untuk menjelaskan penyebab atau kondisi pekerjaan.');
      return false;
    }

    setFormError(null);
    pendingOverrideRef.current = {
      result: selectedCategoryKey,
      reasonId: effectiveSelectedReason.id,
      rescheduleDate: selectedCategoryKey === 'reschedule' ? draft.rescheduleDate.trim() : '',
      note: draft.note.trim(),
    };
    return true;
  };

  const handleSave = async (): Promise<boolean> => {
    const override = pendingOverrideRef.current;
    if (!override) return false;
    return Boolean(await onSubmit(override));
  };

  const externalError =
    feedback && feedback.type === 'error' && feedback.text !== dismissedFeedbackText
      ? feedback.text
      : null;
  const visibleError = formError || externalError;

  const dismissError = () => {
    if (formError) {
      setFormError(null);
    } else if (externalError) {
      setDismissedFeedbackText(externalError);
    }
  };

  const saveDisabled =
    locked || submitting || hasQueuedReport || !effectiveHasCheckin || !selectedCategoryKey || !allPhotosReady;

  const isDirty = Boolean((selectedCategoryKey || selectedReasonId || hasUserEdited) && !locked && !hasQueuedReport);

  const photoRows: Array<{
    slot: EvidenceSlot;
    cameraTitle: string;
    label: string;
    done: boolean;
    entry: CheckinEntry | null;
    icon: typeof Camera;
    testId: string;
  }> = [
    {
      slot: 'customer_house',
      cameraTitle: 'Check-In Foto Rumah',
      label: 'Foto Rumah',
      done: effectiveHasCheckin,
      entry: latestCheckin,
      icon: Camera,
      testId: 'unsuccess-photo-row-customer_house',
    },
    {
      slot: 'fat_pole',
      cameraTitle: 'FAT Pole',
      label: 'FAT Pole',
      done: effectiveHasFatPole,
      entry: latestFatPole,
      icon: Radio,
      testId: 'unsuccess-photo-row-fat_pole',
    },
    {
      slot: 'fat_attenuation',
      cameraTitle: 'Redaman FAT',
      label: 'Redaman FAT',
      done: effectiveHasFatAttenuation,
      entry: latestFatAttenuation,
      icon: Gauge,
      testId: 'unsuccess-photo-row-fat_attenuation',
    },
  ];

  return (
    <WoStatusModalShell
      open={open}
      titleId="modal-unsuccess-title"
      title="STATUS WO UNSUCCESS"
      subtitle={`WO ${order.ticketCode || order.id} • ${order.customerName || '—'}`}
      icon={<AlertTriangle className="w-4 h-4 text-status-cancel" />}
      submitting={submitting || morphBusy}
      isDirty={isDirty}
      blockDismiss={cameraOpen}
      onClose={onClose}
      footer={
        <div className="w-full space-y-2">
          {!allPhotosReady && !hasQueuedReport && (
            <p
              data-testid="unsuccess-missing-photos-hint"
              className="text-[11px] font-semibold text-status-cancel text-center leading-snug"
            >
              Foto kurang ({mandatoryFilled}/3): {missingPhotos.join(', ')}
            </p>
          )}
          <WoStatusModalFooter
            tone="danger"
            submitting={submitting || morphBusy}
            hasQueuedReport={hasQueuedReport}
            saveDisabled={saveDisabled}
            saveIcon={<AlertTriangle className="w-4 h-4" />}
            saveDataTestId="unsuccess-modal-save-btn"
            resetRetryKey={`${order.id}-${selectedCategoryKey ?? ''}`}
            onCancel={onClose}
            beforeSave={validateBeforeSave}
            onSave={handleSave}
            onSaveDone={onSubmitDone}
            onSaveStateChange={(st) => setMorphBusy(st !== 'idle')}
          />
        </div>
      }
    >
            {/* Syarat 3 Foto Wajib Unsuccess (x/3) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] bg-surface border border-border text-[11px] font-mono">
                <span className="font-bold text-ink-secondary">Syarat Foto Unsuccess</span>
                <Badge
                  tone={allPhotosReady ? 'done' : 'cancel'}
                  data-testid="unsuccess-mandatory-photo-counter"
                >
                  Wajib {mandatoryFilled}/3
                </Badge>
              </div>

              <div className="space-y-2">
                {photoRows.map((row) => {
                  const Icon = row.icon;
                  const isQueued = row.entry?.source === 'queue';
                  const queueStatus = row.entry?.source === 'queue' ? row.entry.item.status : null;
                  const statusLabel = isQueued
                    ? queueStatus === 'uploading'
                      ? 'Mengunggah…'
                      : queueStatus === 'error'
                        ? 'Gagal'
                        : 'Menunggu'
                    : row.done
                      ? 'Berhasil'
                      : 'Belum';
                  const statusToneClass = isQueued
                    ? queueStatus === 'uploading'
                      ? 'text-primary'
                      : queueStatus === 'error'
                        ? 'text-status-cancel'
                        : 'text-status-pending'
                    : row.done
                      ? 'text-status-done'
                      : 'text-status-cancel';
                  const rowBorderClass = isQueued
                    ? queueStatus === 'error'
                      ? 'border-status-cancel-border bg-status-cancel-bg/45'
                      : 'border-status-pending-border bg-status-pending-bg/45'
                    : row.done
                      ? 'border-status-done-border bg-status-done-bg/35'
                      : 'border-border bg-surface';
                  const canTake = canCaptureSlot(row.slot);

                  return (
                    <div
                      key={row.slot}
                      data-testid={row.testId}
                      className={`rounded-[14px] border px-2.5 py-2 flex items-center justify-between gap-2.5 ${rowBorderClass}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {row.entry ? (
                          <div className="w-11 h-11 rounded-[10px] overflow-hidden border border-border shrink-0 bg-secondary">
                            {row.entry.source === 'queue' ? (
                              <SignedEvidenceImage
                                blob={row.entry.item.blob}
                                alt={`Foto ${row.label} (antrean offline)`}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <SignedEvidenceImage
                                storagePath={row.entry.record.storagePath}
                                alt={`Foto ${row.label}`}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                        ) : (
                          <div className="w-11 h-11 rounded-[10px] border border-dashed border-status-cancel-border bg-status-cancel-bg/50 text-status-cancel flex items-center justify-center shrink-0">
                            <Icon className="w-4.5 h-4.5" strokeWidth={1.85} />
                          </div>
                        )}

                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[12.5px] font-bold text-ink truncate leading-tight">
                            {row.label}
                          </p>
                          <p className={`text-[11px] font-semibold leading-tight ${statusToneClass}`}>
                            {statusLabel}
                          </p>
                        </div>
                      </div>

                      {!locked && !hasQueuedReport && (
                        <Button
                          type="button"
                          variant={row.done ? 'secondary' : 'warning'}
                          size="sm"
                          disabled={!canTake}
                          aria-label={`${row.done ? 'Ambil Ulang' : 'Ambil Foto'} ${row.label}`}
                          data-testid={`unsuccess-photo-btn-${row.slot}`}
                          onClick={() => openSlotCamera(row.slot, row.cameraTitle)}
                          leftIcon={<Camera className="w-3.5 h-3.5 shrink-0" />}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {row.done ? 'Ambil Ulang' : 'Ambil Foto'}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Strictly 3 Level-1 Category Cards: Pending, Reschedule, Cancel */}
            <div className="space-y-2">
              <label className="block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary">
                Pilih Kategori Unsuccess *
              </label>
              <div className="grid grid-cols-1 gap-2">
                {categoryKeys.map((key) => {
                  const meta = UNSUCCESS_CATEGORY_META[key];
                  const isSelected = selectedCategoryKey === key;
                  const reasonCount = reasonsByCategory[key].length;

                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={locked || submitting}
                      aria-pressed={isSelected}
                      data-testid={`unsuccess-option-${key}`}
                      onClick={() => handleChooseCategory(key)}
                      className={`w-full min-h-[54px] px-3.5 py-3 rounded-[14px] border text-left flex items-start justify-between gap-3 transition-[background-color,border-color,color,box-shadow] duration-[150ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected ? meta.cardSelected : meta.cardIdle
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected ? meta.iconSelected : meta.iconIdle
                          }`}
                        >
                          {renderCategoryIcon(key)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold leading-snug flex items-center gap-2 flex-wrap">
                            <span>{meta.title}</span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] border font-mono text-[9.5px] font-bold ${meta.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                              <span>{reasonCount} Alasan</span>
                            </span>
                          </div>
                          <p className="text-[11px] opacity-85 leading-snug mt-0.5">
                            {meta.description}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-1 border ${
                          isSelected ? meta.radioSelected : 'border-border'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Level-2 Searchable Reason Dropdown, Reschedule Date & Mandatory Remarks */}
            {selectedCategoryKey && activeCategoryMeta && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="space-y-2">
                  <label className="block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary">
                    Reason WO ({activeCategoryMeta.title}) *
                    {droplistFromCache ? ' (cache offline)' : ''}
                  </label>
                  {activeReasons.length === 0 ? (
                    <div
                      data-testid="unsuccess-reason-empty-warning"
                      className="p-3 rounded-[14px] bg-status-pending-bg border border-status-pending-border text-xs text-status-pending"
                    >
                      Belum ada Reason WO aktif untuk status{' '}
                      <strong>{activeCategoryMeta.title}</strong> di Setting Droplist.
                    </div>
                  ) : (
                    <SearchableReasonDropdown
                      reasons={activeReasons}
                      selectedReasonId={effectiveSelectedReason?.id || selectedReasonId}
                      selectedReasonName={effectiveSelectedReason?.reason}
                      accentTone={activeCategoryMeta.dropdownTone}
                      disabled={locked || submitting}
                      placeholder={`-- Pilih Alasan ${activeCategoryMeta.title} (Level 2) --`}
                      searchPlaceholder="Cari alasan atau kategori pekerjaan..."
                      dataTestId="unsuccess-reason-dropdown"
                      onSelectReason={(reason) => {
                        setSelectedReasonId(reason.id);
                        setHasUserEdited(true);
                        setFormError(null);
                        onUpdateDraft({ reasonId: reason.id });
                      }}
                    />
                  )}
                </div>

                {/* Required by server when Reschedule is chosen */}
                {selectedCategoryKey === 'reschedule' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="unsuccess-reschedule-date"
                      className="block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary"
                    >
                      Tanggal Jadwal Ulang *
                    </label>
                    <input
                      id="unsuccess-reschedule-date"
                      type="date"
                      min={getTodayIsoWIB()}
                      disabled={locked || submitting}
                      value={draft.rescheduleDate}
                      onChange={(e) => {
                        onUpdateDraft({ rescheduleDate: e.target.value });
                        setHasUserEdited(true);
                        if (formError) setFormError(null);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-[10px] bg-surface border border-border text-xs font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-status-info disabled:opacity-60"
                    />
                    {draft.rescheduleDate && (
                      <p className="text-[11px] font-medium text-status-info tabular-nums">
                        Dijadwalkan ulang ke: {formatDateWIB(draft.rescheduleDate)}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="unsuccess-remarks-input"
                      className="block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary"
                    >
                      Remarks *
                    </label>
                    <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                      {draft.note.trim().length} karakter
                    </span>
                  </div>
                  <textarea
                    id="unsuccess-remarks-input"
                    rows={3}
                    value={draft.note}
                    disabled={locked || submitting}
                    onChange={(e) => {
                      onUpdateDraft({ note: e.target.value });
                      setHasUserEdited(true);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Masukkan keterangan penyebab atau kondisi pekerjaan..."
                    className={`w-full px-3 py-2.5 rounded-[10px] bg-surface border border-border text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 resize-none disabled:opacity-60 ${activeCategoryMeta.focusRing}`}
                  />
                </div>
              </div>
            )}

            {/* Offline / Queue Info */}
            <WoStatusModalQueueNotices hasQueuedReport={hasQueuedReport} isOnline={isOnline} />

            {/* Dismissible In-Modal Error Banner */}
            {visibleError && (
              <WoStatusModalErrorBanner
                message={visibleError}
                dataTestId="unsuccess-form-error"
                onDismiss={dismissError}
              />
            )}
    </WoStatusModalShell>
  );
}
