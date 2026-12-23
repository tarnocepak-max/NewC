import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Gauge,
  Home,
  Radio,
  ScanBarcode,
  Wifi,
  ZoomIn,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/date';
import { EVIDENCE_SLOTS, type EvidenceSlotDefinition } from '../../../lib/installerOps';
import type { EvidenceSlot, InstallerWoDraft, SpeedtestMeta } from '../../../types/app';
import { SignedEvidenceImage } from '../SignedEvidenceImage';
import { EvidenceLightboxModal } from './EvidenceLightboxModal';
import type { CheckinEntry } from './WoCheckinCard';

interface WoEvidenceSectionProps {
  slotItemsMap: Map<string, CheckinEntry[]>;
  hasCheckin: boolean;
  mandatoryFilled: number;
  mandatoryTotal: number;
  totalFilled: number;
  totalSlots: number;
  draft: InstallerWoDraft;
  locked: boolean;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onOpenCamera: (slot: EvidenceSlot, title: string) => void;
  onScrollToCheckin?: () => void;
}

function getSlotIcon(slot: EvidenceSlot) {
  switch (slot) {
    case 'fat_pole':
      return Radio;
    case 'fat_attenuation':
      return Gauge;
    case 'fat_port':
      return Cable;
    case 'customer_install':
      return Home;
    case 'barcode_sn':
      return ScanBarcode;
    case 'opm':
      return Activity;
    case 'speedtest':
      return Wifi;
    case 'kendala':
      return AlertTriangle;
    default:
      return Camera;
  }
}

function getEntryCaption(entry: CheckinEntry): string {
  if (entry.source === 'queue') return 'Antrean offline';
  const sp =
    entry.record.meta?.speedtest && typeof entry.record.meta.speedtest === 'object'
      ? (entry.record.meta.speedtest as SpeedtestMeta)
      : null;
  if (sp) {
    return `DL ${sp.download_mbps ?? '—'} · UL ${sp.upload_mbps ?? '—'} · ${sp.ping_ms ?? '—'}ms`;
  }
  return entry.record.createdAt ? formatDateTimeWIB(entry.record.createdAt) : 'Tersimpan';
}

