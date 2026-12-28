import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { CounterBadge } from './ui';
import { TopBarButton } from './FloatingTopBar';
import { usePresenceTransition } from '../hooks/usePresenceTransition';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useOptionalThemePreference } from '../context/ThemePreferenceCore';
import { formatDateTimeWIB } from '../lib/date';
import {
  cancelActiveMorph,
  canUseViewTransitionMorph,
  runViewTransitionMorph,
} from '../lib/viewTransitionMorph';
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
  const themePref = useOptionalThemePreference();
  const isDark = Boolean(themePref?.isDark);
  const [open, setOpen] = useState(false);
  const dropdown = usePresenceTransition(open, 160);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const prevUnreadRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);
  const skipFocusRestoreRef = useRef(false);

  const userId = user?.id ?? null;
  const useMorph = canUseViewTransitionMorph();
  const shouldRenderPanel = useMorph ? open : dropdown.shouldRender;

  useEffect(() => () => cancelActiveMorph(), []);

  const setOpenWithMorph = useCallback((next: boolean, opts?: { skipFocusRestore?: boolean }) => {
    skipFocusRestoreRef.current = Boolean(opts?.skipFocusRestore);
    if (next) {
      runViewTransitionMorph(() => setOpen(true), {
        morphName: 'notif-bell',
        direction: 'open',
      });
    } else {
      runViewTransitionMorph(() => setOpen(false), {
        morphName: 'notif-bell',
        direction: 'close',
      });
    }
  }, []);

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
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        if (!skipFocusRestoreRef.current) {
          const btn = triggerRef.current;
          if (btn && btn.isConnected) {
            window.requestAnimationFrame(() => {
              if (btn.isConnected) btn.focus({ preventScroll: true });
            });
          }
        }
        skipFocusRestoreRef.current = false;
      }
      return;
    }

    wasOpenRef.current = true;
    const rafId = window.requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenWithMorph(false, { skipFocusRestore: true });
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenWithMorph(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open, setOpenWithMorph]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleClickNotification = async (notif: NotificationItem) => {
    if (!notif.isRead) {
      setItems((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
      await markNotificationRead(notif.id);
    }
    const opensDestination = Boolean(
      notif.woId || notif.type.toLowerCase().includes('verif') || notif.type.toLowerCase().includes('revis'),
    );
    setOpenWithMorph(false, { skipFocusRestore: opensDestination });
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
        ref={triggerRef}
        active={open}
        style={!open ? { viewTransitionName: 'mj-notif-morph' } : undefined}
        onClick={() => {
          const next = !open;
          setOpenWithMorph(next);
          if (next) void loadItems(true);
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

      {shouldRenderPanel && (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-label="Daftar notifikasi"
          data-state={useMorph ? 'open' : dropdown.dataState}
          data-notif-theme={isDark ? 'dark' : 'light'}
          style={open ? { viewTransitionName: 'mj-notif-morph' } : undefined}
          className="dropdown-panel tactile-menu mj-notif-panel fixed left-[10px] right-[10px] top-[calc(76px+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:w-[320px] max-w-[calc(100vw-20px)] rounded-[16px] z-20 overflow-hidden backdrop-blur-xl focus:outline-none"
        >
          <div className="mj-notif-header px-3.5 py-2 flex items-center justify-between gap-2">
            <span className="font-display text-[12px] font-semibold mj-notif-title tabular-nums">
              Notifikasi ({unreadCount} baru)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="text-[11px] font-medium mj-notif-accent hover:underline inline-flex items-center gap-1 min-h-[44px] -my-2 cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" strokeWidth={1.75} />
                <span>Tandai semua dibaca</span>
              </button>
            )}
          </div>

          <div className="mj-notif-list max-h-[340px] overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-[12px] mj-notif-muted">Memuat notifikasi...</div>
            ) : tableMissing ? (
              <div className="p-4 text-[12px] mj-notif-muted">
                Tabel notifications belum tersedia di Supabase.
              </div>
            ) : items.length === 0 ? (
              <div className="p-5 text-center text-[12px] mj-notif-muted">
                Belum ada notifikasi saat ini.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  data-unread={n.isRead ? 'false' : 'true'}
                  onClick={() => void handleClickNotification(n)}
                  className="mj-notif-item w-full min-h-[44px] text-left px-3 py-2.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-[12px] leading-snug ${n.isRead ? 'mj-notif-muted font-medium' : 'mj-notif-title font-semibold'}`}>
                      {n.title}
                    </p>
                    {!n.isRead && (
                      <span className="text-[10px] font-semibold mj-notif-accent shrink-0">
                        Baru
                      </span>
                    )}
                  </div>
                  {n.body && (
                    <p className="text-[12px] mj-notif-body mt-0.5 line-clamp-2">
                      {n.body}
                    </p>
                  )}
                  <p className="text-[11px] mj-notif-meta mt-1 tabular-nums">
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
