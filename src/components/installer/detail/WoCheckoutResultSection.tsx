import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudOff,
  Loader2,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../../lib/date';
import type { DroplistItem, InstallerWoDraft, ReportResultType } from '../../../types/app';
import { SignaturePad } from '../SignaturePad';
import { formatClockTimer } from './woDetailUtils';

const RESULT_OPTIONS: Array<{
  value: ReportResultType;
  label: string;
  helper: string;
  icon: typeof CheckCircle2;
  activeClass: string;
  iconActiveClass: string;
}> = [
  {
    value: 'done',
    label: 'Complete (Done)',
    helper: 'Instalasi selesai & normal',
    icon: CheckCircle2,
    activeClass: 'bg-[#EEFBF3] border-[#15803D] text-[#15803D]',
    iconActiveClass: 'text-[#15803D]',
  },
  {
    value: 'pending',
    label: 'Unsuccess — Pending',
    helper: 'Ditunda / butuh tindak lanjut',
    icon: Clock,
    activeClass: 'bg-[#FFF8EB] border-[#B45309] text-[#B45309]',
    iconActiveClass: 'text-[#B45309]',
  },
  {
    value: 'reschedule',
    label: 'Unsuccess — Reschedule',
    helper: 'Dijadwalkan ke tanggal lain',
    icon: CalendarClock,
    activeClass: 'bg-[#EEDBFF] border-[#7135B5] text-[#35105E]',
    iconActiveClass: 'text-[#7135B5]',
  },
  {
    value: 'cancel',
    label: 'Unsuccess — Cancel',
    helper: 'Pekerjaan dibatalkan',
    icon: XCircle,
    activeClass: 'bg-[#FEF2F2] border-[#BA1A1A] text-[#BA1A1A]',
    iconActiveClass: 'text-[#BA1A1A]',
  },
];

interface WoCheckoutResultSectionProps {
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  checkinStartIso: string | null;
  nowMs: number;
  mandatoryFilled: number;
  mandatoryTotal: number;
  locked: boolean;
  hasQueuedReport?: boolean;
  isOnline: boolean;
  submitting: boolean;
  draftSaving?: boolean;
  draftSavedAt?: string | null;
  draftError?: string | null;
  filteredDroplists: DroplistItem[];
  droplistFromCache: boolean;
  selectedReason: DroplistItem | null;
  validationErrors: string[];
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onSaveDraft: () => void;
  onSubmitFinal: () => void;
}