export function WoEvidenceSection({
  slotItemsMap,
  hasCheckin,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
  draft,
  locked,
  onUpdateDraft,
  onOpenCamera,
  onScrollToCheckin,
}: WoEvidenceSectionProps) {
  const [lightbox, setLightbox] = useState<{
    label: string;
    entries: CheckinEntry[];
    index: number;
  } | null>(null);

  const requiredSlots = EVIDENCE_SLOTS.filter((d) => d.requiredForDone);
  const optionalSlots = EVIDENCE_SLOTS.filter((d) => !d.requiredForDone && !d.isKendala);
  const kendalaSlots = EVIDENCE_SLOTS.filter((d) => d.isKendala);

  const mandatoryReady = mandatoryFilled >= mandatoryTotal;
  const totalPct = totalSlots > 0 ? Math.min(100, Math.round((totalFilled / totalSlots) * 100)) : 0;

  const mandatoryChecklist: Array<{
    key: string;
    label: string;
    done: boolean;
    onClick?: () => void;
  }> = [
    {
      key: 'checkin',
      label: 'Check-In Rumah',
      done: hasCheckin,
      onClick: onScrollToCheckin,
    },
    ...requiredSlots.map((def) => ({
      key: def.slot,
      label: def.label,
      done: (slotItemsMap.get(def.slot)?.length ?? 0) > 0,
      onClick: locked ? undefined : () => onOpenCamera(def.slot, def.label),
    })),
  ];

  const renderSlotCard = (def: EvidenceSlotDefinition, spanFull = false) => {
    const entries = slotItemsMap.get(def.slot) ?? [];
    const filled = entries.length > 0;
    const primaryEntry = entries[0] ?? null;
    const extraEntries = entries.slice(1);
    const queuedCount = entries.filter((e) => e.source === 'queue').length;
    const Icon = getSlotIcon(def.slot);

    const cardTone = def.isKendala
      ? filled
        ? 'border-[#F5D8A8] bg-[#FFF8EB]/70'
        : 'border-[#E8DDFF] bg-[#FAF5FF]'
      : def.requiredForDone
        ? filled
          ? 'border-[#B8E7C9] bg-[#EEFBF3]/60'
          : 'border-[#F5C2C2] bg-[#FEF2F2]/60'
        : filled
          ? 'border-[#B8E7C9] bg-[#EEFBF3]/40'
          : 'border-[#E8DDFF] bg-[#FAF5FF]';

    const iconTone = def.isKendala
      ? 'bg-[#FFF8EB] border-[#F5D8A8] text-[#B45309]'
      : def.requiredForDone
        ? filled
          ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
          : 'bg-[#FEF2F2] border-[#F5C2C2] text-[#BA1A1A]'
        : filled
          ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
          : 'bg-[#EEDBFF] border-[#D4C2F8] text-[#35105E]';

    const statusText = def.requiredForDone
      ? filled
        ? `Wajib · ${entries.length} foto`
        : 'Wajib · Belum'
      : def.isKendala
        ? filled
          ? `Kendala · ${entries.length} foto`
          : 'Kendala · Opsional'
        : filled
          ? `Terisi · ${entries.length} foto`
          : 'Opsional';

    const statusColor = def.requiredForDone
      ? filled
        ? 'text-[#15803D]'
        : 'text-[#BA1A1A]'
      : def.isKendala
        ? 'text-[#B45309]'
        : filled
          ? 'text-[#15803D]'
          : 'text-[#655C70]';

    return (
      <article
        key={def.slot}
        className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors min-w-0 ${cardTone} ${
          spanFull ? 'sm:col-span-2' : ''
        }`}
      >
        <div className="space-y-2.5">
          {/* Card Header */}
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconTone}`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} />
            </span>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <h3 className="text-[13px] font-bold text-[#1F1638] leading-snug truncate">
                  {def.label}
                </h3>
                {filled ? (
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${def.isKendala ? 'text-[#B45309]' : 'text-[#15803D]'}`}
                    strokeWidth={2}
                  />
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold tabular-nums">
                <span className={statusColor}>{statusText}</span>
                {queuedCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[#D4C2F8]">
                      ·
                    </span>
                    <span className="text-[#B45309] inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3" strokeWidth={2} />
                      <span>{queuedCount} antrean</span>
                    </span>
                  </>
                )}
              </div>

              <p className="text-[11.5px] text-[#655C70] leading-snug">{def.description}</p>
            </div>
          </div>

          {/* Speedtest Numeric Inputs */}
          {def.isSpeedtest && (
            <div className="pt-2.5 border-t border-[#E8DDFF] space-y-1.5">
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#655C70]">Download</span>
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      disabled={locked}
                      value={draft.speedtestDownload}
                      onChange={(e) => onUpdateDraft({ speedtestDownload: e.target.value })}
                      placeholder="0"
                      className="w-full min-h-[40px] pl-2.5 pr-11 rounded-xl border border-[#E8DDFF] bg-white text-[13px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#82778E]">
                      Mbps
                    </span>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#655C70]">Upload</span>
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      disabled={locked}
                      value={draft.speedtestUpload}
                      onChange={(e) => onUpdateDraft({ speedtestUpload: e.target.value })}
                      placeholder="0"
                      className="w-full min-h-[40px] pl-2.5 pr-11 rounded-xl border border-[#E8DDFF] bg-white text-[13px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#82778E]">
                      Mbps
                    </span>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#655C70]">Ping</span>
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="numeric"
                      step="1"
                      min="0"
                      disabled={locked}
                      value={draft.speedtestPing}
                      onChange={(e) => onUpdateDraft({ speedtestPing: e.target.value })}
                      placeholder="0"
                      className="w-full min-h-[40px] pl-2.5 pr-7 rounded-xl border border-[#E8DDFF] bg-white text-[13px] font-mono tabular-nums text-[#1F1638] focus:border-[#7135B5] disabled:opacity-60"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#82778E]">
                      ms
                    </span>
                  </div>
                </label>
              </div>
              <p className="text-[11px] text-[#655C70]">
                Isi angka speedtest sebelum menekan tombol Foto agar ikut tersimpan di metadata bukti.
              </p>
            </div>
          )}

          {/* Matrix Preview Area */}
          {primaryEntry ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setLightbox({ label: def.label, entries, index: 0 })}
                className={`group block w-full text-left rounded-xl border overflow-hidden cursor-pointer transition-colors ${
                  primaryEntry.source === 'queue'
                    ? 'border-[#F5D8A8] bg-[#FFF8EB] hover:border-[#B45309]'
                    : 'border-[#E8DDFF] bg-white hover:border-[#7135B5]'
                }`}
              >
                <div className="relative">
                  {primaryEntry.source === 'queue' ? (
                    <SignedEvidenceImage
                      blob={primaryEntry.item.blob}
                      alt={`Foto ${def.label} menunggu sinkron`}
                      className={`w-full object-cover ${spanFull ? 'h-40 sm:h-44' : 'h-32 sm:h-36'}`}
                    />
                  ) : (
                    <SignedEvidenceImage
                      storagePath={primaryEntry.record.storagePath}
                      alt={`Foto ${def.label}`}
                      className={`w-full object-cover ${spanFull ? 'h-40 sm:h-44' : 'h-32 sm:h-36'}`}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-[#160D29]/75 text-white flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity"
                  >
                    <ZoomIn className="w-3.5 h-3.5" strokeWidth={2} />
                  </span>
                </div>
                <p
                  className={`px-2.5 py-1.5 text-[11px] font-medium truncate tabular-nums ${
                    primaryEntry.source === 'queue' ? 'text-[#B45309]' : 'text-[#655C70]'
                  }`}
                >
                  {getEntryCaption(primaryEntry)}
                </p>
              </button>

              {extraEntries.length > 0 && (
                <div className={`grid gap-1.5 ${spanFull ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3'}`}>
                  {extraEntries.map((entry, idx) => {
                    const realIndex = idx + 1;
                    const isQueue = entry.source === 'queue';
                    return (
                      <button
                        key={isQueue ? entry.item.id : entry.record.id}
                        type="button"
                        onClick={() => setLightbox({ label: def.label, entries, index: realIndex })}
                        aria-label={`Lihat foto ${def.label} ke-${realIndex + 1}`}
                        className={`relative rounded-lg border overflow-hidden cursor-pointer transition-colors ${
                          isQueue
                            ? 'border-[#F5D8A8] hover:border-[#B45309]'
                            : 'border-[#E8DDFF] hover:border-[#7135B5]'
                        }`}
                      >
                        {isQueue ? (
                          <SignedEvidenceImage
                            blob={entry.item.blob}
                            alt={`Foto ${def.label} ${realIndex + 1} antrean`}
                            className="w-full h-14 object-cover"
                          />
                        ) : (
                          <SignedEvidenceImage
                            storagePath={entry.record.storagePath}
                            alt={`Foto ${def.label} ${realIndex + 1}`}
                            className="w-full h-14 object-cover"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : locked ? (
            <div className="h-24 rounded-xl border border-dashed border-[#E8DDFF] bg-white/60 flex items-center justify-center text-[11.5px] text-[#655C70]">
              Belum ada foto
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenCamera(def.slot, def.label)}
              className={`w-full h-24 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                def.requiredForDone
                  ? 'border-[#F5C2C2] bg-white/80 hover:bg-[#FEF2F2] text-[#BA1A1A]'
                  : def.isKendala
                    ? 'border-[#F5D8A8] bg-white/80 hover:bg-[#FFF8EB] text-[#B45309]'
                    : 'border-[#D4C2F8] bg-white/80 hover:bg-[#EEDBFF]/50 text-[#35105E]'
              }`}
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span className="text-[12px] font-semibold">Ambil Foto {def.label}</span>
            </button>
          )}
        </div>

        {/* Action Button */}
        {!locked && (
          <button
            type="button"
            onClick={() => onOpenCamera(def.slot, def.label)}
            className={`w-full min-h-[40px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              def.requiredForDone && !filled
                ? 'bg-[#7135B5] hover:bg-[#5E2A99] text-white'
                : 'border border-[#E8DDFF] bg-white hover:bg-[#EEDBFF] text-[#35105E]'
            }`}
          >
            <Camera className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>{filled ? 'Tambah Foto' : 'Buka Kamera'}</span>
          </button>
        )}
      </article>
    );
  };

  return (
    <>
      <details
        id="section-evidence"
        aria-label="Bukti Foto Fisik"
        open
        className="group rounded-2xl bg-white border border-[#E8DDFF]"
      >
        {/* Header */}
        <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-2xl group-open:rounded-b-none hover:bg-[#FAF5FF] transition-colors focus-visible:outline-2 focus-visible:outline-[#7135B5] focus-visible:outline-offset-[-2px]">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0 mt-0.5">
              <Camera className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-[15px] font-bold text-[#1F1638] leading-snug">
                Bukti Foto Fisik
              </h2>
              <p className="text-[12px] text-[#655C70] leading-snug">
                Ambil foto langsung dari kamera aplikasi (watermark &amp; GPS otomatis, tanpa galeri). Ketuk foto untuk pratinjau lightbox.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <span
              className={`font-mono text-[12px] font-bold tabular-nums shrink-0 whitespace-nowrap ${
                mandatoryReady ? 'text-[#15803D]' : 'text-[#B45309]'
              }`}
            >
              {mandatoryFilled}/{mandatoryTotal} Wajib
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
          {/* Progress Bar & Quick Strip */}
          <div className="space-y-3 pb-3 border-b border-[#E8DDFF]">
            {/* Progress Bar */}
            <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px] tabular-nums">
              <span className="font-medium text-[#655C70]">Kelengkapan seluruh slot foto</span>
              <span className="font-mono font-bold text-[#35105E]">
                {totalFilled}/{totalSlots} ({totalPct}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={totalPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Kelengkapan foto bukti"
              className="h-2 rounded-full bg-[#FAF5FF] border border-[#E8DDFF] overflow-hidden"
            >
              <svg
                className="w-full h-full block"
                viewBox="0 0 100 8"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect
                  x="0"
                  y="0"
                  width={totalPct}
                  height="8"
                  rx="4"
                  className={mandatoryReady ? 'fill-[#15803D]' : 'fill-[#7135B5]'}
                />
              </svg>
            </div>
          </div>

          {/* 3-Slot Mandatory Quick Strip */}
          <div className="grid grid-cols-3 gap-2">
            {mandatoryChecklist.map((item) => {
              const content = (
                <>
                  {item.done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" strokeWidth={2} />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-[#B45309] shrink-0" strokeWidth={2} />
                  )}
                  <span className="truncate">{item.label}</span>
                </>
              );
              const cls = `min-h-[38px] px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors ${
                item.done
                  ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
                  : 'bg-[#FFF8EB] border-[#F5D8A8] text-[#B45309]'
              }`;
              return item.onClick ? (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className={`${cls} cursor-pointer hover:opacity-90`}
                >
                  {content}
                </button>
              ) : (
                <div key={item.key} className={cls}>
                  {content}
                </div>
              );
            })}
          </div>
        </div>

        {/* Group 1: Wajib Completed (2-col matrix) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-bold text-[#35105E]">Wajib untuk Completed</h3>
            <span className="text-[11px] font-mono tabular-nums text-[#655C70]">
              {requiredSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length}/
              {requiredSlots.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
            {requiredSlots.map((def) => renderSlotCard(def))}
          </div>
        </div>

        {/* Group 2: Dokumentasi Instalasi Opsional (2-col matrix, speedtest spans 2) */}
        <div className="space-y-2.5 pt-3 border-t border-[#E8DDFF]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-bold text-[#35105E]">
              Dokumentasi Instalasi (Opsional)
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-[#655C70]">
              {optionalSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length}/
              {optionalSlots.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
            {optionalSlots.map((def) => renderSlotCard(def, Boolean(def.isSpeedtest)))}
          </div>
        </div>

        {/* Group 3: Dokumentasi Kendala */}
        {kendalaSlots.length > 0 && (
          <div className="space-y-2.5 pt-3 border-t border-[#E8DDFF]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-bold text-[#B45309]">Dokumentasi Kendala</h3>
              <span className="text-[11px] font-mono tabular-nums text-[#655C70]">
                {kendalaSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length}/
                {kendalaSlots.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {kendalaSlots.map((def) => renderSlotCard(def, true))}
            </div>
          </div>
        )}
        </div>
      </details>

      <EvidenceLightboxModal
        open={Boolean(lightbox)}
        label={lightbox?.label ?? ''}
        entries={lightbox?.entries ?? []}
        initialIndex={lightbox?.index ?? 0}
        onClose={() => setLightbox(null)}
      />
    </>
  );
}
