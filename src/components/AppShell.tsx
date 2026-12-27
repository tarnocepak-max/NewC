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
  const mobileDrawer = usePresenceTransition(mobileMenuOpen, 300);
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

  // Mobile drawer: kunci scroll latar tanpa mengubah posisi scroll, tutup via Escape atau saat beralih ke desktop
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const media = window.matchMedia('(min-width: 1024px)');
    const onMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    media.addEventListener('change', onMediaChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      media.removeEventListener('change', onMediaChange);
    };
  }, [mobileMenuOpen]);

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
        ? 'min-h-[36px] px-3 py-2'
        : 'min-h-[38px] px-3 py-2';
    return (
      <li key={item.id} className="overflow-visible">
        <SidebarNeonButton
          active={active}
          resetKey={sidebarResetKey}
          onClick={() => handleSelectMenu(item.path)}
          aria-current={active ? 'page' : undefined}
          className={`w-full ${heightClass} text-left rounded-[11px] text-[13px] flex items-center justify-between gap-2 cursor-pointer border ${
            active
              ? 'mj-sidebar-active font-semibold'
              : 'text-[#27334D] bg-transparent border-transparent font-medium'
          }`}
        >
          <span className="min-w-0 flex-1 flex items-center gap-2.5">
            <span className="relative inline-flex shrink-0 items-center justify-center">
              <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <MenuNeonDot visible={showVerifDot} />
            </span>
            <span className="mj-sidebar-label min-w-0 flex-1">{item.label}</span>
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
              } text-left rounded-[11px] text-[13px] flex items-center justify-between gap-2 cursor-pointer border ${
                containsActive && !isOpen
                  ? 'bg-[#EEF4FF]/85 text-[#527BFF] font-semibold border-[#C9B9FF]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                  : 'text-[#27334D] bg-transparent border-transparent font-medium'
              }`}
            >
              <span className="min-w-0 flex-1 flex items-center gap-2.5">
                <GroupIcon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="mj-sidebar-label min-w-0 flex-1">{entry.label}</span>
              </span>
              <ChevronRight
                className={`mj-sidebar-accordion-chevron w-4 h-4 shrink-0 text-[#75829B] ${
                  isOpen ? 'rotate-90 text-[#527BFF]' : ''
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </SidebarNeonButton>
            <div
              id={panelId}
              data-open={isOpen ? 'true' : 'false'}
              aria-hidden={!isOpen}
              inert={!isOpen}
              className="mj-sidebar-accordion"
            >
              <div className="mj-sidebar-accordion-inner">
                <ul className="mt-1.5 ml-3.5 pl-3 pr-0.5 py-1 border-l border-[#527BFF]/22 space-y-1.5 overflow-visible">
                  {entry.items.map((subItem) => renderNavItem(subItem, isMobile, true))}
                </ul>
              </div>
            </div>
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
              <span className="hidden sm:inline font-display text-[14px] font-semibold text-[#527BFF] whitespace-nowrap shrink-0">
                MoraJaws
              </span>
              <span className="hidden sm:inline text-[#C9B9FF]" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-[15px] font-semibold text-[#27334D] truncate">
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
                  className="min-h-[44px] px-2 text-[12px] font-medium bg-[#F8FAFF]/90 border border-[#C9B9FF]/60 rounded-[14px] text-[#27334D] max-w-[82px] sm:max-w-none shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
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
            className="mj-glass-bottom-nav fixed bottom-0 left-0 right-0 z-app-chrome pb-[env(safe-area-inset-bottom)]"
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
                        ? 'text-[#527BFF] font-semibold bg-[#EEF4FF]/75 border-[#527BFF]'
                        : 'text-[#75829B] hover:text-[#27334D] hover:bg-[#EEF4FF]/45 font-medium border-transparent'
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
    <div className="mj-sidebar-shell min-h-[100dvh] mj-app-wallpaper flex">
      {/* Desktop push-content sidebar (sticky full viewport height, Light Glassmorphism, right radius 24px) */}
      <aside
        data-open={sidebarOpen ? 'true' : 'false'}
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className="mj-sidebar-rail ios-glass-surface mj-glass-sidebar hidden lg:flex flex-row shrink-0 sticky top-0 h-[100dvh] rounded-r-[24px] z-sticky-cell"
      >
        <div className="mj-sidebar-rail-inner">
          <div className="h-[68px] px-4 border-b border-[#527BFF]/14 flex items-center justify-between gap-2 shrink-0 bg-transparent">
            <img
              src="/brand/morajaws-logo-light.svg"
              alt="MoraJaws"
              className="h-7 w-auto object-contain shrink-0"
            />
            <span className="text-[11px] font-medium text-[#75829B] whitespace-nowrap truncate">
              {ROLE_LABELS[user.role]}
            </span>
          </div>

          <nav aria-label="Menu utama" className="mj-sidebar-nav flex-1 min-h-0 py-5 px-4 bg-transparent">
            {renderSidebarEntries(false)}
          </nav>

          <div className="px-4 py-3.5 border-t border-[#527BFF]/14 font-code text-[12px] font-medium text-[#75829B] tabular-nums shrink-0 bg-transparent">
            {clockText}
          </div>
        </div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileDrawer.shouldRender && (
        <div className={`lg:hidden fixed inset-0 z-drawer flex ${mobileDrawer.isExiting ? 'pointer-events-none' : ''}`}>
          <div
            data-state={mobileDrawer.dataState}
            className="mj-mobile-drawer-backdrop fixed inset-0 bg-[rgba(39,51,77,0.22)]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-state={mobileDrawer.dataState}
            aria-label="Menu navigasi mobile"
            className="mj-mobile-drawer-panel ios-glass-surface mj-glass-sidebar relative z-10 w-[272px] max-w-[85vw] border-l-0 rounded-r-[24px] flex flex-col h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            <div className="h-[62px] px-4 border-b border-[#527BFF]/14 flex items-center justify-between gap-2 shrink-0 bg-transparent overflow-visible">
              <div className="min-w-0 flex items-center gap-2">
                <img
                  src="/brand/morajaws-rocket.svg"
                  alt=""
                  width="26"
                  height="26"
                  aria-hidden="true"
                  className="w-[26px] h-[26px] object-contain shrink-0"
                />
                <span className="font-display text-[14px] font-semibold text-[#27334D] truncate">
                  MoraJaws · {ROLE_LABELS[user.role]}
                </span>
              </div>
              <SidebarNeonButton
                resetKey={sidebarResetKey}
                aria-label="Tutup menu"
                title="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-[14px] bg-[#F8FAFF]/82 border border-white/90 text-[#27334D] inline-flex items-center justify-center shrink-0 cursor-pointer shadow-[0_2px_8px_rgba(39,51,77,0.08)]"
              >
                <X className="w-[19px] h-[19px]" strokeWidth={1.85} />
              </SidebarNeonButton>
            </div>
            <nav aria-label="Menu mobile" className="mj-sidebar-nav flex-1 min-h-0 py-5 px-4 bg-transparent">
              {renderSidebarEntries(true)}
            </nav>
            <div className="px-4 py-3.5 border-t border-[#527BFF]/14 font-code text-[12px] font-medium text-[#75829B] tabular-nums shrink-0 bg-transparent">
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

            <h1 className="font-display text-[15px] font-semibold text-[#27334D] truncate pl-0.5 tracking-[-0.01em]">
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
                className="min-h-[44px] px-2.5 text-[12px] font-medium bg-[#F8FAFF]/90 border border-[#C9B9FF]/60 rounded-[14px] text-[#27334D] max-w-[82px] sm:max-w-none shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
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
                className="hidden md:inline-flex items-center gap-2 text-[12.5px] font-medium text-[#75829B] hover:text-[#27334D] cursor-pointer h-[44px] px-2.5 rounded-[14px] hover:bg-[#EEF4FF]/75 transition-colors"
              >
                <span className="truncate max-w-[180px]">{user.email}</span>
                <span className="text-[#C9B9FF]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#27334D] font-semibold whitespace-nowrap">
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
