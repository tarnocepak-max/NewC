import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Network,
  Phone,
  User,
} from 'lucide-react';
import { buildGoogleMapsUrl } from '../../../lib/geo';
import { buildWhatsAppUrl } from '../../../lib/whatsapp';
import type { WorkOrderRow } from '../../../types/app';
import { copyTextSafe } from './woDetailUtils';

interface WoCustomerLocationCardsProps {
  order: WorkOrderRow;
  installerName: string;
  fullAddress: string;
}

export function WoCustomerLocationCards({
  order,
  installerName,
  fullAddress,
}: WoCustomerLocationCardsProps) {
  const [addressCopied, setAddressCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const primaryPhone = order.phone1 || order.phone2 || order.phone3 || '';
  const allPhones = [order.phone1, order.phone2, order.phone3].filter(Boolean);
  const mapsUrl = buildGoogleMapsUrl({
    address: order.address,
    streetAlt: order.streetAlt,
    clusterName: order.clusterName,
    area: order.area,
  });
  const waUrl = buildWhatsAppUrl(
    primaryPhone,
    `Halo ${order.customerName || 'Pelanggan'}, saya ${installerName} dari MoraJaws terkait instalasi WO ${order.ticketCode}.`,
  );

  const hasNetwork = Boolean(order.fdtCode || order.fatCode);
  const networkText = [
    order.fdtCode ? `FDT ${order.fdtCode}` : '',
    order.fatCode ? `FAT ${order.fatCode}` : '',
  ]
    .filter(Boolean)
    .join(' / ');

  const handleCopyAddress = async () => {
    if (!fullAddress) return;
    const ok = await copyTextSafe(fullAddress);
    if (ok) {
      setCopyFailed(false);
      setAddressCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setAddressCopied(false), 1800);
    } else {
      setCopyFailed(true);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
      {/* Kartu Data Pelanggan */}
      <section
        aria-label="Data Pelanggan"
        className="rounded-2xl bg-white border border-[#E8DDFF] p-4 flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E8DDFF]">
            <span className="w-7 h-7 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0">
              <User className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <h2 className="text-[14px] font-bold text-[#1F1638]">Data Pelanggan</h2>
          </div>

          <div className="space-y-1">
            <p className="text-[15px] font-bold text-[#1F1638] break-words">
              {order.customerName || 'Nama pelanggan belum tersedia'}
            </p>
            {order.customerId && (
              <p className="text-[12px] font-mono text-[#655C70] tabular-nums">
                ID: {order.customerId}
              </p>
            )}
          </div>

          {allPhones.length > 0 && (
            <div className="space-y-0.5 pt-1">
              <p className="text-[11px] font-medium text-[#655C70]">Nomor Telepon</p>
              <p className="text-[13px] font-mono font-semibold text-[#1F1638] tabular-nums break-words">
                {allPhones.join(' · ')}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E8DDFF]">
          <a
            href={primaryPhone ? `tel:${primaryPhone}` : undefined}
            aria-disabled={!primaryPhone}
            className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              primaryPhone
                ? 'bg-[#FAF5FF] hover:bg-[#EEDBFF] border-[#E8DDFF] text-[#35105E]'
                : 'bg-[#FAF5FF] border-[#E8DDFF] text-[#655C70] opacity-50 pointer-events-none'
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
            className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              primaryPhone
                ? 'bg-[#EEFBF3] hover:bg-[#DCFCE7] border-[#B8E7C9] text-[#15803D]'
                : 'bg-[#FAF5FF] border-[#E8DDFF] text-[#655C70] opacity-50 pointer-events-none'
            }`}
          >
            <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>WhatsApp</span>
          </a>
        </div>
      </section>

      {/* Kartu Lokasi */}
      <section
        aria-label="Lokasi Pemasangan"
        className="rounded-2xl bg-white border border-[#E8DDFF] p-4 flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E8DDFF]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <h2 className="text-[14px] font-bold text-[#1F1638] truncate">Lokasi</h2>
            </div>

            {fullAddress && (
              <button
                type="button"
                onClick={() => void handleCopyAddress()}
                className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                  addressCopied
                    ? 'bg-[#EEFBF3] border-[#B8E7C9] text-[#15803D]'
                    : 'bg-[#FAF5FF] hover:bg-[#EEDBFF] border-[#E8DDFF] text-[#35105E]'
                }`}
              >
                {addressCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Salin</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-1">
            <p className="text-[13px] font-medium text-[#1F1638] leading-relaxed break-words">
              {fullAddress || 'Alamat belum tersedia'}
            </p>
            {copyFailed && (
              <p className="text-[11px] text-[#BA1A1A]">
                Gagal menyalin otomatis. Silakan salin alamat secara manual.
              </p>
            )}
          </div>

          {hasNetwork && (
            <div className="rounded-xl bg-[#FAF5FF] border border-[#E8DDFF] px-3 py-2 flex items-center gap-2 text-[12px]">
              <Network className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
              <span className="text-[#655C70] shrink-0">Jaringan:</span>
              <span className="font-mono font-bold text-[#35105E] tabular-nums truncate">
                {networkText}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#E8DDFF]">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] w-full px-3 rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] hover:bg-[#EEDBFF] text-[#7135B5] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <MapPin className="w-4 h-4" strokeWidth={1.75} />
            <span>Buka Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
          </a>
        </div>
      </section>
    </div>
  );
}