export function WoCheckoutResultSection({
  draft,
  hasCheckin,
  checkinStartIso,
  nowMs,
  mandatoryFilled,
  mandatoryTotal,
  locked,
  hasQueuedReport = false,
  isOnline,
  submitting,
  draftSaving = false,
  draftSavedAt = null,
  draftError = null,
  filteredDroplists,
  droplistFromCache,
  selectedReason,
  validationErrors,
  onUpdateDraft,
  onSaveDraft,
  onSubmitFinal,
}: WoCheckoutResultSectionProps) {
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;
  const visibleOptions = RESULT_OPTIONS.filter(
    (opt) => hasCheckin || opt.value === 'reschedule' || opt.value === 'cancel',
  );

  const notePlaceholder =
    draft.result === 'done'
      ? 'Ringkasan hasil instalasi, sinyal ONT, dan konfirmasi pelanggan...'
      : 'Jelaskan kendala lapangan atau alasan hasil unsuccess...';

  const readinessItems: Array<{ label: string; ok: boolean; value: string }> = [
    {
      label: 'Hasil',
      ok: Boolean(draft.result),
      value: draft.result ? draft.result.toUpperCase() : 'Belum dipilih',
    },
    {
      label: 'Foto Wajib',
      ok:
        draft.result === 'done'
          ? mandatoryReady
          : draft.result === 'pending'
            ? hasCheckin
            : true,
      value: `${mandatoryFilled}/${mandatoryTotal}`,
    },
    {
      label: 'Catatan',
      ok: Boolean(draft.note.trim()),
      value: draft.note.trim() ? 'Terisi' : 'Wajib',
    },
    {
      label: 'Tanda Tangan',
      ok: Boolean(draft.signatureBlob),
      value: draft.signatureBlob ? 'Terisi' : 'Opsional',
    },
  ];

  const draftStatusText = draftError
    ? draftError
    : draftSaving
      ? 'Menyimpan draft ke perangkat...'
      : draftSavedAt
        ? `Draft terakhir disimpan · ${formatDateTimeWIB(draftSavedAt)}`
        : 'Draft belum disimpan manual — tersimpan otomatis di perangkat.';

  return (
    <section
      id="section-result"
      aria-label="Check-Out dan Tanda Tangan"
      className="rounded-2xl bg-white border border-[#E8DDFF] p-4 space-y-4"
    >
      {/* Header */}
      <div className="space-y-3 pb-3 border-b border-[#E8DDFF]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0 mt-0.5">
            <ClipboardCheck className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-[15px] font-bold text-[#1F1638] leading-snug">
              Check-Out &amp; Tanda Tangan
            </h2>
            <p className="text-[12px] text-[#655C70] leading-snug">
              Pilih hasil pengerjaan, lengkapi alasan &amp; tanda tangan pelanggan, simpan draft, atau kirim laporan akhir.
            </p>
          </div>
        </div>

        {!hasCheckin && (
          <div className="rounded-xl border border-[#F5D8A8] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#B45309] leading-snug">
            Belum check-in: hanya <strong>Reschedule</strong> atau <strong>Cancel</strong> yang dapat dikirim tanpa foto check-in.
          </div>
        )}

        {hasCheckin && (
          <div className="rounded-xl bg-[#FAF5FF] border border-[#E8DDFF] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#655C70]">Ringkasan Sesi Kerja</p>
              <p
                className={`text-[12px] font-semibold tabular-nums ${
                  mandatoryReady ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                Foto wajib {mandatoryFilled}/{mandatoryTotal} ·{' '}
                {mandatoryReady ? 'Lengkap' : 'Belum lengkap'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] font-semibold text-[#655C70]">Durasi</p>
              <p className="font-mono text-[17px] font-bold text-[#7135B5] tabular-nums leading-tight">
                {formatClockTimer(checkinStartIso, nowMs)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Pilihan Hasil */}
      <div className="space-y-2">
        <p className="text-[12.5px] font-semibold text-[#1F1638]">Hasil Pengerjaan</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {visibleOptions.map((opt) => {
            const selected = draft.result === opt.value;
            const Icon = opt.icon;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={locked}
                aria-pressed={selected}
                onClick={() =>
                  onUpdateDraft({
                    result: opt.value,
                    reasonId: '',
                    rescheduleDate: opt.value === 'reschedule' ? draft.rescheduleDate : '',
                  })
                }
                className={`min-h-[58px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-50 transition-colors ${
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
      {draft.result && (
        <label className="block space-y-1.5">
          <span className="block text-[12.5px] font-semibold text-[#1F1638]">
            Alasan{droplistFromCache ? ' (dari cache offline)' : ''}
          </span>
          <select
            disabled={locked}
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
      {draft.result === 'reschedule' && (
        <label className="block space-y-1.5">
          <span className="block text-[12.5px] font-semibold text-[#1F1638]">
            Tanggal Jadwal Ulang (Wajib)
          </span>
          <input
            type="date"
            min={getTodayIsoWIB()}
            disabled={locked}
            value={draft.rescheduleDate}
            onChange={(e) => onUpdateDraft({ rescheduleDate: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
          />
          {draft.rescheduleDate && (
            <p className="text-[11.5px] font-medium text-[#35105E] tabular-nums">
              Dijadwalkan ulang ke: {formatDateWIB(draft.rescheduleDate)}
            </p>
          )}
        </label>
      )}

      {/* Catatan Laporan */}
      <label className="block space-y-1.5">
        <span className="block text-[12.5px] font-semibold text-[#1F1638]">
          Catatan Laporan (Wajib)
        </span>
        <textarea
          rows={3}
          disabled={locked}
          value={draft.note}
          onChange={(e) => onUpdateDraft({ note: e.target.value })}
          placeholder={notePlaceholder}
          className="w-full px-3 py-2.5 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
        />
      </label>

      {/* Tanda Tangan Pelanggan */}
      <div className="pt-3 border-t border-[#E8DDFF] space-y-1.5">
        <SignaturePad
          existingBlob={draft.signatureBlob}
          disabled={locked}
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

      {/* Ringkasan Kesiapan Check-Out (unboxed clean strip) */}
      <div className="pt-3 border-t border-[#E8DDFF] grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11.5px]">
        {readinessItems.map((item) => (
          <div key={item.label} className="min-w-0 space-y-0.5">
            <p className="text-[#655C70] truncate">{item.label}</p>
            <p
              className={`font-semibold tabular-nums flex items-center gap-1 ${
                item.ok
                  ? 'text-[#15803D]'
                  : item.value === 'Opsional'
                    ? 'text-[#655C70]'
                    : 'text-[#B45309]'
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              )}
              <span className="truncate">{item.value}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Validation Status */}
      {!locked && validationErrors.length > 0 && (
        <div className="rounded-xl border border-[#F5C2C2] bg-[#FEF2F2] p-3 space-y-1.5 text-[12.5px] text-[#BA1A1A]">
          <p className="font-bold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>Belum dapat check-out / kirim laporan:</span>
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-[12px]">
            {validationErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {!locked && draft.result && validationErrors.length === 0 && !hasQueuedReport && (
        <div className="rounded-xl border border-[#B8E7C9] bg-[#EEFBF3] px-3 py-2.5 text-[12.5px] font-semibold text-[#15803D] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} />
          <span>Semua syarat wajib terpenuhi. Laporan siap dikirim.</span>
        </div>
      )}

      {!locked && hasQueuedReport && (
        <div className="rounded-xl border border-[#D4C2F8] bg-[#EEDBFF]/50 px-3 py-2.5 text-[12.5px] font-semibold text-[#35105E] flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={2} />
          <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
        </div>
      )}

      {/* Save Draft + Submit CTAs */}
      {!locked && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2.5">
            <button
              type="button"
              disabled={draftSaving || submitting}
              onClick={onSaveDraft}
              className="min-h-[50px] px-4 rounded-xl border border-[#D4C2F8] bg-[#FAF5FF] hover:bg-[#EEDBFF] disabled:opacity-55 text-[#35105E] text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {draftSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={1.9} />
                  <span>Simpan Draft</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={submitting || hasQueuedReport || validationErrors.length > 0}
              onClick={onSubmitFinal}
              className="w-full min-h-[50px] px-4 rounded-xl bg-[#7135B5] hover:bg-[#5E2A99] disabled:bg-[#E8DDFF] disabled:text-[#655C70] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4.5 h-4.5 animate-spin shrink-0" strokeWidth={2} />
                  <span>Mengirim Laporan...</span>
                </>
              ) : hasQueuedReport ? (
                <>
                  <Clock className="w-4.5 h-4.5 shrink-0" strokeWidth={2} />
                  <span>Menunggu Sinkron</span>
                </>
              ) : !isOnline ? (
                <>
                  <CloudOff className="w-4.5 h-4.5 shrink-0" strokeWidth={2} />
                  <span>Simpan ke Antrean Offline</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>{hasCheckin ? 'Check-Out & Kirim Laporan' : 'Kirim Laporan'}</span>
                </>
              )}
            </button>
          </div>

          <p
            className={`text-[11px] tabular-nums text-center sm:text-right ${
              draftError ? 'text-[#BA1A1A] font-medium' : 'text-[#82778E]'
            }`}
          >
            {draftStatusText}
          </p>
        </div>
      )}
    </section>
  );
}
