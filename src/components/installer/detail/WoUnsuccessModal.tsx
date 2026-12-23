import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../../lib/date';
import { formatAccuracy, formatCoords } from '../../../lib/geo';
import type { DroplistItem, InstallerWoDraft, WorkOrderRow } from '../../../types/app';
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
import { getUnsuccessResults, type UnsuccessResultType } from './woDetailUtils';

function getEntryTimestampMs(entry: CheckinEntry): number {
  const raw = entry.source === 'queue' ? entry.item : entry.record;
  const capturedIso =
    raw.meta && typeof raw.meta.captured_at_iso === 'string'
      ? raw.meta.captured_at_iso
      : raw.createdAt;
  if (!capturedIso) return 0;
  const ms = Date.parse(capturedIso);
  return Number.isFinite(ms) ? ms : 0;
}

function getLatestCheckinEntry(entries: CheckinEntry[]): CheckinEntry | null {
  if (entries.length === 0) return null;
  let latest = entries[0];
  let latestMs = getEntryTimestampMs(latest);
  for (let i = 1; i < entries.length; i += 1) {
    const candidate = entries[i];
    const candidateMs = getEntryTimestampMs(candidate);
    if (candidateMs >= latestMs) {
      latest = candidate;
      latestMs = candidateMs;
    }
  }
  return latest;
}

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
      'bg-[#FFFBEB]/95 border-[#FBBF24] text-[#B45309] shadow-[0_2px_10px_-2px_rgba(217,119,6,0.2)]',
    cardIdle: 'bg-[#FAF5FF] border-[#E7DDF2] text-[#21152F] hover:border-[#FBBF24]/80',
    iconSelected: 'bg-[#D97706] text-white shadow-[0_0_8px_rgba(217,119,6,0.45)]',
    iconIdle: 'bg-[#FFFBEB] text-[#B45309]',
    radioSelected: 'bg-[#D97706] border-[#D97706] text-white',
    badge:
      'bg-[#FFFBEB]/95 text-[#B45309] border-[#FBBF24]/90 shadow-[0_2px_8px_-2px_rgba(217,119,6,0.22)]',
    focusRing: 'focus:ring-[#D97706]',
    dot: 'bg-[#D97706] shadow-[0_0_6px_rgba(217,119,6,0.85)]',
    dropdownTone: 'amber',
  },
  reschedule: {
    title: 'Reschedule',
    description:
      'Kunjungan perlu dijadwalkan ulang sesuai ketersediaan pelanggan atau kondisi teknis.',
    cardSelected:
      'bg-[#EFF6FF]/95 border-[#60A5FA] text-[#1D4ED8] shadow-[0_2px_10px_-2px_rgba(37,99,235,0.22)]',
    cardIdle: 'bg-[#FAF5FF] border-[#E7DDF2] text-[#21152F] hover:border-[#60A5FA]/80',
    iconSelected: 'bg-[#2563EB] text-white shadow-[0_0_8px_rgba(37,99,235,0.45)]',
    iconIdle: 'bg-[#EFF6FF] text-[#1D4ED8]',
    radioSelected: 'bg-[#2563EB] border-[#2563EB] text-white',
    badge:
      'bg-[#EFF6FF]/95 text-[#1D4ED8] border-[#60A5FA]/85 shadow-[0_2px_8px_-2px_rgba(37,99,235,0.24)]',
    focusRing: 'focus:ring-[#2563EB]',
    dot: 'bg-[#2563EB] shadow-[0_0_6px_rgba(37,99,235,0.85)]',
    dropdownTone: 'blue',
  },
  cancel: {
    title: 'Cancel',
    description:
      'Pekerjaan dibatalkan di lapangan berdasarkan permintaan pelanggan atau validasi kondisi lokasi.',
    cardSelected:
      'bg-[#FFF1F2]/95 border-[#FB7185] text-[#BE123C] shadow-[0_2px_10px_-2px_rgba(225,29,72,0.22)]',
    cardIdle: 'bg-[#FAF5FF] border-[#E7DDF2] text-[#21152F] hover:border-[#FB7185]/80',
    iconSelected: 'bg-[#E11D48] text-white shadow-[0_0_8px_rgba(225,29,72,0.45)]',
    iconIdle: 'bg-[#FFF1F2] text-[#BE123C]',
    radioSelected: 'bg-[#E11D48] border-[#E11D48] text-white',
    badge:
      'bg-[#FFF1F2]/95 text-[#BE123C] border-[#FB7185]/85 shadow-[0_2px_8px_-2px_rgba(225,29,72,0.22)]',
    focusRing: 'focus:ring-[#E11D48]',
    dot: 'bg-[#E11D48] shadow-[0_0_6px_rgba(225,29,72,0.85)]',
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
  checkinEntries?: CheckinEntry[];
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
  onSubmit: (override?: WoUnsuccessSubmitOverride) => void;
  onClose: () => void;
}

