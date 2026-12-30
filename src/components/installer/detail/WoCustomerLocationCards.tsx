import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Network,
  Pencil,
  Phone,
  User,
  X,
} from 'lucide-react';
import { buildGoogleMapsUrl } from '../../../lib/geo';
import { buildWhatsAppUrl } from '../../../lib/whatsapp';
import {
  STREET_ALT_LABEL,
  STREET_ALT_MAX_LENGTH,
  STREET_ALT_PLACEHOLDER,
  normalizeStreetAlt,
} from '../../../lib/workOrders';
import type { WorkOrderRow } from '../../../types/app';
import { Card } from '../../ui';
import { copyTextSafe } from './woDetailUtils';

interface WoCustomerLocationCardsProps {
  order: WorkOrderRow;
  installerName: string;
  fullAddress: string;
  /** Callback opsional untuk edit terfokus Alternatif Address / Patokan (khusus non-installer sesuai RLS). */
  onSaveStreetAlt?: (nextValue: string) => Promise<{ ok: boolean; error: string | null }>;
}

export function WoCustomerLocationCards({
  order,
  installerName,
  fullAddress,
  onSaveStreetAlt,
}: WoCustomerLocationCardsProps) {
  const [addressCopied, setAddressCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [editingPatokan, setEditingPatokan] = useState(false);
  const [patokanDraft, setPatokanDraft] = useState('');
  const [savingPatokan, setSavingPatokan] = useState(false);
  const [patokanError, setPatokanError] = useState<string | null>(null);
  const [patokanSaved, setPatokanSaved] = useState(false);
  const timerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  // Reset editor lokal saat berpindah Work Order agar draft tiket lama tidak terbawa.
  useEffect(() => {
    setEditingPatokan(false);
    setPatokanDraft('');
    setPatokanError(null);
    setPatokanSaved(false);
  }, [order.id]);

  const primaryPhone = order.phone1 || order.phone2 || order.phone3 || '';
  const allPhones = [order.phone1, order.phone2, order.phone3].filter(Boolean);
  const mapsUrl = buildGoogleMapsUrl({
    address: order.address,
    clusterName: order.clusterName,
    area: order.area,
  });
  const waUrl = buildWhatsAppUrl(
    primaryPhone,
    `Halo ${order.customerName || 'Pelanggan'}, saya ${installerName} dari MoraJaws terkait instalasi WO ${order.ticketCode}.`,
  );

  const streetAlt = normalizeStreetAlt(order.streetAlt);
  const mainAddress = [order.address, order.clusterName, order.area]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ');
  const displayedAddress = mainAddress;

  const hasNetwork = Boolean(order.fdtCode || order.fatCode);
  const networkText = [
    order.fdtCode ? `FDT ${order.fdtCode}` : '',
    order.fatCode ? `FAT ${order.fatCode}` : '',
  ]
    .filter(Boolean)
    .join(' / ');

  const copyPayload = [
    displayedAddress || fullAddress,
    streetAlt ? `${STREET_ALT_LABEL}: ${streetAlt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopyAddress = async () => {
    if (!copyPayload) return;
    const ok = await copyTextSafe(copyPayload);
    if (ok) {
      setCopyFailed(false);
      setAddressCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setAddressCopied(false), 1800);
    } else {
      setCopyFailed(true);
    }
  };

  const handleStartEditPatokan = () => {
    setPatokanDraft(order.streetAlt ?? '');
    setPatokanError(null);
    setPatokanSaved(false);
    setEditingPatokan(true);
  };

  const handleCancelEditPatokan = () => {
    if (savingPatokan) return;
    setEditingPatokan(false);
    setPatokanDraft('');
    setPatokanError(null);
  };

  const handleSavePatokan = async () => {
    if (!onSaveStreetAlt || savingPatokan) return;
    const trimmed = patokanDraft.trim();
    if (trimmed.length > STREET_ALT_MAX_LENGTH) {
      setPatokanError(`${STREET_ALT_LABEL} maksimal ${STREET_ALT_MAX_LENGTH} karakter.`);
      return;
    }

    setSavingPatokan(true);
    setPatokanError(null);
    const res = await onSaveStreetAlt(patokanDraft);
    setSavingPatokan(false);

    if (!res.ok) {
      setPatokanError(res.error || `Gagal menyimpan ${STREET_ALT_LABEL}.`);
      return;
    }

    setEditingPatokan(false);
    setPatokanSaved(true);
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setPatokanSaved(false), 2200);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
      {/* Kartu Data Pelanggan */}
      <Card
        as="section"
        aria-label="Data Pelanggan"
        padding="md"
        radius="md"
        className="flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-2 border-b border-border">
            <span className="w-8 h-8 rounded-[10px] bg-secondary border border-border text-primary flex items-center justify-center shrink-0">
              <User className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <h2 className="font-display text-[14px] font-semibold text-ink">Data Pelanggan</h2>
          </div>

          <div className="space-y-1">
            <p className="text-[15px] font-bold text-ink break-words">
              {order.customerName || 'Nama pelanggan belum tersedia'}
            </p>
            {order.customerId && (
              <p className="text-[12px] font-code text-ink-secondary tabular-nums">
                ID: {order.customerId}
              </p>
            )}
          </div>

          {allPhones.length > 0 && (
            <div className="space-y-0.5 pt-1">
              <p className="text-[11px] font-medium text-ink-secondary">Nomor Telepon</p>
              <p className="text-[13px] font-code font-semibold text-ink tabular-nums break-words">
                {allPhones.join(' · ')}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
          <a
            href={primaryPhone ? `tel:${primaryPhone}` : undefined}
            aria-disabled={!primaryPhone}
            className={`min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              primaryPhone
                ? 'tactile-control text-ink'
                : 'bg-secondary/50 border-border text-ink-muted opacity-50 pointer-events-none'
            }`}
          >
            <Phone className="w-4 h-4" strokeWidth={1.75} />
            <span>Telepon</span>
          </a>

          <a
            href={primaryPhone ? waUrl : undefined}
            target={primaryPhone ? '_blank' : undefined}
            rel={primaryPhone ? 'noreferrer' : undefined}
            aria-disabled={!primaryPhone}
            className={`min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              primaryPhone
                ? 'bg-status-done-bg hover:opacity-90 border-status-done-border text-status-done'
                : 'bg-secondary/50 border-border text-ink-muted opacity-50 pointer-events-none'
            }`}
          >
            <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>WhatsApp</span>
          </a>
        </div>
      </Card>

      {/* Kartu Lokasi */}
      <Card
        as="section"
        aria-label="Lokasi Pemasangan"
        padding="md"
        radius="md"
        className="flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-secondary border border-border text-primary flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <h2 className="font-display text-[14px] font-semibold text-ink truncate">Lokasi</h2>
            </div>

            {copyPayload && (
              <button
                type="button"
                onClick={() => void handleCopyAddress()}
                className={`min-h-[44px] sm:min-h-[34px] px-2.5 rounded-[10px] border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                  addressCopied
                    ? 'bg-status-done-bg border-status-done-border text-status-done'
                    : 'tactile-control text-ink'
                }`}
              >
                {addressCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                    <span>Salin</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold text-ink-secondary">Alamat Utama</p>
              <p className="text-[13px] font-medium text-ink leading-relaxed break-words">
                {displayedAddress || 'Alamat belum tersedia'}
              </p>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-ink-secondary">
                  {STREET_ALT_LABEL}
                </p>
                {onSaveStreetAlt && !editingPatokan && (
                  <button
                    type="button"
                    onClick={handleStartEditPatokan}
                    className="tactile-control min-h-[44px] sm:min-h-[28px] px-2.5 rounded-[8px] text-[11px] font-semibold text-primary inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" strokeWidth={2} />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {editingPatokan ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    maxLength={STREET_ALT_MAX_LENGTH}
                    value={patokanDraft}
                    onChange={(e) => setPatokanDraft(e.target.value)}
                    disabled={savingPatokan}
                    aria-label={STREET_ALT_LABEL}
                    placeholder="Contoh: Gedung, nama jalan tambahan, nomor rumah, patokan lokasi, titik masuk"
                    className="neu-input w-full min-h-[80px] py-2 px-2.5 text-[13px] leading-relaxed resize-y"
                  />
                  {patokanError && (
                    <p role="alert" className="text-[11px] font-medium text-status-cancel break-words">
                      {patokanError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-muted tabular-nums">
                      {patokanDraft.length}/{STREET_ALT_MAX_LENGTH}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCancelEditPatokan}
                        disabled={savingPatokan}
                        className="tactile-control min-h-[44px] sm:min-h-[32px] px-3 rounded-[8px] text-[12px] font-semibold text-ink-secondary inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>Batal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSavePatokan()}
                        disabled={savingPatokan}
                        className="min-h-[44px] sm:min-h-[32px] px-3 rounded-[8px] bg-primary hover:bg-primary-hover text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        {savingPatokan ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                        ) : (
                          <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        )}
                        <span>{savingPatokan ? 'Menyimpan...' : 'Simpan'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <p
                    className={`text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                      streetAlt ? 'font-medium text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {streetAlt ?? STREET_ALT_PLACEHOLDER}
                  </p>
                  {patokanSaved && (
                    <p role="status" className="text-[11px] font-semibold text-status-done">
                      {STREET_ALT_LABEL} tersimpan.
                    </p>
                  )}
                </div>
              )}
            </div>

            {copyFailed && (
              <p className="text-[11px] text-status-cancel">
                Gagal menyalin otomatis. Silakan salin alamat secara manual.
              </p>
            )}
          </div>

          {hasNetwork && (
            <div className="rounded-[10px] bg-secondary border border-border px-3 py-2 flex items-center gap-2 text-[12px]">
              <Network className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
              <span className="text-ink-secondary shrink-0">Jaringan:</span>
              <span className="font-code font-bold text-primary tabular-nums truncate">
                {networkText}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-border">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="tactile-control min-h-[44px] w-full px-3 rounded-[10px] text-primary text-[13px] font-semibold flex items-center justify-center gap-1.5"
          >
            <MapPin className="w-4 h-4" strokeWidth={1.75} />
            <span>Buka Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
          </a>
        </div>
      </Card>
    </div>
  );
}
