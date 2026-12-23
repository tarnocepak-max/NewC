import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Building2, MapPin, User } from 'lucide-react';
import { formatWorkDuration } from '../../../lib/geo';
import { getInitials } from './woDetailUtils';

interface WoDetailHeaderProps {
  woNumber: string;
  checkinStartIso: string | null;
  nowMs: number;
  installerName: string;
  installerEmail: string;
  contractor: string;
  area: string;
  isOnline: boolean;
  onBack: () => void;
}

export function WoDetailHeader({
  woNumber,
  checkinStartIso,
  nowMs,
  installerName,
  installerEmail,
  contractor,
  area,
  isOnline,
  onBack,
}: WoDetailHeaderProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileOpen]);

  const initials = getInitials(installerName);
  const durationLabel = checkinStartIso ? formatWorkDuration(checkinStartIso, nowMs) : 'Belum check-in';

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-white border-b border-[#E8DDFF] pt-[env(safe-area-inset-top)]">
      <div className="max-w-2xl mx-auto h-14 px-3 sm:px-4 flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali ke Tugas Saya"
          className="min-w-[44px] min-h-[44px] rounded-xl border border-[#E8DDFF] bg-[#FAF5FF] hover:bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={1.75} />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="text-[14px] sm:text-[15px] font-bold text-[#1F1638] leading-tight truncate">
            Detail Work Order
          </h1>
          <p className="text-[11.5px] text-[#655C70] leading-tight truncate tabular-nums">
            <span className="font-mono font-semibold text-[#35105E]">{woNumber}</span>
            <span className="mx-1.5 text-[#E8DDFF]" aria-hidden="true">
              ·
            </span>
            <span>{durationLabel}</span>
          </p>
        </div>

        <div className="relative shrink-0" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-expanded={profileOpen}
            aria-label="Info teknisi"
            className="relative min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer"
          >
            <span className="w-9 h-9 rounded-full bg-[#EEDBFF] border border-[#E8DDFF] text-[#35105E] text-[12px] font-bold flex items-center justify-center">
              {initials}
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full border-2 border-white ${
                isOnline ? 'bg-[#15803D]' : 'bg-[#B45309]'
              }`}
            />
          </button>

          {profileOpen && (
            <div
              role="dialog"
              aria-label="Informasi Teknisi"
              className="absolute right-0 mt-1.5 w-64 rounded-2xl bg-white border border-[#E8DDFF] shadow-lg p-3.5 space-y-2.5 text-[12px]"
            >
              <div className="flex items-start gap-2.5 pb-2 border-b border-[#E8DDFF]">
                <span className="w-8 h-8 rounded-full bg-[#EEDBFF] text-[#35105E] flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-[#1F1638] truncate">{installerName}</p>
                  {installerEmail && (
                    <p className="text-[#655C70] text-[11px] truncate">{installerEmail}</p>
                  )}
                  <p className={`text-[11px] font-semibold mt-0.5 ${isOnline ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                    {isOnline ? 'Online' : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 text-[#1F1638]">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
                  <span className="text-[#655C70] shrink-0">Mitra:</span>
                  <span className="font-semibold truncate">{contractor || 'Tidak tersedia'}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
                  <span className="text-[#655C70] shrink-0">Area:</span>
                  <span className="font-semibold truncate">{area || 'Tidak tersedia'}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
