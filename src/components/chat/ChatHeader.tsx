import { ArrowLeft, Info, Moon, Sun } from 'lucide-react';
import type { WorkOrderRow } from '../../types/app';
import { getInitials } from './chatUtils';
import type { LiveChatTheme } from './LiveChatThemeContext';

interface ChatHeaderProps {
  woId: string;
  workOrder: WorkOrderRow | null;
  counterpartName: string;
  isOnline: boolean;
  compact?: boolean;
  woStatusLabel?: string;
  woStatusClassName?: string;
  theme?: LiveChatTheme;
  onToggleTheme?: () => void;
  onBack?: () => void;
  onOpenWoInfo?: () => void;
}

export function ChatHeader({
  woId,
  workOrder,
  counterpartName,
  isOnline,
  compact = false,
  woStatusLabel,
  theme = 'light',
  onToggleTheme,
  onBack,
  onOpenWoInfo,
}: ChatHeaderProps) {
  const isDark = theme === 'dark';
  const woNumber = workOrder?.ticketCode?.trim() || woId.slice(0, 8);
  const customerName = workOrder?.customerName?.trim() || '';
  const displayName = customerName || counterpartName || woNumber || 'Percakapan WO';
  const statusLabel = woStatusLabel?.trim() || workOrder?.status?.trim() || '';

  return (
    <header
      style={{
        backgroundColor: 'var(--lc-header-bg)',
        color: 'var(--lc-header-fg)',
        borderColor: 'var(--lc-header-divider)',
      }}
      className={`shrink-0 relative z-20 transition-colors duration-200 ${
        compact ? 'pt-[env(safe-area-inset-top)]' : ''
      } ${isDark ? 'border-b' : ''}`}
    >
      <div className="px-2.5 sm:px-4 py-2 flex items-center gap-2 min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={compact ? 'Tutup LiveChat' : 'Kembali ke daftar percakapan'}
            style={{
              backgroundColor: 'var(--lc-header-btn-bg)',
              color: 'var(--lc-header-fg)',
              borderColor: 'var(--lc-header-btn-border)',
            }}
            className={`${
              compact ? 'inline-flex' : 'inline-flex lg:hidden'
            } w-[44px] h-[44px] min-w-[44px] min-h-[44px] items-center justify-center rounded-full border shrink-0 cursor-pointer transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 ${
              isDark ? 'focus-visible:ring-[#8A0CFF]/50' : 'focus-visible:ring-primary/50'
            }`}
          >
            <ArrowLeft className="w-5 h-5" strokeWidth={2} />
          </button>
        )}

        <div className="relative shrink-0" aria-hidden="true">
          <div
            style={{
              backgroundColor: 'var(--lc-avatar-bg)',
              color: 'var(--lc-avatar-fg)',
            }}
            className="w-10 h-10 rounded-full inline-flex items-center justify-center text-[13px] font-semibold font-display shadow-xs"
          >
            {getInitials(displayName)}
          </div>
          {isOnline && (
            <span
              title="Online"
              style={{ borderColor: 'var(--lc-header-bg)' }}
              className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2"
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h3
            className="text-[15px] font-semibold font-display truncate leading-tight"
            title={displayName}
          >
            {displayName}
          </h3>
          <p
            style={{ color: 'var(--lc-header-muted)' }}
            className="text-[12px] leading-tight mt-0.5 truncate"
            title={statusLabel ? `${woNumber} • ${statusLabel}` : woNumber}
          >
            <span
              data-testid="livechat-wo-number"
              className="font-mono font-semibold tabular-nums"
            >
              {woNumber}
            </span>
            {statusLabel && (
              <>
                <span className="mx-1.5" aria-hidden="true">•</span>
                <span
                  data-testid="livechat-wo-status-badge"
                  className="font-medium"
                >
                  {statusLabel}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenWoInfo && (
            <button
              type="button"
              onClick={onOpenWoInfo}
              disabled={!workOrder}
              aria-label={
                workOrder
                  ? `Lihat informasi Work Order ${workOrder.ticketCode}`
                  : 'Informasi Work Order tidak tersedia'
              }
              title="Info Work Order"
              style={{
                backgroundColor: 'var(--lc-header-btn-bg)',
                color: 'var(--lc-header-fg)',
                borderColor: 'var(--lc-header-btn-border)',
              }}
              className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 ${
                isDark ? 'focus-visible:ring-[#8A0CFF]/50' : 'focus-visible:ring-primary/50'
              }`}
            >
              <Info className="w-5 h-5" strokeWidth={2} />
            </button>
          )}

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Ganti ke mode terang LiveChat' : 'Ganti ke mode gelap LiveChat'}
              aria-pressed={isDark}
              title={isDark ? 'Mode terang' : 'Mode gelap'}
              data-testid="livechat-theme-switch"
              style={{
                backgroundColor: 'var(--lc-header-btn-bg)',
                color: 'var(--lc-header-fg)',
                borderColor: 'var(--lc-header-btn-border)',
              }}
              className={`relative w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 ${
                isDark ? 'focus-visible:ring-[#8A0CFF]/50' : 'focus-visible:ring-primary/50'
              }`}
            >
              <span className="relative w-5 h-5 inline-flex items-center justify-center">
                <Sun
                  className={`lc-theme-icon w-5 h-5 absolute ${
                    isDark
                      ? 'rotate-90 scale-75 opacity-0'
                      : 'rotate-0 scale-100 opacity-100'
                  }`}
                  strokeWidth={2}
                />
                <Moon
                  className={`lc-theme-icon w-5 h-5 absolute ${
                    isDark
                      ? 'rotate-0 scale-100 opacity-100'
                      : '-rotate-90 scale-75 opacity-0'
                  }`}
                  strokeWidth={2}
                />
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
