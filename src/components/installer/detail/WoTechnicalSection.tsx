import {
  Activity,
  ChevronDown,
  Package,
  ScanBarcode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import type { InstallerWoDraft } from '../../../types/app';
import { Button } from '../../ui';

interface WoTechnicalSectionProps {
  draft: InstallerWoDraft;
  locked: boolean;
  draftSaving?: boolean;
  draftSavedAt?: string | null;
  draftError?: string | null;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onOpenScanner: () => void;
}


export function WoTechnicalSection({
  draft,
  locked,
  draftSaving = false,
  draftSavedAt = null,
  draftError = null,
  onUpdateDraft,
  onOpenScanner,
}: WoTechnicalSectionProps) {
  const filledCount = [
    draft.snOnt.trim(),
    draft.opmDbm.trim(),
    draft.materials.trim(),
  ].filter(Boolean).length;

  const draftLabel = draftError
    ? draftError
    : draftSaving
      ? 'Menyimpan draft...'
      : draftSavedAt
        ? `Draft tersimpan · ${formatDateTimeWIB(draftSavedAt)}`
        : 'Draft tersimpan otomatis di perangkat.';

  return (
    <details
      id="section-technical"
      aria-label="Technical Information"
      open
      className="group tactile-card rounded-[18px]"
    >
      {/* Header */}
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-[18px] group-open:rounded-b-none hover:bg-secondary/60 transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-[15px] font-bold text-ink leading-snug">
              Technical Information
            </h2>
            <p className="text-[12px] text-ink-secondary leading-snug">
              Data perangkat ONT, redaman, dan material.
            </p>
            <p
              className={`text-[11px] tabular-nums leading-snug ${
                draftError ? 'text-status-cancel font-medium' : 'text-ink-muted'
              }`}
            >
              {draftLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          <span className="font-mono text-[12px] font-bold text-primary tabular-nums shrink-0 whitespace-nowrap">
            {filledCount}/3 terisi
          </span>
          <span className="w-7 h-7 rounded-[8px] flex items-center justify-center text-primary shrink-0">
            <ChevronDown
              className="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
              strokeWidth={2}
              aria-hidden="true"
            />
          </span>
        </div>
      </summary>

      <div className="border-t border-border p-4 space-y-4">

      {/* SN / MAC ONT + Redaman OPM */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.45fr_1fr] gap-3.5 items-start">
        <div className="space-y-1.5 min-w-0">
          <label
            htmlFor="wo-sn-ont"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
            <span>SN / MAC ONT</span>
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                id="wo-sn-ont"
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                disabled={locked}
                value={draft.snOnt}
                onChange={(e) => onUpdateDraft({ snOnt: e.target.value })}
                placeholder="Scan barcode / ketik manual"
                className="w-full min-h-[44px] pl-3 pr-9 rounded-[10px] border border-border bg-secondary/45 text-[13.5px] font-mono text-ink focus:border-primary disabled:opacity-60"
              />
              {!locked && draft.snOnt && (
                <button
                  type="button"
                  onClick={() => onUpdateDraft({ snOnt: '' })}
                  aria-label="Hapus SN ONT"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[8px] text-ink-secondary hover:bg-selected hover:text-primary flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
            {!locked && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={onOpenScanner}
                leftIcon={<ScanBarcode className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
                className="shrink-0"
              >
                Scan
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 min-w-0">
          <label
            htmlFor="wo-opm-dbm"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink"
          >
            <Activity className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
            <span>Redaman OPM</span>
          </label>
          <div className="relative">
            <input
              id="wo-opm-dbm"
              type="text"
              inputMode="decimal"
              disabled={locked}
              value={draft.opmDbm}
              onChange={(e) => onUpdateDraft({ opmDbm: e.target.value })}
              placeholder="Contoh: -18.5"
              className="w-full min-h-[44px] pl-3 pr-14 rounded-[10px] border border-border bg-secondary/45 text-[13.5px] font-mono tabular-nums text-ink focus:border-primary disabled:opacity-60"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-mono font-semibold text-ink-secondary">
              dBm
            </span>
          </div>
        </div>
      </div>

      {/* Material */}
      <div className="space-y-1.5 pt-1 border-t border-border">
        <label
          htmlFor="wo-materials"
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink pt-2"
        >
          <Package className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
          <span>Material</span>
        </label>
        <textarea
          id="wo-materials"
          rows={3}
          disabled={locked}
          value={draft.materials}
          onChange={(e) => onUpdateDraft({ materials: e.target.value })}
          placeholder="Contoh: Dropcore 100m, 2x fast connector, 1x rosette..."
          className="w-full px-3 py-2.5 rounded-[10px] border border-border bg-secondary/45 text-[13.5px] text-ink focus:border-primary disabled:opacity-60"
        />
        <p className="text-[11px] text-ink-secondary">
          Panjang dropcore dapat dicantumkan langsung pada kolom ini.
        </p>
      </div>
      </div>
    </details>
  );
}
