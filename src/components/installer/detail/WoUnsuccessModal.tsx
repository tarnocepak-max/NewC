import { useEffect } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  Save,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { formatDateWIB, getTodayIsoWIB } from '../../../lib/date';
import type { DroplistItem, InstallerWoDraft, WorkOrderRow } from '../../../types/app';
import {
  getUnsuccessResults,
  validateReportSubmission,
  type UnsuccessResultType,
} from './woDetailUtils';

const UNSUCCESS_OPTIONS: Record<
  UnsuccessResultType,
  {
    label: string;
    helper: string;
    icon: typeof Clock;
    activeClass: string;
    iconActiveClass: string;
  }
> = {
  pending: {
    label: 'Pending',
    helper: 'Ditunda / butuh tindak lanjut',
    icon: Clock,
    activeClass: 'bg-[#FFF8EB] border-[#B45309] text-[#B45309]',
    iconActiveClass: 'text-[#B45309]',
  },
  reschedule: {
    label: 'Reschedule',
    helper: 'Jadwalkan ulang ke tanggal lain',
    icon: CalendarClock,
    activeClass: 'bg-[#EEDBFF] border-[#7135B5] text-[#35105E]',
    iconActiveClass: 'text-[#7135B5]',
  },
  cancel: {
    label: 'Cancel',
    helper: 'Pekerjaan dibatalkan',
    icon: XCircle,
    activeClass: 'bg-[#FEF2F2] border-[#BA1A1A] text-[#BA1A1A]',
    iconActiveClass: 'text-[#BA1A1A]',
  },
};

