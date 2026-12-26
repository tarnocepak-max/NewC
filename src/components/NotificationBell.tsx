import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { CounterBadge } from './ui';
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
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) void loadItems(true);
            return next;
          });
        }}
        aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
        title="Notifikasi"
        className="tactile-control min-w-[44px] min-h-[44px] md:min-w-[38px] md:min-h-[38px] px-2.5 rounded-[10px] text-ink-secondary hover:text-ink inline-flex items-center justify-center gap-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer"
      >
        <Bell className="w-4 h-4 shrink-0" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <CounterBadge count={unreadCount} variant="neon-reschedule" />
        )}
      </button>

      {dropdown.shouldRender && (
        <div
          role="dialog"
          aria-label="Daftar notifikasi"
          data-state={dropdown.dataState}
          className="dropdown-panel tactile-menu fixed left-2 right-2 top-[calc(58px+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[320px] max-w-[calc(100vw-1rem)] rounded-[14px] z-chrome-popover overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-secondary">
            <span className="font-display text-[12px] font-semibold text-ink tabular-nums">
              Notifikasi ({unreadCount} baru)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" strokeWidth={1.75} />
                <span>Tandai semua dibaca</span>
              </button>
            )}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-border">
            {loading ? (
              <div className="p-4 text-center text-[12px] text-ink-muted">Memuat notifikasi...</div>
            ) : tableMissing ? (
              <div className="p-4 text-[12px] text-ink-muted">
                Tabel notifications belum tersedia di Supabase.
              </div>
            ) : items.length === 0 ? (
              <div className="p-5 text-center text-[12px] text-ink-muted">
                Belum ada notifikasi saat ini.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleClickNotification(n)}
                  className={`w-full text-left px-3 py-2.5 hover:bg-hover cursor-pointer ${
                    n.isRead ? 'bg-white' : 'bg-secondary/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-[12px] leading-snug ${n.isRead ? 'text-ink-secondary font-medium' : 'text-ink font-semibold'}`}>
                      {n.title}
                    </p>
                    {!n.isRead && (
                      <span className="text-[10px] font-semibold text-primary shrink-0">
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
