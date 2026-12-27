import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  getGroupIdForMenu,
  resolveFlatMenus,
  resolveSidebarEntries,
  type ResolvedSidebarEntry,
} from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import {
  FullscreenChromeProvider,
  useFullscreenChromeContext,
} from '../context/FullscreenChromeContext';
import { useSettings } from '../context/SettingsContext';
import { formatClockWIB } from '../lib/date';
import { NotificationBell } from './NotificationBell';
import { FloatingTopBar, TopBarButton } from './FloatingTopBar';
import { SidebarNeonButton } from './SidebarNeonButton';
import { MenuBadge, MenuNeonDot } from './MenuBadge';
import { Tooltip } from './ui';
import { usePresenceTransition } from '../hooks/usePresenceTransition';
import { getBadgeCountForMenu, useBadgeCounts } from '../hooks/useBadgeCounts';
import type { AppRole, MenuGroupId, MenuItem } from '../types/app';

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
  const [openGroups, setOpenGroups] = useState<Partial<Record<MenuGroupId, boolean>>>({});
  const mobileDrawer = usePresenceTransition(mobileMenuOpen, 200);
  const [clockText, setClockText] = useState(() => formatClockWIB());
  const badgeCounts = useBadgeCounts(user?.role ?? null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatClockWIB());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const userRole = user?.role ?? null;

  // Accordion tertutup secara default, dan otomatis terbuka bila halaman aktif berada di dalamnya
  useEffect(() => {
    if (!userRole) return;
    const activeGroupId = getGroupIdForMenu(userRole, activeMenu.id);
    if (!activeGroupId) return;
    setOpenGroups((prev) => (prev[activeGroupId] ? prev : { ...prev, [activeGroupId]: true }));
  }, [activeMenu.id, userRole]);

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

  const sidebarEntries = useMemo<ResolvedSidebarEntry[]>(() => {
    if (!user) return [];
    return resolveSidebarEntries(user.role, settings.menuConfig[user.role]);
  }, [settings.menuConfig, user]);

  const installerMenus = useMemo<MenuItem[]>(() => {
    if (!user || user.role !== 'installer') return [];
    return resolveFlatMenus(user.role, settings.menuConfig[user.role]);
  }, [settings.menuConfig, user]);

  if (!user) return null;

  const handleSelectMenu = (path: string) => {
    onNavigate(path);
    setMobileMenuOpen(false);
  };

  const toggleGroup = (groupId: MenuGroupId) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const unreadChatCount = isInstaller ? badgeCounts.chat : badgeCounts.livechat;
  const sidebarResetKey = `${sidebarOpen}-${mobileMenuOpen}`;

  const renderNavItem = (item: MenuItem, isMobile: boolean, isSubmenu = false) => {
    const active = activeMenu.path === item.path;
    const Icon = item.icon;
    const badgeCount = getBadgeCountForMenu(user.role, item.id, badgeCounts);
    const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
    const heightClass = isMobile
      ? 'min-h-[44px] px-3.5 py-2.5'
      : isSubmenu
        ? 'min-h-[36px] px-3 py-1.5'
        : 'min-h-[38px] px-3 py-2';
    return (
      <li key={item.id} className="overflow-visible">
        <SidebarNeonButton
          active={active}
          resetKey={sidebarResetKey}
          onClick={() => handleSelectMenu(item.path)}
          aria-current={active ? 'page' : undefined}
          className={`w-full ${heightClass} text-left rounded-[10px] text-[13px] whitespace-nowrap flex items-center justify-between gap-2 cursor-pointer border ${
            active
              ? 'bg-primary text-surface font-semibold border-primary shadow-[var(--shadow-tactile-primary)]'
              : 'text-ink bg-transparent border-transparent font-medium'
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
        </SidebarNeonButton>
      </li>
    );
  };

  const renderSidebarEntries = (isMobile: boolean) => (
    <ul className="space-y-1.5 overflow-visible">
      {sidebarEntries.map((entry) => {
        if (entry.kind === 'item') {
          return renderNavItem(entry.item, isMobile);
        }
        const GroupIcon = entry.icon;
        const isOpen = Boolean(openGroups[entry.id]);
        const containsActive = entry.items.some((item) => item.path === activeMenu.path);
        const panelId = `${isMobile ? 'mobile' : 'desktop'}-nav-group-${entry.id}`;
        return (
          <li key={entry.id} className="overflow-visible">
            <SidebarNeonButton
              resetKey={sidebarResetKey}
              onClick={() => toggleGroup(entry.id)}
              aria-expanded={isOpen}
              aria-controls={panelId}
              className={`w-full ${
                isMobile ? 'min-h-[44px] px-3.5 py-2.5' : 'min-h-[38px] px-3 py-2'
              } text-left rounded-[10px] text-[13px] whitespace-nowrap flex items-center justify-between gap-2 cursor-pointer border ${
                containsActive && !isOpen
                  ? 'bg-primary-soft/75 text-primary font-semibold border-lilac-soft/60'
                  : 'text-ink bg-transparent border-transparent font-medium'
              }`}
            >
              <span className="min-w-0 flex items-center gap-2.5">
                <GroupIcon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{entry.label}</span>
              </span>
              <ChevronRight
                className={`w-4 h-4 shrink-0 text-ink-secondary transition-transform duration-150 ${
                  isOpen ? 'rotate-90' : ''
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </SidebarNeonButton>
            {isOpen && (
              <ul
                id={panelId}
                className="mt-1.5 ml-3.5 pl-3 pr-0.5 py-1 border-l border-[#7135b5]/18 space-y-1.5 overflow-visible"
              >
                {entry.items.map((subItem) => renderNavItem(subItem, isMobile, true))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );

  if (isInstaller) {
    const isWoDetailDesktop = !isMobileFullscreen && isFullscreen && activeMenu.id === 'tugas_saya';
    return (
      <div className="min-h-[100dvh] mj-app-wallpaper flex flex-col">
        {!isMobileFullscreen && (
          <FloatingTopBar innerClassName="px-1 sm:px-2">
            <div className="min-w-0 flex items-center gap-2 flex-1 pl-1 sm:pl-1.5">
              <img
                src="/brand/morajaws-rocket.svg"
                alt="MoraJaws"
                width="26"
                height="26"
                className="w-[26px] h-[26px] object-contain shrink-0"
              />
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

            <div className="flex items-center gap-1.5 shrink-0 overflow-visible">
              {isPreviewMode && (
                <select
                  aria-label="Ganti peran pratinjau"
                  value={user.role}
                  onChange={(e) => {
                    switchPreviewRole(e.target.value as AppRole);
                    onNavigate('/');
                  }}
                  className="min-h-[44px] px-2 text-[12px] bg-white/90 border border-[#e6def7] rounded-[14px] text-ink max-w-[82px] sm:max-w-none"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              )}
              <NotificationBell onNavigate={onNavigate} onOpenWoChat={onOpenWoChat} />
              <Tooltip label="Profil Saya" placement="bottom" align="end">
                <TopBarButton
                  onClick={() => onNavigate('/profil')}
                  aria-label="Profil Saya"
                  title="Profil Saya"
                >
                  <User className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
                </TopBarButton>
              </Tooltip>
              <Tooltip label="Keluar" placement="bottom" align="end">
                <TopBarButton
                  onClick={() => void signOut()}
                  aria-label="Keluar"
                  title="Keluar"
                >
                  <LogOut className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
                </TopBarButton>
              </Tooltip>
            </div>
          </FloatingTopBar>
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
              {installerMenus.map((item) => {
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
    <div className="min-h-[100dvh] mj-app-wallpaper flex">
      {/* Desktop collapsible sidebar (sticky full viewport height, iOS glassmorphism, right radius 24px) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-[100dvh] rounded-r-[24px] transition-[width] duration-150 z-sticky-cell ${
          sidebarOpen
            ? 'ios-glass-surface w-[232px] border-l-0 overflow-visible'
            : 'w-0 overflow-hidden border-0 shadow-none bg-transparent'
        }`}
      >
        <div className="h-[68px] px-4 border-b border-[#7135b5]/12 flex items-center justify-between gap-2 shrink-0 bg-transparent">
          <img
            src="/brand/morajaws-logo-light.svg"
            alt="MoraJaws"
            className="h-7 w-auto object-contain shrink-0"
          />
          <span className="text-[11px] font-medium text-ink-secondary whitespace-nowrap truncate">
            {ROLE_LABELS[user.role]}
          </span>
        </div>

        <nav aria-label="Menu utama" className="flex-1 min-h-0 overflow-y-auto py-5 px-4 bg-transparent">
          {renderSidebarEntries(false)}
        </nav>

        <div className="px-4 py-3.5 border-t border-[#7135b5]/12 text-[12px] font-medium text-ink-secondary tabular-nums shrink-0 bg-transparent">
          {clockText}
        </div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileDrawer.shouldRender && (
        <div className={`lg:hidden fixed inset-0 z-drawer flex ${mobileDrawer.isExiting ? 'pointer-events-none' : ''}`}>
          <div
            data-state={mobileDrawer.dataState}
            className="overlay-backdrop fixed inset-0 bg-[rgba(30,16,60,0.25)]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-state={mobileDrawer.dataState}
            className="drawer-panel-left ios-glass-surface relative z-10 w-[272px] max-w-[85vw] border-l-0 rounded-r-[24px] flex flex-col h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-visible"
          >
            <div className="h-[62px] px-4 border-b border-[#7135b5]/12 flex items-center justify-between gap-2 shrink-0 bg-transparent overflow-visible">
              <div className="min-w-0 flex items-center gap-2">
                <img
                  src="/brand/morajaws-rocket.svg"
                  alt=""
                  width="26"
                  height="26"
                  aria-hidden="true"
                  className="w-[26px] h-[26px] object-contain shrink-0"
                />
                <span className="font-display text-[14px] font-semibold text-primary truncate">
                  MoraJaws · {ROLE_LABELS[user.role]}
                </span>
              </div>
              <SidebarNeonButton
                resetKey={sidebarResetKey}
                aria-label="Tutup menu"
                title="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-[14px] bg-white/75 border border-white/80 text-ink inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-[19px] h-[19px]" strokeWidth={1.85} />
              </SidebarNeonButton>
            </div>
            <nav aria-label="Menu mobile" className="flex-1 min-h-0 overflow-y-auto py-5 px-4 bg-transparent">
              {renderSidebarEntries(true)}
            </nav>
            <div className="px-4 py-3.5 border-t border-[#7135b5]/12 text-[12px] font-medium text-ink-secondary tabular-nums shrink-0 bg-transparent">
              {clockText}
            </div>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <FloatingTopBar innerClassName="gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-visible">
            <div className="hidden lg:block overflow-visible">
              <Tooltip
                label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
                placement="bottom"
                align="start"
              >
                <TopBarButton
                  onClick={() => setSidebarOpen((prev) => !prev)}
                  aria-label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
                  title={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
                >
                  {sidebarOpen ? (
                    <PanelLeftClose className="w-[19px] h-[19px]" strokeWidth={1.85} />
                  ) : (
                    <>
                      <PanelLeftOpen className="w-[19px] h-[19px]" strokeWidth={1.85} />
                      <MenuNeonDot
                        visible={unreadChatCount > 0}
                        className="!top-1.5 !right-1.5"
                      />
                    </>
                  )}
                </TopBarButton>
              </Tooltip>
            </div>

            <div className="lg:hidden overflow-visible">
              <TopBarButton
                onClick={() => setMobileMenuOpen(true)}
                aria-label={unreadChatCount > 0 ? `Buka menu (${unreadChatCount} pesan belum dibaca)` : 'Buka menu'}
                title="Buka menu"
              >
                <Menu className="w-[19px] h-[19px]" strokeWidth={1.85} />
                <MenuNeonDot
                  visible={!mobileMenuOpen && unreadChatCount > 0}
                  className="!top-1.5 !right-1.5"
                />
              </TopBarButton>
            </div>

            <h1 className="font-display text-[15px] font-semibold text-ink truncate pl-0.5">
              {activeMenu.label}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-visible">
            {isPreviewMode ? (
              <select
                aria-label="Ganti peran pratinjau"
                value={user.role}
                onChange={(e) => {
                  switchPreviewRole(e.target.value as AppRole);
                  onNavigate('/');
                }}
                className="min-h-[44px] px-2.5 text-[12px] bg-white/90 border border-[#e6def7] rounded-[14px] text-ink max-w-[82px] sm:max-w-none"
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
                className="hidden md:inline-flex items-center gap-2 text-[12.5px] text-ink-secondary hover:text-ink cursor-pointer h-[44px] px-2.5 rounded-[14px] hover:bg-hover/70 transition-colors"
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

            <Tooltip label="Profil Saya" placement="bottom" align="end">
              <TopBarButton
                onClick={() => onNavigate('/profil')}
                aria-label="Profil Saya"
                title="Profil Saya"
              >
                <User className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
              </TopBarButton>
            </Tooltip>

            <Tooltip label="Keluar" placement="bottom" align="end">
              <TopBarButton
                onClick={() => void signOut()}
                aria-label="Keluar"
                title="Keluar"
              >
                <LogOut className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
              </TopBarButton>
            </Tooltip>
          </div>
        </FloatingTopBar>

        <main className="flex-1 min-w-0 p-3 sm:p-4">{children}</main>
      </div>
    </div>
  );
}