export function WoUnsuccessModal({
  open,
  order,
  draft,
  hasCheckin,
  checkinEntries = [],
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
  onSubmit,
  onClose,
}: WoUnsuccessModalProps) {
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<UnsuccessResultType | null>(null);
  const [selectedReasonId, setSelectedReasonId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [dismissedFeedbackText, setDismissedFeedbackText] = useState<string | null>(null);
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
  const canTakeCheckinPhoto =
    Boolean(onOpenCheckinCamera) && !locked && !hasQueuedReport && !submitting;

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

  const handleSave = () => {
    if (locked || submitting || hasQueuedReport) return;
    if (!selectedCategoryKey || !activeCategoryMeta) {
      setFormError('Pilih kategori Unsuccess terlebih dahulu (Pending, Reschedule, atau Cancel).');
      return;
    }
    if (!hasCheckin) {
      setFormError(
        'Foto Rumah Belum Tersedia: Ambil foto rumah pelanggan sebagai bukti kunjungan.',
      );
      return;
    }
    if (activeReasons.length === 0) {
      setFormError(
        `Status WO "${activeCategoryMeta.title}" belum memiliki Reason WO aktif di Setting Droplist.`,
      );
      return;
    }
    if (!effectiveSelectedReason) {
      setFormError(`Pilih alasan (Reason WO) untuk status ${activeCategoryMeta.title}.`);
      return;
    }
    if (selectedCategoryKey === 'reschedule' && !draft.rescheduleDate.trim()) {
      setFormError('Tanggal jadwal ulang wajib diisi untuk status Reschedule.');
      return;
    }
    if (!draft.note.trim()) {
      setFormError('Remarks wajib diisi untuk menjelaskan penyebab atau kondisi pekerjaan.');
      return;
    }

    setFormError(null);
    onSubmit({
      result: selectedCategoryKey,
      reasonId: effectiveSelectedReason.id,
      rescheduleDate: selectedCategoryKey === 'reschedule' ? draft.rescheduleDate.trim() : '',
      note: draft.note.trim(),
    });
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
    locked || submitting || hasQueuedReport || !selectedCategoryKey || !hasCheckin;

  return (
    <WoStatusModalShell
      open={open}
      titleId="modal-unsuccess-title"
      title="STATUS WO UNSUCCESS"
      subtitle={`WO ${order.ticketCode || order.id} • ${order.customerName || '—'}`}
      icon={<AlertTriangle className="w-4 h-4 text-[#9B2C37]" />}
      submitting={submitting}
      blockDismiss={cameraOpen}
      onClose={onClose}
      footer={
        <WoStatusModalFooter
          tone="danger"
          submitting={submitting}
          hasQueuedReport={hasQueuedReport}
          saveDisabled={saveDisabled}
          saveIcon={<AlertTriangle className="w-4 h-4" />}
          saveDataTestId="unsuccess-modal-save-btn"
          onCancel={onClose}
          onSave={handleSave}
        />
      }
    >
            {/* Photo Requirement Counter (Only Foto Rumah 0/1 or 1/1) */}
            <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-[#FAF5FF] border border-[#E7DDF2] text-[11px] font-mono">
              <span className="font-bold text-[#655B72]">Syarat Foto Unsuccess</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  data-testid="unsuccess-house-photo-counter"
                  className={`px-2 py-0.5 rounded-full font-bold border ${
                    hasCheckin
                      ? 'bg-[#E4F5EC] text-[#218A63] border-[#B7E4CC]'
                      : 'bg-[#FCE9EB] text-[#9B2C37] border-[#F2BCC2]'
                  }`}
                >
                  Foto Rumah {hasCheckin ? '1' : '0'}/1
                </span>
              </div>
            </div>

            {/* Warning + Ambil Foto Rumah OR Preview + Ambil Ulang */}
            {!hasCheckin ? (
              <div
                data-testid="unsuccess-photo-requirement-warning"
                className="p-3 rounded-xl bg-[#FFF2D9] border border-[#F2CF95] flex items-center justify-between gap-2.5 text-xs text-[#9D661F]"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <Camera className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-bold">Foto Rumah Belum Tersedia</div>
                    <div className="text-[11px] leading-snug">
                      Ambil foto rumah pelanggan sebagai bukti kunjungan.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canTakeCheckinPhoto}
                  onClick={() => onOpenCheckinCamera?.()}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#B45309]/40 bg-gradient-to-b from-[#F59E0B] to-[#D97706] hover:from-[#D97706] hover:to-[#B45309] text-white shadow-[0_1px_0_rgba(255,255,255,0.28)_inset,0_2px_6px_-1px_rgba(217,119,6,0.35)] text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  Ambil Foto Rumah
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E7DDF2] bg-[#FAF5FF] overflow-hidden">
                {latestCheckin ? (
                  <>
                    {latestCheckin.source === 'queue' ? (
                      <SignedEvidenceImage
                        blob={latestCheckin.item.blob}
                        alt="Preview foto check-in rumah (antrean offline)"
                        className="w-full h-40 object-cover"
                      />
                    ) : (
                      <SignedEvidenceImage
                        storagePath={latestCheckin.record.storagePath}
                        alt="Preview foto check-in rumah pelanggan"
                        className="w-full h-40 object-cover"
                      />
                    )}
                    <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                      <div className="min-w-0 text-[11px] leading-snug tabular-nums">
                        {latestCheckin.source === 'queue' ? (
                          <p className="font-semibold text-[#B45309]">
                            Menunggu sinkron ·{' '}
                            {formatDateTimeWIB(
                              typeof latestCheckin.item.meta?.captured_at_iso === 'string'
                                ? latestCheckin.item.meta.captured_at_iso
                                : latestCheckin.item.createdAt,
                            )}
                          </p>
                        ) : (
                          <p className="font-semibold text-[#218A63]">
                            Tersimpan ·{' '}
                            {latestCheckin.record.createdAt ||
                            typeof latestCheckin.record.meta?.captured_at_iso === 'string'
                              ? formatDateTimeWIB(
                                  typeof latestCheckin.record.meta?.captured_at_iso === 'string'
                                    ? latestCheckin.record.meta.captured_at_iso
                                    : latestCheckin.record.createdAt || '',
                                )
                              : 'Baru saja'}
                          </p>
                        )}
                        <p className="text-[#655B72] truncate font-mono">
                          {latestCheckin.source === 'queue'
                            ? `${formatCoords(latestCheckin.item.lat, latestCheckin.item.lng)} (${formatAccuracy(latestCheckin.item.accuracyM)})`
                            : `${formatCoords(latestCheckin.record.lat, latestCheckin.record.lng)} (${formatAccuracy(latestCheckin.record.accuracyM)})`}
                        </p>
                      </div>
                      {!locked && !hasQueuedReport && (
                        <button
                          type="button"
                          disabled={submitting || !onOpenCheckinCamera}
                          onClick={() => onOpenCheckinCamera?.()}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D4C2F8] bg-white hover:bg-[#F5EEFF] text-[#35105E] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 shrink-0" />
                          <span>Ambil Ulang</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-[#218A63]">
                    <span className="font-semibold">Foto rumah check-in sudah tersedia.</span>
                    {!locked && !hasQueuedReport && (
                      <button
                        type="button"
                        disabled={submitting || !onOpenCheckinCamera}
                        onClick={() => onOpenCheckinCamera?.()}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D4C2F8] bg-white hover:bg-[#F5EEFF] text-[#35105E] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>Ambil Ulang</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Strictly 3 Level-1 Category Cards: Pending, Reschedule, Cancel */}
            <div className="space-y-2">
              <label className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]">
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
                      className={`w-full min-h-[54px] px-3.5 py-3 rounded-xl border text-left flex items-start justify-between gap-3 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected ? meta.cardSelected : meta.cardIdle
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected ? meta.iconSelected : meta.iconIdle
                          }`}
                        >
                          {renderCategoryIcon(key)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold leading-snug flex items-center gap-2 flex-wrap">
                            <span>{meta.title}</span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[9.5px] font-bold ${meta.badge}`}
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
                          isSelected ? meta.radioSelected : 'border-[#CBD5E1]'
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
              <div className="space-y-3 pt-2 border-t border-[#E7DDF2]">
                <div className="space-y-2">
                  <label className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]">
                    Reason WO ({activeCategoryMeta.title}) *
                    {droplistFromCache ? ' (cache offline)' : ''}
                  </label>
                  {activeReasons.length === 0 ? (
                    <div
                      data-testid="unsuccess-reason-empty-warning"
                      className="p-3 rounded-xl bg-[#FFF2D9] border border-[#F2CF95] text-xs text-[#9D661F]"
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
                      className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]"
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
                        if (formError) setFormError(null);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF5FF] border border-[#E7DDF2] text-xs font-mono tabular-nums text-[#21152F] focus:outline-none focus:ring-2 focus:ring-[#2563EB] disabled:opacity-60"
                    />
                    {draft.rescheduleDate && (
                      <p className="text-[11px] font-medium text-[#1D4ED8] tabular-nums">
                        Dijadwalkan ulang ke: {formatDateWIB(draft.rescheduleDate)}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="unsuccess-remarks-input"
                      className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]"
                    >
                      Remarks *
                    </label>
                    <span className="font-mono text-[10px] text-[#82778E]">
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
                      if (formError) setFormError(null);
                    }}
                    placeholder="Masukkan keterangan penyebab atau kondisi pekerjaan..."
                    className={`w-full px-3 py-2.5 rounded-xl bg-[#FAF5FF] border border-[#E7DDF2] text-xs text-[#21152F] placeholder:text-[#82778E] focus:outline-none focus:ring-2 resize-none disabled:opacity-60 ${activeCategoryMeta.focusRing}`}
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
