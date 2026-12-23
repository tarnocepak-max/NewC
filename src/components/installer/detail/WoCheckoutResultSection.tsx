import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Loader2,
  Save,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import type { InstallerWoDraft } from '../../../types/app';
import { SignaturePad } from '../SignaturePad';
import { formatClockTimer } from './woDetailUtils';

interface WoCheckoutResultSectionProps {
  draft: InstallerWoDraft;
  hasCheckin: boolean;
  checkinStartIso: string | null;
  nowMs: number;
  mandatoryFilled: number;
  mandatoryTotal: number;
  locked: boolean;
  hasQueuedReport?: boolean;
  submitting: boolean;
  draftSaving?: boolean;
  draftSavedAt?: string | null;
  draftError?: string | null;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onSaveDraft: () => void;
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
  submitting,
  draftSaving = false,
  draftSavedAt = null,
  draftError = null,
  onUpdateDraft,
  onSaveDraft,
}: WoCheckoutResultSectionProps) {
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;

  const readinessItems: Array<{ label: string; ok: boolean; value: string }> = [
    {
      label: 'Foto Wajib',
      ok: mandatoryReady,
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
    <details
      id="section-result"
      aria-label="Check-Out dan Tanda Tangan"
      open
      className="group rounded-2xl bg-white border border-[#E8DDFF]"
    >
      {/* Header */}
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-2xl group-open:rounded-b-none hover:bg-[#FAF5FF] transition-colors focus-visible:outline-2 focus-visible:outline-[#7135B5] focus-visible:outline-offset-[-2px]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0 mt-0.5">
            <ClipboardCheck className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-[15px] font-bold text-[#1F1638] leading-snug">
              Check-Out &amp; Tanda Tangan
            </h2>
            <p className="text-[12px] text-[#655C70] leading-snug">
              Lengkapi catatan laporan dan tanda tangan pelanggan, lalu simpan draft. Kirim laporan melalui tombol{' '}
              <strong>COMPLETED</strong> atau <strong>UNSUCCESS</strong> di bilah bawah.
            </p>
          </div>
        </div>

        <span className="w-7 h-7 rounded-lg flex items-center justify-center text-[#7135B5] shrink-0 mt-0.5">
          <ChevronDown
            className="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </summary>

      <div className="border-t border-[#E8DDFF] p-4 space-y-4">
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
          placeholder="Ringkasan hasil instalasi, kendala lapangan, atau konfirmasi pelanggan..."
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

      {/* Ringkasan Kesiapan Check-Out */}
      <div className="pt-3 border-t border-[#E8DDFF] grid grid-cols-3 gap-3 text-[11.5px]">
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

      {!locked && hasQueuedReport && (
        <div className="rounded-xl border border-[#D4C2F8] bg-[#EEDBFF]/50 px-3 py-2.5 text-[12.5px] font-semibold text-[#35105E] flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-[#7135B5]" strokeWidth={2} />
          <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
        </div>
      )}

      {/* Save Draft CTA */}
      {!locked && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={draftSaving || submitting}
            onClick={onSaveDraft}
            className="w-full min-h-[50px] px-4 rounded-xl border border-[#D4C2F8] bg-[#FAF5FF] hover:bg-[#EEDBFF] disabled:opacity-55 text-[#35105E] text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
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

          <p
            className={`text-[11px] tabular-nums text-center sm:text-right ${
              draftError ? 'text-[#BA1A1A] font-medium' : 'text-[#82778E]'
            }`}
          >
            {draftStatusText}
          </p>
        </div>
      )}
      </div>
    </details>
  );
}