interface WoUnsuccessModalProps {
  open: boolean;
  order: WorkOrderRow;
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  hasFatPole: boolean;
  hasFatAttenuation: boolean;
  locked: boolean;
  hasQueuedReport: boolean;
  isOnline: boolean;
  submitting: boolean;
  draftSaving: boolean;
  filteredDroplists: DroplistItem[];
  droplistFromCache: boolean;
  selectedReason: DroplistItem | null;
  feedback?: { type: 'ok' | 'error' | 'info'; text: string } | null;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onSaveDraft: () => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function WoUnsuccessModal({
  open,
  order,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  locked,
  hasQueuedReport,
  isOnline,
  submitting,
  draftSaving,
  filteredDroplists,
  droplistFromCache,
  selectedReason,
  feedback = null,
  onUpdateDraft,
  onSaveDraft,
  onSubmit,
  onClose,
}: WoUnsuccessModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open, submitting]);

  if (!open) return null;

  const allowedResults = getUnsuccessResults(hasCheckin);
  const effectiveResult: '' | UnsuccessResultType =
    draft.result === 'pending' || draft.result === 'reschedule' || draft.result === 'cancel'
      ? draft.result
      : '';

  const errors = validateReportSubmission({
    result: effectiveResult,
    hasCheckin,
    hasFatPole,
    hasFatAttenuation,
    rescheduleDate: draft.rescheduleDate,
    note: draft.note,
  });

  const checklist: Array<{ label: string; ok: boolean; status: string }> = [];
  if (effectiveResult === 'pending') {
    checklist.push({
      label: 'Check-In (Foto Rumah)',
      ok: hasCheckin,
      status: hasCheckin ? 'Lengkap' : 'Wajib',
    });
  }
  if (effectiveResult === 'reschedule') {
    checklist.push({
      label: 'Tanggal Jadwal Ulang',
      ok: Boolean(draft.rescheduleDate.trim()),
      status: draft.rescheduleDate.trim() ? formatDateWIB(draft.rescheduleDate) : 'Wajib',
    });
  }
  checklist.push({
    label: 'Catatan Kendala / Alasan',
    ok: Boolean(draft.note.trim()),
    status: draft.note.trim() ? 'Terisi' : 'Wajib',
  });

  const submitDisabled =
    locked || submitting || hasQueuedReport || !effectiveResult || errors.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1F1638]/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-unsuccess-title"
        className="w-full sm:max-w-lg max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E8DDFF] flex flex-col overflow-hidden text-[#1F1638]"
      >
        {/* Header */}
        <header className="px-4 py-3.5 border-b border-[#F5C2C2] bg-[#FEF2F2] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#BA1A1A] text-white flex items-center justify-center shrink-0">
              <XCircle className="w-4.5 h-4.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h2
                id="modal-unsuccess-title"
                className="text-[15px] font-bold text-[#BA1A1A] leading-tight truncate"
              >
                Laporan UNSUCCESS
              </h2>
              <p className="text-[11.5px] font-mono text-[#991B1B] tabular-nums truncate">
                {order.ticketCode || order.id} · {order.customerName || '—'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup modal Unsuccess"
            className="w-9 h-9 rounded-xl bg-white/85 hover:bg-white border border-[#F5C2C2] text-[#BA1A1A] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4.5 h-4.5" strokeWidth={2} />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {!hasCheckin && (
            <div className="rounded-xl border border-[#F5D8A8] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#B45309] leading-snug">
              Belum check-in: hanya <strong>Reschedule</strong> atau <strong>Cancel</strong> yang dapat dikirim tanpa foto check-in.
            </div>
          )}

          {/* Pilihan Jenis Unsuccess */}
          <div className="space-y-2">
            <p className="text-[12.5px] font-bold text-[#1F1638]">Pilih Hasil Unsuccess</p>
            <div
              className={`grid gap-2 ${
                allowedResults.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {allowedResults.map((key) => {
                const opt = UNSUCCESS_OPTIONS[key];
                const Icon = opt.icon;
                const selected = effectiveResult === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={locked || submitting}
                    aria-pressed={selected}
                    onClick={() =>
                      onUpdateDraft({
                        result: key,
                        reasonId: '',
                        rescheduleDate: key === 'reschedule' ? draft.rescheduleDate : '',
                      })
                    }
                    className={`min-h-[60px] px-3 py-2.5 rounded-xl border text-left flex sm:flex-col items-center sm:items-start justify-between gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                      selected
                        ? opt.activeClass
                        : 'bg-[#FAF5FF] border-[#E8DDFF] text-[#1F1638] hover:bg-[#EEDBFF]/50'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[13px] font-bold leading-tight">{opt.label}</p>
                      <p
                        className={`text-[11px] leading-tight ${
                          selected ? 'opacity-85' : 'text-[#655C70]'
                        }`}
                      >
                        {opt.helper}
                      </p>
                    </div>
                    <Icon
                      className={`w-4.5 h-4.5 shrink-0 ${
                        selected ? opt.iconActiveClass : 'text-[#82778E]'
                      }`}
                      strokeWidth={2}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alasan (Droplist) */}
          {effectiveResult && (
            <label className="block space-y-1.5">
              <span className="block text-[12.5px] font-semibold text-[#1F1638]">
                Alasan{droplistFromCache ? ' (dari cache offline)' : ''}
              </span>
              <select
                disabled={locked || submitting}
                value={draft.reasonId}
                onChange={(e) => onUpdateDraft({ reasonId: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
              >
                <option value="">
                  {filteredDroplists.length > 0 ? '— Pilih alasan —' : 'Tidak ada alasan aktif'}
                </option>
                {filteredDroplists.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.reason}
                  </option>
                ))}
              </select>
              {selectedReason?.remark && (
                <p className="rounded-xl bg-[#FAF5FF] border border-[#E8DDFF] px-3 py-2 text-[11.5px] text-[#655C70] leading-snug">
                  {selectedReason.remark}
                </p>
              )}
            </label>
          )}

          {/* Tanggal Jadwal Ulang */}
          {effectiveResult === 'reschedule' && (
            <label className="block space-y-1.5">
              <span className="block text-[12.5px] font-semibold text-[#1F1638]">
                Tanggal Jadwal Ulang (Wajib)
              </span>
              <input
                type="date"
                min={getTodayIsoWIB()}
                disabled={locked || submitting}
                value={draft.rescheduleDate}
                onChange={(e) => onUpdateDraft({ rescheduleDate: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
              />
            </label>
          )}

          {/* Catatan Wajib */}
          <label className="block space-y-1.5">
            <span className="block text-[12.5px] font-semibold text-[#1F1638]">
              Catatan Laporan (Wajib)
            </span>
            <textarea
              rows={3}
              disabled={locked || submitting}
              value={draft.note}
              onChange={(e) => onUpdateDraft({ note: e.target.value })}
              placeholder="Jelaskan kendala lapangan atau alasan hasil unsuccess..."
              className="w-full px-3 py-2.5 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
            />
          </label>

          {/* Ringkasan Checklist */}
          {effectiveResult && (
            <ul className="divide-y divide-[#E8DDFF] rounded-2xl border border-[#E8DDFF] bg-white overflow-hidden">
              {checklist.map((item) => (
                <li
                  key={item.label}
                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-[12px]"
                >
                  <span className="flex items-center gap-2 min-w-0 text-[#1F1638]">
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" strokeWidth={2} />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-[#BA1A1A] shrink-0" strokeWidth={2} />
                    )}
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span
                    className={`font-semibold shrink-0 tabular-nums ${
                      item.ok ? 'text-[#15803D]' : 'text-[#BA1A1A]'
                    }`}
                  >
                    {item.status}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* Alerts */}
          {hasQueuedReport && (
            <div className="rounded-xl border border-[#D4C2F8] bg-[#EEDBFF]/50 px-3 py-2.5 text-[12.5px] font-semibold text-[#35105E] flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={2} />
              <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
            </div>
          )}

          {!isOnline && !hasQueuedReport && (
            <div className="rounded-xl border border-[#F5D8A8] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#B45309] flex items-center gap-2">
              <CloudOff className="w-4 h-4 shrink-0" strokeWidth={2} />
              <span>Sedang offline: laporan akan masuk antrean IndexedDB dan dikirim otomatis saat online.</span>
            </div>
          )}

          {!locked && errors.length > 0 && (
            <div className="rounded-xl border border-[#F5C2C2] bg-[#FEF2F2] p-3 space-y-1 text-[12px] text-[#BA1A1A]">
              <p className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Belum dapat mengirim laporan:</span>
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {feedback && feedback.type === 'error' && (
            <div className="rounded-xl border border-[#F5C2C2] bg-[#FEF2F2] px-3 py-2 text-[12px] font-medium text-[#BA1A1A]">
              {feedback.text}
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 py-3 border-t border-[#E8DDFF] bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] grid grid-cols-[auto_1fr] gap-2.5 shrink-0">
          <button
            type="button"
            disabled={draftSaving || submitting}
            onClick={onSaveDraft}
            className="min-h-[48px] px-4 rounded-xl border border-[#D4C2F8] bg-[#FAF5FF] hover:bg-[#EEDBFF] disabled:opacity-55 text-[#35105E] text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            {draftSaving ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
            ) : (
              <Save className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={1.9} />
            )}
            <span>Simpan Draft</span>
          </button>

          <button
            type="button"
            disabled={submitDisabled}
            onClick={onSubmit}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#BA1A1A] hover:bg-[#991B1B] disabled:bg-[#E8DDFF] disabled:text-[#655C70] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
                <span>Mengirim...</span>
              </>
            ) : hasQueuedReport ? (
              <>
                <Clock className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Menunggu Sinkron</span>
              </>
            ) : !isOnline ? (
              <>
                <CloudOff className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Simpan Antrean Offline</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Kirim UNSUCCESS</span>
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}
