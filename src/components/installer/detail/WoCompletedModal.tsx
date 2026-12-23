import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, ClipboardCheck } from 'lucide-react';
import type { DroplistItem, InstallerWoDraft, WorkOrderRow } from '../../../types/app';
import { SearchableReasonDropdown } from './SearchableReasonDropdown';
import {
  WoStatusModalErrorBanner,
  WoStatusModalFooter,
  WoStatusModalQueueNotices,
  WoStatusModalShell,
} from './WoStatusModalShell';
import { validateReportSubmission } from './woDetailUtils';

export interface WoCompletedSubmitOverride {
  result: 'done';
  reasonId: string;
  rescheduleDate: '';
  note: string;
}

export interface WoCompletedModalProps {
  open: boolean;
  order: WorkOrderRow;
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  hasFatPole: boolean;
  hasFatAttenuation: boolean;
  mandatoryFilled: number;
  mandatoryTotal: number;
  totalFilled: number;
  totalSlots: number;
  locked: boolean;
  hasQueuedReport: boolean;
  isOnline: boolean;
  submitting: boolean;
  droplists?: DroplistItem[];
  filteredDroplists: DroplistItem[];
  droplistFromCache: boolean;
  selectedReason?: DroplistItem | null;
  feedback?: { type: 'ok' | 'error' | 'info'; text: string } | null;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onGoToPhotos: () => void;
  onSubmit: (override?: WoCompletedSubmitOverride) => void;
  onClose: () => void;
}

