import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from 'lucide-react';
import { ROLE_LABELS, ROLE_MENUS } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import {
  FullscreenChromeProvider,
  useFullscreenChromeContext,
} from '../context/FullscreenChromeContext';
import { useSettings } from '../context/SettingsContext';
import { formatClockWIB } from '../lib/date';
import { NotificationBell } from './NotificationBell';
import { MenuBadge, MenuNeonDot } from './MenuBadge';
import { Button, Tooltip } from './ui';
import { usePresenceTransition } from '../hooks/usePresenceTransition';
import { getBadgeCountForMenu, useBadgeCounts } from '../hooks/useBadgeCounts';
import type { AppRole, MenuItem } from '../types/app';

interface AppShellProps {
  activeMenu: MenuItem;
  onNavigate: (path: string) => void;
  onOpenWoChat?: (woId: string) => void;
  children: ReactNode;
}

const ALL_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

const INSTALLER_SHORT_LABELS: Record<string, string> = {
  dashboard: 'Beranda',
  tugas_saya: 'Tugas',
  jadwal: 'Jadwal',
  whatsapp: 'WA',
  livechat: 'Chat',
};

export function AppShell(props: AppShellProps) {
  return (
    <FullscreenChromeProvider>
      <AppShellFrame {...props} />
    </FullscreenChromeProvider>
  );
}

