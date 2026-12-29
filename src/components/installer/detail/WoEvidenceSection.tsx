import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  Camera,
  CheckCircle2,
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
import { Button, CollapsibleCard } from '../../ui';
import { EvidenceLightboxModal } from './EvidenceLightboxModal';
import { PhotoUploadStatus, resolvePhotoUploadStatus } from './PhotoUploadStatus';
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
  isOnline?: boolean;
  syncing?: boolean;
  onRetrySync?: () => void;
  onUpdateDraft: (patch: Partial<InstallerWoDraft>) => void;
  onOpenCamera: (slot: EvidenceSlot, title: string) => void;
  onScrollToCheckin?: () => void;
  open?: boolean;
  onToggleOpen?: (nextOpen: boolean) => void;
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
  isOnline = true,
  syncing = false,
  onRetrySync,
  onUpdateDraft,
  onOpenCamera,
  onScrollToCheckin,
  open: controlledOpen,
  onToggleOpen,
}: WoEvidenceSectionProps) {
  const [internalOpen, setInternalOpen] = useState(true);
  const isOpen = controlledOpen ?? internalOpen;
  const handleToggle = (nextOpen: boolean) => {
    if (onToggleOpen) onToggleOpen(nextOpen);
    else setInternalOpen(nextOpen);
  };
  const [lightbox, setLightbox] = useState<{
    slot: EvidenceSlot;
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
        ? 'border-status-pending-border bg-status-pending-bg/70'
        : 'border-border bg-secondary/45'
      : def.requiredForDone
        ? filled
          ? 'border-status-done-border bg-status-done-bg/60'
          : 'border-status-cancel-border bg-status-cancel-bg/60'
        : filled
          ? 'border-status-done-border bg-status-done-bg/45'
          : 'border-border bg-secondary/45';

    const iconTone = def.isKendala
      ? 'bg-status-pending-bg border-status-pending-border text-status-pending'
      : def.requiredForDone
        ? filled
          ? 'bg-status-done-bg border-status-done-border text-status-done'
          : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
        : filled
          ? 'bg-status-done-bg border-status-done-border text-status-done'
          : 'bg-selected border-lilac-soft text-primary';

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
        ? 'text-status-done'
        : 'text-status-cancel'
      : def.isKendala
        ? 'text-status-pending'
        : filled
          ? 'text-status-done'
          : 'text-ink-secondary';

    return (
      <article
        key={def.slot}
        className={`rounded-[14px] border p-3 flex flex-col justify-between gap-2.5 transition-colors min-w-0 ${cardTone} ${
          spanFull ? 'sm:col-span-2' : ''
        }`}
      >
        <div className="space-y-2.5">
          {/* Card Header */}
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 mt-0.5 ${iconTone}`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} />
            </span>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <h3 className="text-[13px] font-bold text-ink leading-snug truncate">
                  {def.label}
                </h3>
                {filled ? (
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${def.isKendala ? 'text-status-pending' : 'text-status-done'}`}
                    strokeWidth={2}
                  />
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold tabular-nums">
                <span className={statusColor}>{statusText}</span>
                {queuedCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-lilac-soft">
                      ·
                    </span>
                    <span className="text-status-pending inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3" strokeWidth={2} />
                      <span>{queuedCount} antrean</span>
                    </span>
                  </>
                )}
              </div>

              <p className="text-[11.5px] text-ink-secondary leading-snug">{def.description}</p>
            </div>
          </div>

          {/* Speedtest Numeric Inputs */}
          {def.isSpeedtest && (
            <div className="pt-2.5 border-t border-border space-y-1.5">
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-ink-secondary">Download</span>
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
                      className="neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-11 text-[13px] font-mono tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted">
                      Mbps
                    </span>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-ink-secondary">Upload</span>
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
                      className="neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-11 text-[13px] font-mono tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted">
                      Mbps
                    </span>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-ink-secondary">Ping</span>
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
                      className="neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-7 text-[13px] font-mono tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted">
                      ms
                    </span>
                  </div>
                </label>
              </div>
              <p className="text-[11px] text-ink-secondary">
                Isi angka speedtest sebelum menekan tombol Foto agar ikut tersimpan di metadata bukti.
              </p>
            </div>
          )}

          {/* Matrix Preview Area */}
          {primaryEntry ? (
            <div className="space-y-2.5">
              {(() => {
                const isPrimaryQueue = primaryEntry.source === 'queue';
                const primaryStatus = resolvePhotoUploadStatus(primaryEntry);
                const isPrimaryActive = lightbox?.slot === def.slot && lightbox?.index === 0;
                const primaryStateClass =
                  primaryStatus === 'error'
                    ? 'mj-ev-frame-error'
                    : isPrimaryQueue
                      ? 'mj-ev-frame-queue'
                      : '';
                return (
                  <div
                    data-active={isPrimaryActive ? 'true' : undefined}
                    className={`mj-ev-frame mj-ev-frame-primary ${primaryStateClass}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({ slot: def.slot, label: def.label, entries, index: 0 })
                      }
                      aria-label={`Lihat foto utama ${def.label}`}
                      aria-current={isPrimaryActive ? 'true' : undefined}
                      className="mj-ev-frame-btn text-left"
                    >
                      <span className="mj-ev-frame-media">
                        {isPrimaryQueue ? (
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
                      </span>
                    </button>
                    <div className="mj-ev-frame-status flex items-center justify-between gap-1 min-w-0">
                      <PhotoUploadStatus
                        entry={primaryEntry}
                        caption={
                          primaryEntry.source === 'remote' ? getEntryCaption(primaryEntry) : undefined
                        }
                        isOnline={isOnline}
                        syncing={syncing}
                        onRetry={onRetrySync}
                        className="flex-1 min-w-0"
                      />
                      {primaryStatus !== 'error' && (
                        <span aria-hidden="true" className="mj-ev-zoom-cue mr-1">
                          <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.9} />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {extraEntries.length > 0 && (
                <div className={`grid gap-2 ${spanFull ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3'}`}>
                  {extraEntries.map((entry, idx) => {
                    const realIndex = idx + 1;
                    const isQueue = entry.source === 'queue';
                    const visualStatus = resolvePhotoUploadStatus(entry);
                    const isExtraActive =
                      lightbox?.slot === def.slot && lightbox?.index === realIndex;
                    const extraStateClass =
                      visualStatus === 'error'
                        ? 'mj-ev-frame-error'
                        : isQueue
                          ? 'mj-ev-frame-queue'
                          : '';
                    return (
                      <div
                        key={isQueue ? entry.item.id : entry.record.id}
                        data-active={isExtraActive ? 'true' : undefined}
                        className={`mj-ev-frame mj-ev-frame-thumb ${extraStateClass}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              slot: def.slot,
                              label: def.label,
                              entries,
                              index: realIndex,
                            })
                          }
                          aria-label={`Lihat foto ${def.label} ke-${realIndex + 1}`}
                          aria-current={isExtraActive ? 'true' : undefined}
                          className="mj-ev-frame-btn"
                        >
                          <span className="mj-ev-frame-media">
                            {isQueue ? (
                              <SignedEvidenceImage
                                blob={entry.item.blob}
                                alt={`Foto ${def.label} ${realIndex + 1} antrean`}
                                className="w-full h-14 min-h-[44px] object-cover"
                              />
                            ) : (
                              <SignedEvidenceImage
                                storagePath={entry.record.storagePath}
                                alt={`Foto ${def.label} ${realIndex + 1}`}
                                className="w-full h-14 min-h-[44px] object-cover"
                              />
                            )}
                          </span>
                        </button>
                        <PhotoUploadStatus
                          entry={entry}
                          compact
                          isOnline={isOnline}
                          syncing={syncing}
                          onRetry={onRetrySync}
                          className="mj-ev-frame-status"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : locked ? (
            <div className="h-24 rounded-[10px] border border-dashed border-border bg-surface/65 flex items-center justify-center text-[11.5px] text-ink-secondary">
              Belum ada foto
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenCamera(def.slot, def.label)}
              className={`w-full h-24 rounded-[10px] border border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                def.requiredForDone
                  ? 'border-status-cancel-border bg-surface/85 hover:bg-status-cancel-bg text-status-cancel'
                  : def.isKendala
                    ? 'border-status-pending-border bg-surface/85 hover:bg-status-pending-bg text-status-pending'
                    : 'border-lilac-soft bg-surface/85 hover:bg-selected/60 text-primary'
              }`}
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span className="text-[12px] font-semibold">Ambil Foto {def.label}</span>
            </button>
          )}
        </div>

        {/* Action Button */}
        {!locked && (
          <Button
            type="button"
            variant={def.requiredForDone && !filled ? 'primary' : 'secondary'}
            size="sm"
            fullWidth
            leftIcon={<Camera className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />}
            onClick={() => onOpenCamera(def.slot, def.label)}
          >
            {filled ? 'Tambah Foto' : 'Buka Kamera'}
          </Button>
        )}
      </article>
    );
  };

  return (
    <>
      <CollapsibleCard
        id="section-evidence"
        ariaLabel="Bukti Foto Fisik"
        title="Bukti Foto Fisik"
        subtitle="Ambil foto langsung dari kamera aplikasi (watermark & GPS otomatis, tanpa galeri). Ketuk foto untuk pratinjau lightbox."
        icon={<Camera className="w-4 h-4" strokeWidth={1.75} />}
        metaRight={
          <span
            className={`font-mono text-[12px] font-bold tabular-nums shrink-0 whitespace-nowrap ${
              mandatoryReady ? 'text-status-done' : 'text-status-pending'
            }`}
          >
            {mandatoryFilled}/{mandatoryTotal} Wajib
          </span>
        }
        open={isOpen}
        onToggle={handleToggle}
        lazyMount
        bodyClassName="border-t border-border p-4 space-y-4"
      >
          {/* Progress Bar & Quick Strip */}
          <div className="space-y-3 pb-3 border-b border-border">
            {/* Progress Bar */}
            <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px] tabular-nums">
              <span className="font-medium text-ink-secondary">Kelengkapan seluruh slot foto</span>
              <span className="font-mono font-bold text-primary">
                {totalFilled}/{totalSlots} ({totalPct}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={totalPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Kelengkapan foto bukti"
              className="h-2 rounded-full bg-secondary border border-border overflow-hidden"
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
                  className={mandatoryReady ? 'fill-status-done' : 'fill-primary'}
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
                    <CheckCircle2 className="w-3.5 h-3.5 text-status-done shrink-0" strokeWidth={2} />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-status-pending shrink-0" strokeWidth={2} />
                  )}
                  <span className="truncate">{item.label}</span>
                </>
              );
              const cls = `min-h-[44px] sm:min-h-[38px] px-2 rounded-[10px] border text-[11px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors ${
                item.done
                  ? 'bg-status-done-bg border-status-done-border text-status-done'
                  : 'bg-status-pending-bg border-status-pending-border text-status-pending'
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
            <h3 className="text-[12px] font-bold text-primary">Wajib untuk Completed</h3>
            <span className="text-[11px] font-mono tabular-nums text-ink-secondary">
              {requiredSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length}/
              {requiredSlots.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
            {requiredSlots.map((def) => renderSlotCard(def))}
          </div>
        </div>

        {/* Group 2: Dokumentasi Instalasi Opsional (2-col matrix, speedtest spans 2) */}
        <div className="space-y-2.5 pt-3 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-bold text-primary">
              Dokumentasi Instalasi (Opsional)
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-ink-secondary">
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
          <div className="space-y-2.5 pt-3 border-t border-border">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-bold text-status-pending">Dokumentasi Kendala</h3>
              <span className="text-[11px] font-mono tabular-nums text-ink-secondary">
                {kendalaSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length}/
                {kendalaSlots.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {kendalaSlots.map((def) => renderSlotCard(def, true))}
            </div>
          </div>
        )}
      </CollapsibleCard>

      <EvidenceLightboxModal
        open={Boolean(lightbox)}
        label={lightbox?.label ?? ''}
        entries={lightbox?.entries ?? []}
        initialIndex={lightbox?.index ?? 0}
        onIndexChange={(nextIndex) =>
          setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : prev))
        }
        onClose={() => setLightbox(null)}
      />
    </>
  );
}
