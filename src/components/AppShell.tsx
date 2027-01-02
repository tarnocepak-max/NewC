import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  ChevronsLeft,
  LogOut,
  Menu,
  PanelLeftOpen,
  User,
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
import {
  TOPBAR_SEARCH_MORPH_MS,
  TopBarGlobalSearchInline,
  TopBarGlobalSearchTrigger,
} from './TopBarGlobalSearch';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { WorkOrderSidePanel } from './WorkOrderSidePanel';
import { prefersReducedMotion } from './ui/GlowButton';
import { MoraJawsBrand } from './MoraJawsBrand';
import { SidebarNeonButton } from './SidebarNeonButton';
import {
  SIDEBAR_DESKTOP_QUERY,
  clearSidebarPush,
  parseTranslateX,
  startSidebarPush,
  type SidebarPushState,
} from './sidebarPushMotion';
import { MenuBadge, MenuNeonDot } from './MenuBadge';
import { InstallerFloatingGlassNav } from './installer/InstallerFloatingGlassNav';
import { Tooltip } from './ui';
import { getBadgeCountForMenu, useBadgeCounts } from '../hooks/useBadgeCounts';
import type { AppRole, MenuGroupId, MenuItem, WorkOrderRow } from '../types/app';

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
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(min-width: 1024px)').matches;
  });
  const [openGroups, setOpenGroups] = useState<Partial<Record<MenuGroupId, boolean>>>({});
  const [clockText, setClockText] = useState(() => formatClockWIB());
  const [globalSelectedOrder, setGlobalSelectedOrder] = useState<WorkOrderRow | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchClosing, setSearchClosing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchCollapseTimerRef = useRef<number | null>(null);
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const signingOutRef = useRef(false);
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

  // Escape menutup sidebar pada mobile/tablet (<1024px) tanpa mengunci scroll latar
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !window.matchMedia('(min-width: 1024px)').matches) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const sidebarPushStateRef = useRef<SidebarPushState>({ runId: 0, timer: null, animations: [] });
  const prevSidebarOpenRef = useRef<boolean>(sidebarOpen);

  useLayoutEffect(() => {
    const prevOpen = prevSidebarOpenRef.current;
    prevSidebarOpenRef.current = sidebarOpen;
    if (prevOpen === sidebarOpen) return;

    const shell = shellRef.current;
    const rail = railRef.current;
    const main = mainRef.current;
    if (!shell || !rail || !main || typeof window === 'undefined') return;

    const inner = rail.firstElementChild as HTMLElement | null;
    const width =
      inner?.getBoundingClientRect().width ||
      Number.parseFloat(window.getComputedStyle(shell).getPropertyValue('--mj-sidebar-width')) ||
      0;
    const currentMainX = parseTranslateX(window.getComputedStyle(main).transform);

    startSidebarPush({
      shell,
      rail,
      main,
      state: sidebarPushStateRef.current,
      targetOpen: sidebarOpen,
      width,
      currentMainX,
      isMobile: !window.matchMedia(SIDEBAR_DESKTOP_QUERY).matches,
      reducedMotion: prefersReducedMotion(),
    });
  }, [sidebarOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(SIDEBAR_DESKTOP_QUERY);
    const stop = () => {
      clearSidebarPush(shellRef.current, railRef.current, mainRef.current, sidebarPushStateRef.current);
    };
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) stop();
    };
    mql.addEventListener('change', onChange);
    return () => {
      mql.removeEventListener('change', onChange);
      stop();
    };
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
    if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches) {
      setSidebarOpen(false);
    }
  };

  const toggleGroup = (groupId: MenuGroupId) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const openLogoutModal = () => {
    setLogoutError(null);
    setLogoutModalOpen(true);
  };

  const closeLogoutModal = () => {
    if (signingOutRef.current) return;
    setLogoutModalOpen(false);
    setLogoutError(null);
  };

  const confirmLogout = async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    setLogoutError(null);
    try {
      await signOut();
      setLogoutModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Gagal keluar dari akun. Coba lagi.';
      setLogoutError(msg);
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  };

  const clearSearchCollapseTimer = () => {
    if (searchCollapseTimerRef.current !== null) {
      window.clearTimeout(searchCollapseTimerRef.current);
      searchCollapseTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (searchCollapseTimerRef.current !== null) {
        window.clearTimeout(searchCollapseTimerRef.current);
      }
    };
  }, []);

  const handleOpenSearch = () => {
    clearSearchCollapseTimer();
    setSearchClosing(false);
    setSearchOpen(true);
    // Fokus langsung pada frame klik untuk memicu keyboard Android.
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
  };

  const finishCloseSearch = (restoreFocus: boolean) => {
    clearSearchCollapseTimer();
    setSearchClosing(false);
    setSearchOpen(false);
    setSearchQuery('');
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        searchTriggerRef.current?.focus({ preventScroll: true });
      });
    }
  };

  const handleCloseSearch = (options?: { restoreFocus?: boolean }) => {
    const restoreFocus = options?.restoreFocus !== false;
    if (!searchOpen && !searchClosing) return;
    if (searchClosing) return;

    if (prefersReducedMotion()) {
      finishCloseSearch(restoreFocus);
      return;
    }

    setSearchClosing(true);
    clearSearchCollapseTimer();
    searchCollapseTimerRef.current = window.setTimeout(() => {
      searchCollapseTimerRef.current = null;
      finishCloseSearch(restoreFocus);
    }, TOPBAR_SEARCH_MORPH_MS);
  };

  const searchMounted = searchOpen || searchClosing;

  const unreadChatCount = isInstaller ? badgeCounts.chat : badgeCounts.livechat;
  const sidebarResetKey = `${sidebarOpen}`;

  const renderNavItem = (item: MenuItem, isSubmenu = false) => {
    const active = activeMenu.path === item.path;
    const Icon = item.icon;
    const badgeCount = getBadgeCountForMenu(user.role, item.id, badgeCounts);
    const showVerifDot = item.id === 'verifikasi' && badgeCount > 0;
    const heightClass = isSubmenu
      ? 'min-h-[44px] lg:min-h-[36px] px-2.5 sm:px-3 py-2'
      : 'min-h-[44px] lg:min-h-[38px] px-2.5 sm:px-3 py-2';
    return (
      <li key={item.id} className="overflow-visible">
        <SidebarNeonButton
          active={active}
          resetKey={sidebarResetKey}
          onClick={() => handleSelectMenu(item.path)}
          aria-current={active ? 'page' : undefined}
          className={`mj-sidebar-nav-btn w-full ${heightClass} text-left rounded-[11px] text-[12.5px] sm:text-[13px] flex items-center justify-between gap-2 cursor-pointer border ${
            active
              ? 'mj-sidebar-active font-semibold'
              : 'text-[#27334D] bg-transparent border-transparent font-medium'
          }`}
        >
          <span className="min-w-0 flex-1 flex items-center gap-2 sm:gap-2.5">
            <span className="relative inline-flex shrink-0 items-center justify-center">
              <Icon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <MenuNeonDot visible={showVerifDot} />
            </span>
            <span className={`mj-sidebar-label min-w-0 flex-1 ${item.id === 'assign' ? 'mj-sidebar-label-nowrap' : ''}`.trim()}>{item.label}</span>
          </span>
          <MenuBadge
            count={badgeCount}
            suffix={user.role === 'leader' && item.id === 'assign' ? 'WO' : undefined}
          />
        </SidebarNeonButton>
      </li>
    );
  };

  const renderSidebarEntries = () => (
    <ul className="space-y-1.5 overflow-visible">
      {sidebarEntries.map((entry) => {
        if (entry.kind === 'item') {
          return renderNavItem(entry.item);
        }
        const GroupIcon = entry.icon;
        const isOpen = Boolean(openGroups[entry.id]);
        const containsActive = entry.items.some((item) => item.path === activeMenu.path);
        const panelId = `sidebar-nav-group-${entry.id}`;
        return (
          <li key={entry.id} className="overflow-visible">
            <SidebarNeonButton
              resetKey={sidebarResetKey}
              onClick={() => toggleGroup(entry.id)}
              aria-expanded={isOpen}
              aria-controls={panelId}
              className={`mj-sidebar-nav-btn w-full min-h-[44px] lg:min-h-[38px] px-2.5 sm:px-3 py-2 text-left rounded-[11px] text-[12.5px] sm:text-[13px] flex items-center justify-between gap-2 cursor-pointer border ${
                containsActive && !isOpen
                  ? 'bg-primary-soft/85 text-primary font-semibold border-lilac-soft/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                  : 'text-ink bg-transparent border-transparent font-medium'
              }`}
            >
              <span className="min-w-0 flex-1 flex items-center gap-2 sm:gap-2.5">
                <GroupIcon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="mj-sidebar-label min-w-0 flex-1">{entry.label}</span>
              </span>
              <ChevronRight
                className={`mj-sidebar-accordion-chevron w-4 h-4 shrink-0 text-ink-secondary ${
                  isOpen ? 'rotate-90 text-primary' : ''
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
                <ul className="mj-sidebar-submenu-list mt-1.5 ml-3 pl-2.5 pr-0.5 py-1 border-l border-primary/20 space-y-1.5 overflow-visible">
                  {entry.items.map((subItem) => renderNavItem(subItem, true))}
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
          <FloatingTopBar innerClassName="px-0.5 sm:px-2 gap-1 sm:gap-2">
            <div className="min-w-0 flex items-center gap-1.5 sm:gap-2 flex-1 pl-0.5 sm:pl-1.5">
              <MoraJawsBrand
                variant="horizontal"
                size="header"
                tone="light"
                reflection={false}
                animated={false}
                hideTextOnXs
              />
              {!searchMounted ? (
                <>
                  <span className="hidden sm:inline text-[#C9B9FF]" aria-hidden="true">
                    /
                  </span>
                  <h1 className="font-display text-[15px] font-semibold text-[#27334D] truncate">
                    {activeMenu.label}
                  </h1>
                </>
              ) : (
                <>
                  <h1 className="hidden md:block font-display text-[15px] font-semibold text-[#27334D] truncate">
                    {activeMenu.label}
                  </h1>
                  <TopBarGlobalSearchInline
                    open={searchOpen}
                    closing={searchClosing}
                    onClose={handleCloseSearch}
                    onSelectOrder={setGlobalSelectedOrder}
                    query={searchQuery}
                    onQueryChange={setSearchQuery}
                    inputRef={searchInputRef}
                    triggerRef={searchTriggerRef}
                  />
                </>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 overflow-visible">
              {isPreviewMode && !searchMounted && (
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
              {!searchMounted && (
                <TopBarGlobalSearchTrigger
                  open={searchOpen}
                  onClick={handleOpenSearch}
                  triggerRef={searchTriggerRef}
                />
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
            </div>
          </FloatingTopBar>
        )}

        <main
          className={`${activeMenu.id !== 'livechat' && activeMenu.id !== 'peta' ? 'neu-page-canvas ' : ''}${
            isMobileFullscreen
              ? 'flex-1 min-w-0 w-full'
              : isWoDetailDesktop
                ? 'flex-1 min-w-0 w-full mx-auto px-3 sm:px-4 pt-3 pb-[calc(7.25rem+env(safe-area-inset-bottom,0px))]'
                : 'flex-1 min-w-0 w-full max-w-2xl mx-auto px-3 sm:px-4 py-4 pb-[calc(7.25rem+env(safe-area-inset-bottom,0px))]'
          }`}
        >
          {children}
        </main>

        {showInstallerBottomNav && (
          <InstallerFloatingGlassNav
            items={installerMenus}
            activePath={activeMenu.path}
            role={user.role}
            badgeCounts={badgeCounts}
            shortLabels={INSTALLER_SHORT_LABELS}
            onSelect={handleSelectMenu}
            measureRef={bottomNavRef}
          />
        )}

        <WorkOrderSidePanel
          order={globalSelectedOrder}
          onClose={() => setGlobalSelectedOrder(null)}
        />
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      data-sidebar-open={sidebarOpen ? 'true' : 'false'}
      className="mj-sidebar-shell mj-app-wallpaper"
    >
      {/* Universal True Push Sidebar (Desktop, Tablet & Android — Light/Dark Glassmorphism) */}
      <aside
        ref={railRef}
        data-open={sidebarOpen ? 'true' : 'false'}
        aria-hidden={!sidebarOpen}
        aria-label="Menu navigasi utama"
        inert={!sidebarOpen}
        className="mj-sidebar-rail ios-glass-surface mj-glass-sidebar flex flex-row sticky top-0 h-[100dvh] rounded-r-[24px] z-sticky-cell pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mj-sidebar-rail-inner">
          <div className="h-[64px] md:h-[68px] px-2.5 sm:px-3 border-b border-primary/14 flex items-center gap-2 sm:gap-2.5 shrink-0 bg-transparent overflow-hidden">
            <div className="flex-1 min-w-0 flex items-center overflow-hidden">
              <MoraJawsBrand
                variant="horizontal"
                size="sidebar"
                tone="light"
                reflection={false}
                animated={false}
                subtitle={ROLE_LABELS[user.role]}
              />
            </div>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Ciutkan sidebar"
              title="Ciutkan sidebar"
              className="mj-sidebar-collapse-btn shrink-0 cursor-pointer"
            >
              <ChevronsLeft className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <nav
            aria-label="Menu utama"
            className="mj-sidebar-nav flex-1 min-h-0 py-4 sm:py-5 px-2.5 sm:px-3.5 lg:px-4 bg-transparent"
          >
            {renderSidebarEntries()}
          </nav>

          <div className="px-2.5 sm:px-3.5 lg:px-4 py-2.5 border-t border-primary/14 shrink-0 bg-transparent">
            <SidebarNeonButton
              resetKey={sidebarResetKey}
              onClick={openLogoutModal}
              aria-label="Keluar"
              className="mj-sidebar-nav-btn w-full min-h-[44px] px-2.5 sm:px-3 py-2 text-left rounded-[11px] text-[12.5px] sm:text-[13px] flex items-center gap-2.5 cursor-pointer border border-transparent text-status-cancel font-medium"
            >
              <LogOut className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span className="mj-sidebar-label min-w-0 flex-1">Keluar</span>
            </SidebarNeonButton>
          </div>

          <div className="px-3 sm:px-4 py-3 border-t border-primary/14 font-code text-[11.5px] sm:text-[12px] font-medium text-ink-secondary tabular-nums shrink-0 bg-transparent flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
            <span className="truncate">{clockText}</span>
          </div>
        </div>
      </aside>

      {/* Main area — pushed horizontally in lockstep with Sidebar */}
      <div ref={mainRef} className="mj-app-main">
        <FloatingTopBar
          wrapperClassName="mj-app-topbar-wrap"
          className="mj-app-topbar-header"
          innerClassName="gap-1 sm:gap-2.5"
        >
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 overflow-visible">
            {!sidebarOpen && (
              <>
                <div className="hidden lg:block overflow-visible shrink-0">
                  <Tooltip label="Buka sidebar" placement="bottom" align="start">
                    <TopBarButton
                      onClick={() => setSidebarOpen(true)}
                      aria-label="Buka sidebar"
                      title="Buka sidebar"
                    >
                      <PanelLeftOpen className="w-[19px] h-[19px]" strokeWidth={1.85} />
                      <MenuNeonDot
                        visible={unreadChatCount > 0}
                        className="!top-1.5 !right-1.5"
                      />
                    </TopBarButton>
                  </Tooltip>
                </div>

                <div className="lg:hidden overflow-visible shrink-0">
                  <TopBarButton
                    onClick={() => setSidebarOpen(true)}
                    aria-label={unreadChatCount > 0 ? `Buka menu (${unreadChatCount} pesan belum dibaca)` : 'Buka menu'}
                    title="Buka menu"
                  >
                    <Menu className="w-[19px] h-[19px]" strokeWidth={1.85} />
                    <MenuNeonDot
                      visible={unreadChatCount > 0}
                      className="!top-1.5 !right-1.5"
                    />
                  </TopBarButton>
                </div>
              </>
            )}

            <h1
              className={`font-display text-[13.5px] sm:text-[15px] font-semibold text-[#27334D] truncate pl-0.5 tracking-[-0.01em] min-w-0 ${
                searchMounted ? 'hidden md:block shrink' : ''
              }`}
            >
              {activeMenu.label}
            </h1>

            {searchMounted && (
              <TopBarGlobalSearchInline
                open={searchOpen}
                closing={searchClosing}
                onClose={handleCloseSearch}
                onSelectOrder={setGlobalSelectedOrder}
                query={searchQuery}
                onQueryChange={setSearchQuery}
                inputRef={searchInputRef}
                triggerRef={searchTriggerRef}
              />
            )}
          </div>

          <div className="mj-app-topbar-actions flex items-center gap-1 sm:gap-2 shrink-0 overflow-visible">
            {isPreviewMode ? (
              !searchMounted && (
                <select
                  aria-label="Ganti peran pratinjau"
                  value={user.role}
                  onChange={(e) => {
                    switchPreviewRole(e.target.value as AppRole);
                    onNavigate('/');
                  }}
                  className="mj-app-topbar-preview-select min-h-[44px] px-2.5 text-[12px] font-medium bg-[#F8FAFF]/90 border border-[#C9B9FF]/60 rounded-[14px] text-[#27334D] max-w-[82px] sm:max-w-none shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              )
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/profil')}
                className={`${
                  searchMounted ? 'hidden xl:inline-flex' : 'hidden md:inline-flex'
                } items-center gap-2 text-[12.5px] font-medium text-ink-secondary hover:text-[#27334D] cursor-pointer h-[44px] px-2.5 rounded-[14px] hover:bg-[#EEF4FF]/75 transition-colors`}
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

            {!searchMounted && (
              <TopBarGlobalSearchTrigger
                open={searchOpen}
                onClick={handleOpenSearch}
                triggerRef={searchTriggerRef}
              />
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
          </div>
        </FloatingTopBar>

        <main
          className={`flex-1 min-w-0 w-full p-3 sm:p-4${
            activeMenu.id !== 'livechat' && activeMenu.id !== 'peta' ? ' neu-page-canvas' : ''
          }`}
        >
          {children}
        </main>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        submitting={signingOut}
        error={logoutError}
        onCancel={closeLogoutModal}
        onConfirm={() => void confirmLogout()}
      />

      <WorkOrderSidePanel
        order={globalSelectedOrder}
        onClose={() => setGlobalSelectedOrder(null)}
      />
    </div>
  );
}