function AppShellFrame({ activeMenu, onNavigate, onOpenWoChat, children }: AppShellProps) {
  const { user, signOut, isPreviewMode, switchPreviewRole } = useAuth();
  const { settings } = useSettings();
  const { isFullscreen, isMobileFullscreen, setBottomNavHeightPx } = useFullscreenChromeContext();
  const bottomNavRef = useRef<HTMLElement | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileDrawer = usePresenceTransition(mobileMenuOpen, 200);
  const [clockText, setClockText] = useState(() => formatClockWIB());
  const badgeCounts = useBadgeCounts(user?.role ?? null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatClockWIB());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const isInstaller = user?.role === 'installer';
  const showInstallerBottomNav = Boolean(user && isInstaller && !isMobileFullscreen);

  useEffect(() => {
    if (!showInstallerBottomNav) {
      setBottomNavHeightPx(0);
      return;
    }
    const el = bottomNavRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      setBottomNavHeightPx(h > 0 ? h : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [setBottomNavHeightPx, showInstallerBottomNav]);

  if (!user) return null;
  const baseMenus = ROLE_MENUS[user.role];
  const rolePrefs = settings.menuConfig[user.role];
  const menus = rolePrefs?.length
    ? (() => {
        const byId = new Map(baseMenus.map((m) => [m.id, m]));
        const ordered: MenuItem[] = [];
        const seen = new Set<string>();
        for (const pref of rolePrefs) {
          const match = byId.get(pref.id);
          if (!match || seen.has(pref.id)) continue;
          seen.add(pref.id);
          // Pastikan menu pengaturan tidak pernah terkunci total untuk superadmin
          const keepVisible = pref.visible || (user.role === 'superadmin' && pref.id === 'pengaturan');
          if (keepVisible) ordered.push(match);
        }
        for (const m of baseMenus) {
          if (!seen.has(m.id)) ordered.push(m);
        }
        return ordered.length > 0 ? ordered : baseMenus;
      })()
    : baseMenus;

  const handleSelectMenu = (path: string) => {
    onNavigate(path);
    setMobileMenuOpen(false);
  };

  if (isInstaller) {
    const isWoDetailDesktop = !isMobileFullscreen && isFullscreen && activeMenu.id === 'tugas_saya';
    return (
      <div className="min-h-[100dvh] bg-background flex flex-col">
        {!isMobileFullscreen && (
          <header className="sticky top-0 z-chrome-popover bg-surface/95 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]">
            <div className="h-[56px] px-3 sm:px-4 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2 flex-1">
                <span className="hidden sm:inline font-display text-[14px] font-semibold text-primary whitespace-nowrap shrink-0">
                  MoraJaws
                </span>
                <span className="hidden sm:inline text-border" aria-hidden="true">
                  /
                </span>
                <h1 className="font-display text-[15px] font-semibold text-ink truncate">
                  {activeMenu.label}
                </h1>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isPreviewMode && (
                  <select
                    aria-label="Ganti peran pratinjau"
                    value={user.role}
                    onChange={(e) => {
                      switchPreviewRole(e.target.value as AppRole);
                      onNavigate('/');
                    }}
                    className="min-h-[44px] sm:min-h-[38px] px-2 text-[12px] bg-surface border border-border rounded-[10px] text-ink max-w-[92px] sm:max-w-none"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                )}
                <NotificationBell onNavigate={onNavigate} onOpenWoChat={onOpenWoChat} />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => onNavigate('/profil')}
                  aria-label="Profil Saya"
                  title="Profil Saya"
                  className="sm:w-auto sm:px-3 sm:gap-1.5"
                >
                  <User className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span className="hidden sm:inline text-[12px]">Profil</span>
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => void signOut()}
                  aria-label="Keluar"
                  title="Keluar"
                  className="sm:w-auto sm:px-3 sm:gap-1.5"
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span className="hidden sm:inline text-[12px]">Keluar</span>
                </Button>
              </div>
            </div>
          </header>
        )}

        <main
          className={
            isMobileFullscreen
              ? 'flex-1 min-w-0 w-full'
              : isWoDetailDesktop
                ? 'flex-1 min-w-0 w-full mx-auto px-3 sm:px-4 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))]'
                : 'flex-1 min-w-0 w-full max-w-2xl mx-auto px-3 sm:px-4 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]'
          }
        >
          {children}
        </main>

        {showInstallerBottomNav && (
          <nav
            ref={bottomNavRef}
            aria-label="Navigasi bawah installer"
            className="fixed bottom-0 left-0 right-0 z-app-chrome bg-surface/95 backdrop-blur-sm border-t border-border pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]"
          >
            <div className="grid grid-cols-5">
              {menus.map((item) => {
                const active = activeMenu.path === item.path;
                const Icon = item.icon;
                const badgeCount = getBadgeCountForMenu(user.role, item.id, badgeCounts);
                const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectMenu(item.path)}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[11px] whitespace-nowrap cursor-pointer transition-colors border-t-2 ${
                      active
                        ? 'text-primary font-bold bg-primary-soft/65 border-primary'
                        : 'text-ink-secondary hover:text-ink hover:bg-hover/60 font-medium border-transparent'
                    }`}
                  >
                    <span className="relative inline-flex items-center justify-center">
                      <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      {showVerifDot && <MenuNeonDot visible={showVerifDot} className="-top-1 -left-1 right-auto" />}
                      <MenuBadge count={badgeCount} placement="bottom-nav" />
                    </span>
                    <span>{INSTALLER_SHORT_LABELS[item.id] ?? item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-background flex">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-surface border-r border-border transition-[width] duration-150 ${
          sidebarOpen ? 'w-[232px]' : 'w-0 overflow-hidden border-r-0'
        }`}
      >
        <div className="h-[56px] px-4 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <span className="font-display text-[15px] font-semibold text-primary whitespace-nowrap">
            MoraJaws
          </span>
          <span className="text-[12px] text-ink-secondary whitespace-nowrap truncate">
            {ROLE_LABELS[user.role]}
          </span>
        </div>

        <nav aria-label="Menu utama" className="flex-1 overflow-y-auto py-3 px-2.5">
          <ul className="space-y-1">
            {menus.map((item) => {
              const active = activeMenu.path === item.path;
              const Icon = item.icon;
              const badgeCount = getBadgeCountForMenu(user.role, item.id, badgeCounts);
              const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectMenu(item.path)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-[38px] text-left px-3 py-2 rounded-[10px] text-[13px] whitespace-nowrap flex items-center justify-between gap-2 cursor-pointer border transition-colors ${
                      active
                        ? 'bg-primary text-surface font-semibold border-primary shadow-[var(--shadow-tactile-primary)]'
                        : 'text-ink hover:bg-hover border-transparent font-medium'
                    }`}
                  >
                    <span className="min-w-0 flex items-center gap-2.5">
                      <span className="relative inline-flex shrink-0 items-center justify-center">
                        <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <MenuNeonDot visible={showVerifDot} />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    <MenuBadge
                      count={badgeCount}
                      suffix={user.role === 'leader' && item.id === 'assign' ? 'Unassign' : undefined}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="px-4 py-3 border-t border-border text-[12px] text-ink-secondary tabular-nums shrink-0">
          {clockText}
        </div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileDrawer.shouldRender && (
        <div className={`lg:hidden fixed inset-0 z-drawer flex ${mobileDrawer.isExiting ? 'pointer-events-none' : ''}`}>
          <div
            data-state={mobileDrawer.dataState}
            className="overlay-backdrop fixed inset-0 bg-deep/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-state={mobileDrawer.dataState}
            className="drawer-panel-left relative z-10 w-[264px] max-w-[82vw] bg-surface border-r border-border flex flex-col h-full shadow-[var(--shadow-tactile-menu)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="h-[56px] px-4 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <span className="font-display text-[14px] font-semibold text-primary truncate">
                MoraJaws · {ROLE_LABELS[user.role]}
              </span>
              <Button
                variant="secondary"
                size="icon"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </Button>
            </div>
            <nav aria-label="Menu mobile" className="flex-1 overflow-y-auto py-3 px-2.5">
              <ul className="space-y-1">
                {menus.map((item) => {
                  const active = activeMenu.path === item.path;
                  const Icon = item.icon;
                  const badgeCount = getBadgeCountForMenu(user.role, item.id, badgeCounts);
                  const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectMenu(item.path)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-[10px] text-[13px] whitespace-nowrap flex items-center justify-between gap-2 cursor-pointer border transition-colors ${
                          active
                            ? 'bg-primary text-surface font-semibold border-primary shadow-[var(--shadow-tactile-primary)]'
                            : 'text-ink hover:bg-hover border-transparent font-medium'
                        }`}
                      >
                        <span className="min-w-0 flex items-center gap-2.5">
                          <span className="relative inline-flex shrink-0 items-center justify-center">
                            <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <MenuNeonDot visible={showVerifDot} />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        <MenuBadge
                          count={badgeCount}
                          suffix={user.role === 'leader' && item.id === 'assign' ? 'Unassign' : undefined}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="px-4 py-3 border-t border-border text-[12px] text-ink-secondary tabular-nums shrink-0">
              {clockText}
            </div>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-chrome-popover bg-surface/95 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)] shrink-0">
          <div className="h-[56px] px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="hidden lg:block">
                <Tooltip
                  label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
                  placement="bottom"
                  align="start"
                >
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => setSidebarOpen((prev) => !prev)}
                    aria-label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
                    className="lg:min-w-[38px] lg:min-h-[38px]"
                  >
                    {sidebarOpen ? (
                      <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </Button>
                </Tooltip>
              </div>

              <div className="lg:hidden">
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Buka menu"
                >
                  <Menu className="w-4 h-4" strokeWidth={1.75} />
                </Button>
              </div>

              <h1 className="font-display text-[15px] font-semibold text-ink truncate">
                {activeMenu.label}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {isPreviewMode ? (
                <select
                  aria-label="Ganti peran pratinjau"
                  value={user.role}
                  onChange={(e) => {
                    switchPreviewRole(e.target.value as AppRole);
                    onNavigate('/');
                  }}
                  className="min-h-[44px] sm:min-h-[38px] px-2.5 text-[12px] bg-surface border border-border rounded-[10px] text-ink max-w-[100px] sm:max-w-none"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/profil')}
                  className="hidden md:inline-flex items-center gap-2 text-[12.5px] text-ink-secondary hover:text-ink cursor-pointer min-h-[38px] px-2 rounded-[10px] hover:bg-hover transition-colors"
                >
                  <span className="truncate max-w-[180px]">{user.email}</span>
                  <span className="text-border" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-ink font-semibold whitespace-nowrap">
                    {ROLE_LABELS[user.role]}
                  </span>
                </button>
              )}

              <NotificationBell onNavigate={onNavigate} onOpenWoChat={onOpenWoChat} />

              <Button
                variant="secondary"
                size="icon"
                onClick={() => onNavigate('/profil')}
                aria-label="Profil Saya"
                title="Profil Saya"
                className="md:w-auto md:px-3 md:gap-1.5 md:min-h-[38px]"
              >
                <User className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span className="hidden md:inline text-[12.5px]">Profil Saya</span>
              </Button>

              <Button
                variant="secondary"
                size="icon"
                onClick={() => void signOut()}
                aria-label="Keluar"
                title="Keluar"
                className="sm:w-auto sm:px-3 sm:gap-1.5 md:min-h-[38px]"
              >
                <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span className="hidden sm:inline text-[12.5px]">Keluar</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-3 sm:p-4">{children}</main>
      </div>
    </div>
  );
}
