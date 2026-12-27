import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { CounterBadge } from './ui';
import { TopBarButton } from './FloatingTopBar';
import { usePresenceTransition } from '../hooks/usePresenceTransition';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { formatDateTimeWIB } from '../lib/date';
import { playNotificationChime } from '../lib/sound';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotificationsRealtime,
} from '../lib/chatOps';
import type { NotificationItem } from '../types/app';

interface NotificationBellProps {
  onNavigate?: (path: string) => void;
  onOpenWoChat?: (woId: string) => void;
}

export function NotificationBell({ onNavigate, onOpenWoChat }: NotificationBellProps) {
  const { user } = useAuth();
  const { effectiveSound } = useSettings();
  const [open, setOpen] = useState(false);
  const dropdown = usePresenceTransition(open, 160);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const prevUnreadRef = useRef<number | null>(null);

  const userId = user?.id ?? null;

  const loadItems = useCallback(
    async (silent = false, allowChime = false) => {
      if (!userId) return;
      if (!silent) setLoading(true);
      const res = await fetchNotifications(userId);
      const nextUnread = res.items.filter((n) => !n.isRead).length;
      if (
        allowChime &&
        effectiveSound.enabled &&
        prevUnreadRef.current !== null &&
        nextUnread > prevUnreadRef.current
      ) {
        playNotificationChime(effectiveSound.preset, effectiveSound.volume);
      }
      prevUnreadRef.current = nextUnread;
      setItems(res.items);
      setTableMissing(res.tableMissing);
      if (!silent) setLoading(false);
    },
    [effectiveSound.enabled, effectiveSound.preset, effectiveSound.volume, userId],
  );

  useEffect(() => {
    void loadItems(false, false);
  }, [loadItems]);

  useEffect(() => {
    if (!userId) return;
    return subscribeNotificationsRealtime(userId, () => {
      void loadItems(true, true);
    });
  }, [userId, loadItems]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleClickNotification = async (notif: NotificationItem) => {
    if (!notif.isRead) {
      setItems((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
      await markNotificationRead(notif.id);
    }
    setOpen(false);
    if (notif.woId && (notif.type.toLowerCase().includes('chat') || notif.type.toLowerCase().includes('message'))) {
      onOpenWoChat?.(notif.woId);
      return;
    }
    if (notif.type.toLowerCase().includes('verif') || notif.type.toLowerCase().includes('revis')) {
      onNavigate?.('/verifikasi');
      return;
    }
    if (notif.woId) {
      onOpenWoChat?.(notif.woId);
    }
  };

  const handleMarkAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllNotificationsRead(userId);
  };

  return (
    <div ref={wrapperRef} className="relative shrink-0 overflow-visible">
      <TopBarButton
        active={open}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) void loadItems(true);
            return next;
          });
        }}
        aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
        aria-expanded={open}
        title="Notifikasi"
      >
        <Bell className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
        {unreadCount > 0 && (
          <CounterBadge
            count={unreadCount}
            variant="neon-reschedule"
            className="absolute -top-1.5 -right-1.5 pointer-events-none"
          />
        )}
      </TopBarButton>

      {dropdown.shouldRender && (
        <div
          role="dialog"
          aria-label="Daftar notifikasi"
          data-state={dropdown.dataState}
          className="dropdown-panel tactile-menu fixed left-[10px] right-[10px] top-[calc(76px+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:w-[320px] max-w-[calc(100vw-20px)] rounded-[16px] z-20 overflow-hidden bg-[#F8FAFF]/95 backdrop-blur-xl border border-white/90 shadow-[0_18px_40px_-10px_rgba(39,51,77,0.18),0_4px_16px_-4px_rgba(82,123,255,0.16)]"
        >
          <div className="px-3.5 py-2.5 border-b border-[#527BFF]/14 flex items-center justify-between gap-2 bg-[#EEF4FF]/80">
            <span className="font-display text-[12px] font-semibold text-[#27334D] tabular-nums">
              Notifikasi ({unreadCount} baru)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="text-[11px] font-medium text-[#527BFF] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" strokeWidth={1.75} />
                <span>Tandai semua dibaca</span>
              </button>
            )}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#527BFF]/10">
            {loading ? (
              <div className="p-4 text-center text-[12px] text-[#75829B]">Memuat notifikasi...</div>
            ) : tableMissing ? (
              <div className="p-4 text-[12px] text-[#75829B]">
                Tabel notifications belum tersedia di Supabase.
              </div>
            ) : items.length === 0 ? (
              <div className="p-5 text-center text-[12px] text-[#75829B]">
                Belum ada notifikasi saat ini.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleClickNotification(n)}
                  className={`w-full text-left px-3 py-2.5 hover:bg-[#EEF4FF]/75 cursor-pointer ${
                    n.isRead ? 'bg-white/75' : 'bg-[#E9E4FF]/55'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-[12px] leading-snug ${n.isRead ? 'text-[#75829B] font-medium' : 'text-[#27334D] font-semibold'}`}>
                      {n.title}
                    </p>
                    {!n.isRead && (
                      <span className="text-[10px] font-semibold text-[#527BFF] shrink-0">
                        Baru
                      </span>
                    )}
                  </div>
                  {n.body && (
                    <p className="text-[12px] text-ink-secondary mt-0.5 line-clamp-2">
                      {n.body}
                    </p>
                  )}
                  <p className="text-[11px] text-ink-muted mt-1 tabular-nums">
                    {[n.woNumber, formatDateTimeWIB(n.createdAt)].filter(Boolean).join(' · ')}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
