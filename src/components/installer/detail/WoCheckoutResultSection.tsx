import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Save,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import type { InstallerWoDraft } from '../../../types/app';
import { Button } from '../../ui';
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
      className="group tactile-card rounded-[18px]"
    >
      {/* Header */}
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-[18px] group-open:rounded-b-none hover:bg-secondary/60 transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5">
            <ClipboardCheck className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-[15px] font-bold text-ink leading-snug">
              Check-Out &amp; Tanda Tangan
            </h2>
            <p className="text-[12px] text-ink-secondary leading-snug">
              Lengkapi catatan laporan dan tanda tangan pelanggan, lalu simpan draft. Kirim laporan melalui tombol{' '}
              <strong>COMPLETED</strong> atau <strong>UNSUCCESS</strong> di bilah bawah.
            </p>
          </div>
        </div>

        <span className="w-7 h-7 rounded-[8px] flex items-center justify-center text-primary shrink-0 mt-0.5">
          <ChevronDown
            className="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </summary>

      <div className="border-t border-border p-4 space-y-4">
        {hasCheckin && (
          <div className="rounded-[12px] bg-secondary/60 border border-border px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold text-ink-secondary">Ringkasan Sesi Kerja</p>
              <p
                className={`text-[12px] font-semibold tabular-nums ${
                  mandatoryReady ? 'text-status-done' : 'text-status-pending'
                }`}
              >
                Foto wajib {mandatoryFilled}/{mandatoryTotal} ·{' '}
                {mandatoryReady ? 'Lengkap' : 'Belum lengkap'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] font-semibold text-ink-secondary">Durasi</p>
              <p className="font-mono text-[17px] font-bold text-primary tabular-nums leading-tight">
                {formatClockTimer(checkinStartIso, nowMs)}
              </p>
            </div>
          </div>
        )}

      {/* Catatan Laporan */}
      <label className="block space-y-1.5">
        <span className="block text-[12.5px] font-semibold text-ink">
          Catatan Laporan (Wajib)
        </span>
        <textarea
          rows={3}
          disabled={locked}
          value={draft.note}
          onChange={(e) => onUpdateDraft({ note: e.target.value })}
          placeholder="Ringkasan hasil instalasi, kendala lapangan, atau konfirmasi pelanggan..."
          className="w-full px-3 py-2.5 rounded-[10px] border border-border bg-secondary/45 text-[13.5px] text-ink focus:border-primary disabled:opacity-60"
        />
      </label>

      {/* Tanda Tangan Pelanggan */}
      <div className="pt-3 border-t border-border space-y-1.5">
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
          <p className="text-[11px] text-ink-secondary tabular-nums">
            Diperbarui · {formatDateTimeWIB(draft.signatureUpdatedAt)}
          </p>
        )}
      </div>

      {/* Ringkasan Kesiapan Check-Out */}
      <div className="pt-3 border-t border-border grid grid-cols-3 gap-3 text-[11.5px]">
        {readinessItems.map((item) => (
          <div key={item.label} className="min-w-0 space-y-0.5">
            <p className="text-ink-secondary truncate">{item.label}</p>
            <p
              className={`font-semibold tabular-nums flex items-center gap-1 ${
                item.ok
                  ? 'text-status-done'
                  : item.value === 'Opsional'
                    ? 'text-ink-secondary'
                    : 'text-status-pending'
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
        <div className="rounded-[12px] border border-lilac-soft bg-selected/55 px-3 py-2.5 text-[12.5px] font-semibold text-primary flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-primary" strokeWidth={2} />
          <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
        </div>
      )}

      {/* Save Draft CTA */}
      {!locked && (
        <div className="space-y-2">
          <Button
            type="button"
            variant="soft"
            size="lg"
            fullWidth
            loading={draftSaving}
            disabled={submitting}
            onClick={onSaveDraft}
            leftIcon={<Save className="w-4 h-4 shrink-0 text-primary" strokeWidth={1.9} />}
          >
            {draftSaving ? 'Menyimpan...' : 'Simpan Draft'}
          </Button>

          <p
            className={`text-[11px] tabular-nums text-center sm:text-right ${
              draftError ? 'text-status-cancel font-medium' : 'text-ink-muted'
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