export function WoCompletedModal({
  open,
  order,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
  locked,
  hasQueuedReport,
  isOnline,
  submitting,
  droplists,
  filteredDroplists,
  droplistFromCache,
  selectedReason = null,
  feedback = null,
  onUpdateDraft,
  onGoToPhotos,
  onSubmit,
  onClose,
}: WoCompletedModalProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [dismissedFeedbackText, setDismissedFeedbackText] = useState<string | null>(null);
  const prevOpenRef = useRef(false);
  const prevOrderIdRef = useRef(order.id);

  // Filter strictly active Level-2 reasons under result = done
  const activeReasons = useMemo(() => {
    const source = droplists && droplists.length > 0 ? droplists : filteredDroplists;
    return source.filter(
      (item) => item && item.active && String(item.result || '').trim().toLowerCase() === 'done',
    );
  }, [droplists, filteredDroplists]);

  const effectiveSelectedReason = useMemo(() => {
    if (activeReasons.length === 0) return null;
    if (draft.reasonId) {
      const match = activeReasons.find((r) => r.id === draft.reasonId);
      if (match) return match;
    }
    if (
      selectedReason &&
      selectedReason.active &&
      String(selectedReason.result || '').trim().toLowerCase() === 'done'
    ) {
      const match = activeReasons.find((r) => r.id === selectedReason.id);
      if (match) return match;
    }
    return null;
  }, [activeReasons, draft.reasonId, selectedReason]);

  // Extract remark template chip from selected reason's remark column only (never auto-fill Remarks)
  const remarkTemplates = useMemo(() => {
    const raw = effectiveSelectedReason?.remark?.trim();
    if (!raw) return [];
    return [raw];
  }, [effectiveSelectedReason]);

  // Clear transient errors when opening/switching WO, while preserving user's Reason WO & Remarks
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    const orderChanged = order.id !== prevOrderIdRef.current;
    if (justOpened || (open && orderChanged)) {
      setFormError(null);
      setDismissedFeedbackText(null);
    }
    prevOpenRef.current = open;
    prevOrderIdRef.current = order.id;
  }, [open, order.id]);

  // Auto-select Level-2 Reason WO only when there is strictly 1 active done option and none is chosen yet
  useEffect(() => {
    if (!open || locked || hasQueuedReport) return;
    if (activeReasons.length === 1 && draft.reasonId !== activeReasons[0].id) {
      onUpdateDraft({ result: 'done', reasonId: activeReasons[0].id, rescheduleDate: '' });
    }
  }, [open, locked, hasQueuedReport, activeReasons, draft.reasonId, onUpdateDraft]);

  // Clear dismissal whenever parent reports a new error message
  useEffect(() => {
    if (feedback?.type === 'error' && feedback.text !== dismissedFeedbackText) {
      setDismissedFeedbackText(null);
    }
  }, [feedback, dismissedFeedbackText]);

  if (!open) return null;

  const isMandatoryEvidenceReady =
    hasCheckin && hasFatPole && hasFatAttenuation && mandatoryFilled >= mandatoryTotal;

  const mandatoryItems: Array<{ label: string; ok: boolean }> = [
    { label: 'Foto Rumah', ok: hasCheckin },
    { label: 'FAT Pole', ok: hasFatPole },
    { label: 'Redaman FAT', ok: hasFatAttenuation },
  ];

  const handleSave = () => {
    if (locked || submitting || hasQueuedReport) return;

    if (activeReasons.length === 0) {
      setFormError(
        'Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin.',
      );
      return;
    }

    if (!effectiveSelectedReason) {
      setFormError('Pilih status penyelesaian / Reason WO (Level 2) terlebih dahulu.');
      return;
    }

    if (!draft.note.trim()) {
      setFormError('Remarks wajib diisi sebelum menyimpan penyelesaian Work Order.');
      return;
    }

    const validationErrs = validateReportSubmission({
      result: 'done',
      hasCheckin,
      hasFatPole,
      hasFatAttenuation,
      rescheduleDate: '',
      note: draft.note,
    });

    if (validationErrs.length > 0) {
      const missingPhotos = validationErrs.filter((e) => e !== 'Catatan laporan wajib diisi.');
      if (missingPhotos.length > 0) {
        setFormError(
          `Foto bukti wajib belum lengkap (${mandatoryFilled}/${mandatoryTotal}). Lengkapi: ${missingPhotos.join(', ')} terlebih dahulu.`,
        );
        return;
      }
      setFormError(validationErrs[0]);
      return;
    }

    setFormError(null);
    onSubmit({
      result: 'done',
      reasonId: effectiveSelectedReason.id,
      rescheduleDate: '',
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

  const saveDisabled = locked || submitting || hasQueuedReport || activeReasons.length === 0;

  return (
    <WoStatusModalShell
      open={open}
      titleId="modal-completed-title"
      title="STATUS WO COMPLETED"
      subtitle={`WO ${order.ticketCode || order.id} • ${order.customerName || '—'}`}
      icon={<CheckCircle2 className="w-4 h-4 text-[#218A63]" />}
      submitting={submitting}
      onClose={onClose}
      footer={
        <WoStatusModalFooter
          tone="emerald"
          submitting={submitting}
          hasQueuedReport={hasQueuedReport}
          saveDisabled={saveDisabled}
          saveIcon={<ClipboardCheck className="w-4 h-4" />}
          saveDataTestId="completed-modal-save-btn"
          onCancel={onClose}
          onSave={handleSave}
        />
      }
    >
      {/* Photo Requirement Box (Mandatory x/3 + Total) */}
      <div className="space-y-2.5 px-3 py-2.5 rounded-xl bg-[#FAF5FF] border border-[#E7DDF2] text-[11px] font-mono">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-bold text-[#655B72]">Syarat Foto Completed</span>
          <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
            <span
              data-testid="completed-mandatory-photo-counter"
              className={`px-2 py-0.5 rounded-full font-bold border ${
                isMandatoryEvidenceReady
                  ? 'bg-[#E4F5EC] text-[#218A63] border-[#B7E4CC]'
                  : 'bg-[#FCE9EB] text-[#9B2C37] border-[#F2BCC2]'
              }`}
            >
              Wajib {mandatoryFilled}/{mandatoryTotal}
            </span>
            <span
              data-testid="completed-total-photo-counter"
              className="px-2 py-0.5 rounded-full font-bold border bg-white text-[#655B72] border-[#E7DDF2]"
            >
              Total {totalFilled}/{totalSlots}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap font-sans">
          {mandatoryItems.map((item) => (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold ${
                item.ok
                  ? 'bg-[#E4F5EC]/80 text-[#1B6B4D] border-[#B7E4CC]'
                  : 'bg-white text-[#9B2C37] border-[#F2BCC2]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${item.ok ? 'bg-[#218A63]' : 'bg-[#BA1A1A]'}`}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Incomplete Evidence Notice + Lengkapi Foto CTA */}
      {!isMandatoryEvidenceReady && (
        <div
          data-testid="completed-photo-requirement-warning"
          className="p-3 rounded-xl bg-[#FFF2D9] border border-[#F2CF95] flex items-center justify-between gap-2.5 text-xs text-[#9D661F]"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Camera className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-bold">Foto Bukti Wajib Belum Lengkap</div>
              <div className="text-[11px] leading-snug">
                Foto bukti wajib masih{' '}
                <strong>
                  {mandatoryFilled}/{mandatoryTotal}
                </strong>
                . Lengkapi Foto Rumah, FAT Pole, dan Redaman FAT sebelum menyimpan.
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onGoToPhotos}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#B45309]/40 bg-gradient-to-b from-[#F59E0B] to-[#D97706] hover:from-[#D97706] hover:to-[#B45309] text-white shadow-[0_1px_0_rgba(255,255,255,0.28)_inset,0_2px_6px_-1px_rgba(217,119,6,0.35)] text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            Lengkapi Foto
          </button>
        </div>
      )}

      {/* Level 1 · Status WO: Completed */}
      <div className="rounded-xl bg-[#E4F5EC] border border-[#B7E4CC] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#218A63] block">
            Level 1 · Status WO
          </span>
          <span className="font-display text-sm font-extrabold text-[#1B6B4D]">Completed</span>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#B7E4CC] font-mono text-[10px] font-bold text-[#218A63] shrink-0">
          {activeReasons.length} Opsi
        </span>
      </div>

      {/* Level 2 Searchable Reason WO Dropdown (emerald, result = done, mandatory) */}
      <div className="space-y-2">
        <label className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]">
          Level 2 · Reason WO *
          {droplistFromCache ? ' (cache offline)' : ''}
        </label>
        {activeReasons.length === 0 ? (
          <div
            data-testid="completed-reason-empty-warning"
            className="p-3 rounded-xl bg-[#FFF2D9] border border-[#F2CF95] text-xs text-[#9D661F]"
          >
            Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin.
          </div>
        ) : (
          <SearchableReasonDropdown
            reasons={activeReasons}
            selectedReasonId={effectiveSelectedReason?.id || ''}
            selectedReasonName={effectiveSelectedReason?.reason}
            accentTone="emerald"
            disabled={locked || submitting || hasQueuedReport}
            placeholder="-- Pilih Hasil Penyelesaian (Level 2) --"
            searchPlaceholder="Cari alasan atau kategori pekerjaan..."
            dataTestId="completed-reason-dropdown"
            onSelectReason={(reason) => {
              onUpdateDraft({
                result: 'done',
                reasonId: reason.id,
                rescheduleDate: '',
              });
              setFormError(null);
            }}
          />
        )}
      </div>

      {/* Quick Remarks Template Chip (only when selected reason has remark; never auto-filled) */}
      {remarkTemplates.length > 0 && (
        <div className="space-y-1.5">
          <span className="block text-[10px] font-mono uppercase tracking-wider font-bold text-[#82778E]">
            Template Catatan Cepat
          </span>
          <div className="flex flex-wrap gap-1.5">
            {remarkTemplates.map((tpl, idx) => (
              <button
                key={`${tpl}-${idx}`}
                type="button"
                disabled={locked || submitting || hasQueuedReport}
                data-testid="completed-remark-template-chip"
                onClick={() => {
                  onUpdateDraft({ note: tpl });
                  setFormError(null);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-[#B7E4CC] bg-[#E4F5EC]/60 hover:bg-[#E4F5EC] text-[#1B6B4D] text-[11px] font-semibold text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {tpl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mandatory Remarks Field */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="completed-remarks-input"
            className="block text-[11px] font-mono uppercase tracking-wider font-bold text-[#655B72]"
          >
            Remarks *
          </label>
          <span className="font-mono text-[10px] text-[#82778E]">
            {draft.note.trim().length} karakter
          </span>
        </div>
        <textarea
          id="completed-remarks-input"
          rows={3}
          value={draft.note}
          disabled={locked || submitting || hasQueuedReport}
          onChange={(e) => {
            onUpdateDraft({ note: e.target.value });
            if (formError) setFormError(null);
          }}
          placeholder="Masukkan keterangan tambahan hasil pekerjaan..."
          className="w-full px-3 py-2.5 rounded-xl bg-[#FAF5FF] border border-[#E7DDF2] text-xs text-[#21152F] placeholder:text-[#82778E] focus:outline-none focus:ring-2 focus:ring-[#27A074] resize-none disabled:opacity-60"
        />
      </div>

      {/* Offline / Queue Info */}
      <WoStatusModalQueueNotices hasQueuedReport={hasQueuedReport} isOnline={isOnline} />

      {/* Dismissible In-Modal Error Banner */}
      {visibleError && (
        <WoStatusModalErrorBanner
          message={visibleError}
          dataTestId="completed-form-error"
          onDismiss={dismissError}
        />
      )}
    </WoStatusModalShell>
  );
}
