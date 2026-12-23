import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  Save,
  Send,
  X,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import type { DroplistItem, InstallerWoDraft, WorkOrderRow } from '../../../types/app';
import { SignaturePad } from '../SignaturePad';
import { formatClockTimer, validateReportSubmission } from './woDetailUtils';

interface WoCompletedModalProps {
  open: boolean;
  order: WorkOrderRow;
  fullAddress: string;
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  hasFatPole: boolean;
  hasFatAttenuation: boolean;
  checkinStartIso: string | null;
  nowMs: number;
  mandatoryFilled: number;
  mandatoryTotal: number;
  totalFilled: number;
  totalSlots: number;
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

export function WoCompletedModal({
  open,
  order,
  fullAddress,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  checkinStartIso,
  nowMs,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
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
}: WoCompletedModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open, submitting]);

  if (!open) return null;

  const errors = validateReportSubmission({
    result: 'done',
    hasCheckin,
    hasFatPole,
    hasFatAttenuation,
    rescheduleDate: '',
    note: draft.note,
  });

  const checklist: Array<{ label: string; ok: boolean; status: string; optional?: boolean }> = [
    {
      label: 'Check-In (Foto Rumah)',
      ok: hasCheckin,
      status: hasCheckin ? 'Lengkap' : 'Wajib',
    },
    {
      label: 'Foto FAT Pole',
      ok: hasFatPole,
      status: hasFatPole ? 'Lengkap' : 'Wajib',
    },
    {
      label: 'Foto Redaman FAT',
      ok: hasFatAttenuation,
      status: hasFatAttenuation ? 'Lengkap' : 'Wajib',
    },
    {
      label: 'Catatan Laporan',
      ok: Boolean(draft.note.trim()),
      status: draft.note.trim() ? 'Terisi' : 'Wajib',
    },
    {
      label: 'Tanda Tangan Pelanggan',
      ok: Boolean(draft.signatureBlob),
      status: draft.signatureBlob ? 'Terisi' : 'Opsional',
      optional: true,
    },
  ];

  const submitDisabled = locked || submitting || hasQueuedReport || errors.length > 0;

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
        aria-labelledby="modal-completed-title"
        className="w-full sm:max-w-lg max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E8DDFF] flex flex-col overflow-hidden text-[#1F1638]"
      >
        {/* Header */}
        <header className="px-4 py-3.5 border-b border-[#E8DDFF] bg-[#EEFBF3] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4.5 h-4.5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h2
                id="modal-completed-title"
                className="text-[15px] font-bold text-[#15803D] leading-tight truncate"
              >
                Konfirmasi COMPLETED
              </h2>
              <p className="text-[11.5px] font-mono text-[#166534] tabular-nums truncate">
                {order.ticketCode || order.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup modal Completed"
            className="w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-[#B8E7C9] text-[#15803D] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4.5 h-4.5" strokeWidth={2} />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Ringkasan WO & Data Teknis */}
          <section className="rounded-2xl bg-[#FAF5FF] border border-[#E8DDFF] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-semibold text-[#655C70] uppercase tracking-wide">
                  Ringkasan Pekerjaan
                </p>
                <p className="text-[13.5px] font-bold text-[#1F1638] truncate">
                  {order.customerName || '—'}
                </p>
                {fullAddress && (
                  <p className="text-[11.5px] text-[#655C70] line-clamp-2 leading-snug">
                    {fullAddress}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-[11px] font-semibold text-[#655C70]">Durasi</p>
                <p className="font-mono text-[15px] font-bold text-[#7135B5] tabular-nums">
                  {formatClockTimer(checkinStartIso, nowMs)}
                </p>
              </div>
            </div>

            <dl className="pt-2 border-t border-[#E8DDFF] grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
              <div className="min-w-0">
                <dt className="text-[#655C70] text-[11px]">Foto Wajib / Total</dt>
                <dd className="font-mono font-bold text-[#1F1638] tabular-nums">
                  {mandatoryFilled}/{mandatoryTotal} ({totalFilled}/{totalSlots} total)
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[#655C70] text-[11px]">SN / MAC ONT</dt>
                <dd className="font-mono font-semibold text-[#1F1638] truncate">
                  {draft.snOnt.trim() || '—'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[#655C70] text-[11px]">Redaman OPM</dt>
                <dd className="font-mono font-semibold text-[#1F1638] tabular-nums truncate">
                  {draft.opmDbm.trim() ? `${draft.opmDbm.trim()} dBm` : '—'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[#655C70] text-[11px]">Tindakan</dt>
                <dd className="font-medium text-[#1F1638] truncate">
                  {draft.actionTaken.trim() || '—'}
                </dd>
              </div>
              <div className="col-span-2 min-w-0">
                <dt className="text-[#655C70] text-[11px]">Material</dt>
                <dd className="font-medium text-[#1F1638] break-words">
                  {draft.materials.trim() || '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Checklist Kelengkapan */}
          <section className="space-y-2">
            <h3 className="text-[12.5px] font-bold text-[#1F1638]">Checklist Kelengkapan</h3>
            <ul className="divide-y divide-[#E8DDFF] rounded-2xl border border-[#E8DDFF] bg-white overflow-hidden">
              {checklist.map((item) => (
                <li
                  key={item.label}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                >
                  <span className="flex items-center gap-2 min-w-0 text-[#1F1638]">
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" strokeWidth={2} />
                    ) : item.optional ? (
                      <Clock className="w-4 h-4 text-[#655C70] shrink-0" strokeWidth={1.9} />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-[#BA1A1A] shrink-0" strokeWidth={2} />
                    )}
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span
                    className={`text-[11.5px] font-semibold shrink-0 ${
                      item.ok
                        ? 'text-[#15803D]'
                        : item.optional
                          ? 'text-[#655C70]'
                          : 'text-[#BA1A1A]'
                    }`}
                  >
                    {item.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Alasan (Droplist opsional jika ada) */}
          {filteredDroplists.length > 0 && (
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
                <option value="">— Pilih alasan —</option>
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
              placeholder="Ringkasan hasil instalasi dan konfirmasi pelanggan..."
              className="w-full px-3 py-2.5 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
            />
          </label>

          {/* Tanda Tangan */}
          <div className="pt-2 border-t border-[#E8DDFF] space-y-1.5">
            <SignaturePad
              existingBlob={draft.signatureBlob}
              disabled={locked || submitting}
              onChange={(blob) =>
                onUpdateDraft({
                  signatureBlob: blob,
                  signatureUpdatedAt: blob ? new Date().toISOString() : null,
                })
              }
            />
            {draft.signatureUpdatedAt && (
              <p className="text-[11px] text-[#655C70] tabular-nums">
                Diperbarui · {formatDateTimeWIB(draft.signatureUpdatedAt)}
              </p>
            )}
          </div>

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
                <span>Lengkapi syarat berikut sebelum kirim:</span>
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
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:bg-[#E8DDFF] disabled:text-[#655C70] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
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
                <span>Kirim COMPLETED</span>
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}
