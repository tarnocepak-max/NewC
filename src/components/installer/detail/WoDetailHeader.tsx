import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Building2, MapPin, MessageSquare, User } from 'lucide-react';
import { formatWorkDuration } from '../../../lib/geo';
import { Button, CounterBadge } from '../../ui';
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
  unreadCount?: number;
  onOpenChat?: () => void;
  mobileFullscreen?: boolean;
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
  unreadCount = 0,
  onOpenChat,
  mobileFullscreen = false,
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
  const safeUnread = Math.max(0, Math.floor(unreadCount));
  const chatTitle =
    safeUnread > 0 ? `Chat WO (${safeUnread} pesan belum dibaca)` : 'Chat WO';

  return (
    <header
      className={
        mobileFullscreen
          ? 'relative shrink-0 z-chrome-popover bg-surface/95 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]'
          : 'sticky top-[calc(56px+env(safe-area-inset-top))] z-chrome-popover bg-surface/95 backdrop-blur-sm border border-border rounded-[14px] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]'
      }
    >
      <div className="max-w-[720px] mx-auto h-[56px] px-3 sm:px-4 flex items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="icon"
          onClick={onBack}
          aria-label="Kembali ke Tugas Saya"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={1.75} />
        </Button>

        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[14px] sm:text-[15px] font-semibold text-ink leading-tight truncate">
            Detail Work Order
          </h1>
          <p className="text-[11.5px] text-ink-secondary leading-tight truncate tabular-nums">
            <span className="font-code font-semibold text-primary">{woNumber}</span>
            <span className="mx-1.5 text-border" aria-hidden="true">
              ·
            </span>
            <span>{durationLabel}</span>
          </p>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              aria-label="Chat WO"
              title={chatTitle}
              className="relative md:hidden w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-secondary border border-lilac-soft text-primary flex items-center justify-center shadow-[var(--shadow-tactile-control)] hover:bg-hover active:scale-95 transition-all">
                <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
              </span>
              {safeUnread > 0 && (
                <CounterBadge
                  count={safeUnread}
                  variant="neon-danger"
                  solidSurface
                  aria-hidden="true"
                  className="absolute top-0 right-0"
                />
              )}
            </button>
          )}

          <div className="relative shrink-0" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              aria-label="Info teknisi"
              className="relative min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full bg-secondary border border-lilac-soft text-primary text-[12px] font-bold flex items-center justify-center shadow-[var(--shadow-tactile-control)]">
                {initials}
              </span>
              <span
                aria-hidden="true"
                className={`absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                  isOnline ? 'bg-status-done' : 'bg-status-pending'
                }`}
              />
            </button>

          {profileOpen && (
            <div
              role="dialog"
              aria-label="Informasi Teknisi"
              className="tactile-menu absolute right-0 mt-1.5 w-64 rounded-[14px] p-3.5 space-y-2.5 text-[12px]"
            >
              <div className="flex items-start gap-2.5 pb-2 border-b border-border">
                <span className="w-8 h-8 rounded-[10px] bg-secondary border border-border text-primary flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <p className="font-display font-semibold text-ink truncate">{installerName}</p>
                  {installerEmail && (
                    <p className="text-ink-secondary text-[11px] truncate">{installerEmail}</p>
                  )}
                  <p className={`text-[11px] font-semibold mt-0.5 ${isOnline ? 'text-status-done' : 'text-status-pending'}`}>
                    {isOnline ? 'Online' : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 text-ink">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
                  <span className="text-ink-secondary shrink-0">Mitra:</span>
                  <span className="font-semibold truncate">{contractor || 'Tidak tersedia'}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
                  <span className="text-ink-secondary shrink-0">Area:</span>
                  <span className="font-semibold truncate">{area || 'Tidak tersedia'}</span>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </header>
  );
}
