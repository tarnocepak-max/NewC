import {
  Activity,
  ChevronDown,
  Package,
  ScanBarcode,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import type { InstallerWoDraft } from '../../../types/app';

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
    draft.actionTaken.trim(),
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
      className="group rounded-2xl bg-white border border-[#E8DDFF]"
    >
      {/* Header */}
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-2xl group-open:rounded-b-none hover:bg-[#FAF5FF] transition-colors focus-visible:outline-2 focus-visible:outline-[#7135B5] focus-visible:outline-offset-[-2px]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-[15px] font-bold text-[#1F1638] leading-snug">
              Technical Information
            </h2>
            <p className="text-[12px] text-[#655C70] leading-snug">
              Data perangkat ONT, redaman, tindakan, dan material.
            </p>
            <p
              className={`text-[11px] tabular-nums leading-snug ${
                draftError ? 'text-[#BA1A1A] font-medium' : 'text-[#82778E]'
              }`}
            >
              {draftLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          <span className="font-mono text-[12px] font-bold text-[#35105E] tabular-nums shrink-0 whitespace-nowrap">
            {filledCount}/4 terisi
          </span>
          <span className="w-7 h-7 rounded-lg flex items-center justify-center text-[#7135B5] shrink-0">
            <ChevronDown
              className="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
              strokeWidth={2}
              aria-hidden="true"
            />
          </span>
        </div>
      </summary>

      <div className="border-t border-[#E8DDFF] p-4 space-y-4">

      {/* SN / MAC ONT + Redaman OPM */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.45fr_1fr] gap-3.5 items-start">
        <div className="space-y-1.5 min-w-0">
          <label
            htmlFor="wo-sn-ont"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F1638]"
          >
            <ScanBarcode className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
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
                className="w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] font-mono text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
              />
              {!locked && draft.snOnt && (
                <button
                  type="button"
                  onClick={() => onUpdateDraft({ snOnt: '' })}
                  aria-label="Hapus SN ONT"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-[#655C70] hover:bg-[#EEDBFF] hover:text-[#35105E] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
            {!locked && (
              <button
                type="button"
                onClick={onOpenScanner}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#7135B5] hover:bg-[#5E2A99] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
              >
                <ScanBarcode className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Scan</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 min-w-0">
          <label
            htmlFor="wo-opm-dbm"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F1638]"
          >
            <Activity className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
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
              className="w-full min-h-[44px] pl-3 pr-14 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-mono font-semibold text-[#655C70]">
              dBm
            </span>
          </div>
        </div>
      </div>

      {/* Tindakan */}
      <div className="space-y-1.5 pt-1 border-t border-[#E8DDFF]">
        <label
          htmlFor="wo-action-taken"
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F1638] pt-2"
        >
          <Wrench className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
          <span>Tindakan</span>
        </label>
        <textarea
          id="wo-action-taken"
          rows={3}
          disabled={locked}
          value={draft.actionTaken}
          onChange={(e) => onUpdateDraft({ actionTaken: e.target.value })}
          placeholder="Jelaskan tindakan instalasi / perbaikan..."
          className="w-full px-3 py-2.5 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
        />
      </div>

      {/* Material */}
      <div className="space-y-1.5 pt-1 border-t border-[#E8DDFF]">
        <label
          htmlFor="wo-materials"
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F1638] pt-2"
        >
          <Package className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
          <span>Material</span>
        </label>
        <textarea
          id="wo-materials"
          rows={3}
          disabled={locked}
          value={draft.materials}
          onChange={(e) => onUpdateDraft({ materials: e.target.value })}
          placeholder="Contoh: Dropcore 100m, 2x fast connector, 1x rosette..."
          className="w-full px-3 py-2.5 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] text-[13.5px] text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
        />
        <p className="text-[11px] text-[#655C70]">
          Panjang dropcore dapat dicantumkan langsung pada kolom ini.
        </p>
      </div>
      </div>
    </details>
  );
}
