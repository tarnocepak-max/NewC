import { useEffect, useState, type ReactNode } from 'react';
import {
  Calendar,
  Camera,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  User,
  X,
} from 'lucide-react';
import { ROLE_LABELS, ROLE_MENUS } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { formatClockWIB } from '../lib/date';
import { NotificationBell } from './NotificationBell';
import type { AppRole, MenuItem } from '../types/app';

interface AppShellProps {
  activeMenu: MenuItem;
  onNavigate: (path: string) => void;
  onOpenWoChat?: (woId: string) => void;
  children: ReactNode;
}

const ALL_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

function InstallerBottomIcon({ id }: { id: string }) {
  if (id === 'dashboard') return <Home className="w-4 h-4" strokeWidth={1.75} />;
  if (id === 'tugas_saya') return <ClipboardList className="w-4 h-4" strokeWidth={1.75} />;
  if (id === 'absensi') return <Camera className="w-4 h-4" strokeWidth={1.75} />;
  if (id === 'jadwal') return <Calendar className="w-4 h-4" strokeWidth={1.75} />;
  if (id === 'whatsapp') return <Phone className="w-4 h-4" strokeWidth={1.75} />;
  return <MessageSquare className="w-4 h-4" strokeWidth={1.75} />;
}

const INSTALLER_SHORT_LABELS: Record<string, string> = {
  dashboard: 'Beranda',
  tugas_saya: 'Tugas',
  absensi: 'Absensi',
  jadwal: 'Jadwal',
  whatsapp: 'WA',
  livechat: 'Chat',
};

export function AppShell({ activeMenu, onNavigate, onOpenWoChat, children }: AppShellProps) {
  const { user, signOut, isPreviewMode, switchPreviewRole } = useAuth();
  const { settings } = useSettings();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clockText, setClockText] = useState(() => formatClockWIB());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatClockWIB());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (!user) return null;

  const isInstaller = user.role === 'installer';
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
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="sticky top-0 z-30 h-12 bg-white border-b border-border px-4 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-display text-[14px] font-semibold text-primary whitespace-nowrap shrink-0">
              MoraJaws
            </span>
            <span className="text-border" aria-hidden="true">
              /
            </span>
            <h1 className="font-display text-[14px] font-medium text-ink truncate">
              {activeMenu.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isPreviewMode && (
              <select
                aria-label="Ganti peran pratinjau"
                value={user.role}
                onChange={(e) => {
                  switchPreviewRole(e.target.value as AppRole);
                  onNavigate('/');
                }}
                className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            )}
            <NotificationBell onNavigate={onNavigate} onOpenWoChat={onOpenWoChat} />
            <button
              type="button"
              onClick={() => onNavigate('/profil')}
              aria-label="Profil Saya"
              className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <User className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Profil</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Keluar"
              className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-4 pb-20">{children}</main>

        <nav
          aria-label="Navigasi bawah installer"
          className="fixed bottom-0 left-0 right-0 z-30 h-14 bg-white border-t border-border grid grid-cols-6"
        >
          {menus.map((item) => {
            const active = activeMenu.path === item.path;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectMenu(item.path)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-primary font-bold border-t-2 border-primary'
                    : 'text-ink-secondary hover:text-ink border-t-2 border-transparent'
                }`}
              >
                <InstallerBottomIcon id={item.id} />
                <span>{INSTALLER_SHORT_LABELS[item.id] ?? item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-border ${
          sidebarOpen ? 'w-[220px]' : 'w-0 overflow-hidden border-r-0'
        }`}
      >
        <div className="h-12 px-4 border-b border-border flex items-center justify-between shrink-0">
          <span className="font-display text-[15px] font-semibold text-primary whitespace-nowrap">
            MoraJaws
          </span>
          <span className="text-[12px] text-ink-secondary whitespace-nowrap">
            {ROLE_LABELS[user.role]}
          </span>
        </div>

        <nav aria-label="Menu utama" className="flex-1 overflow-y-auto py-2 px-2">
          <ul className="space-y-0.5">
            {menus.map((item) => {
              const active = activeMenu.path === item.path;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectMenu(item.path)}
                    className={`w-full text-left px-3 py-1.5 rounded-[6px] text-[13px] whitespace-nowrap truncate cursor-pointer border ${
                      active
                        ? 'bg-primary text-white font-bold border-primary'
                        : 'text-ink hover:bg-hover border-transparent'
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="px-4 py-2.5 border-t border-border text-[12px] text-ink-secondary tabular-nums shrink-0">
          {clockText}
        </div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[240px] max-w-[80vw] bg-white border-r border-border flex flex-col h-full">
            <div className="h-12 px-4 border-b border-border flex items-center justify-between shrink-0">
              <span className="font-display text-[14px] font-semibold text-primary">
                MoraJaws · {ROLE_LABELS[user.role]}
              </span>
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-ink-secondary hover:text-ink rounded-[6px] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <nav aria-label="Menu mobile" className="flex-1 overflow-y-auto py-2 px-2">
              <ul className="space-y-0.5">
                {menus.map((item) => {
                  const active = activeMenu.path === item.path;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectMenu(item.path)}
                        className={`w-full text-left px-3 py-2 rounded-[6px] text-[13px] whitespace-nowrap truncate cursor-pointer border ${
                          active
                            ? 'bg-primary text-white font-bold border-primary'
                            : 'text-ink hover:bg-hover border-transparent'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-12 bg-white border-b border-border px-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 border border-border bg-white hover:bg-hover rounded-[6px] text-ink shrink-0 cursor-pointer"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 border border-border bg-white hover:bg-hover rounded-[6px] text-ink shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>

            <h1 className="font-display text-[15px] font-semibold text-ink truncate">
              {activeMenu.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isPreviewMode ? (
              <select
                aria-label="Ganti peran pratinjau"
                value={user.role}
                onChange={(e) => {
                  switchPreviewRole(e.target.value as AppRole);
                  onNavigate('/');
                }}
                className="h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    Pratinjau: {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/profil')}
                className="hidden sm:inline-flex items-center gap-2 text-[13px] text-ink-secondary hover:text-ink cursor-pointer"
              >
                <span className="truncate max-w-[200px]">{user.email}</span>
                <span className="text-border" aria-hidden="true">
                  ·
                </span>
                <span className="text-ink font-bold whitespace-nowrap">
                  {ROLE_LABELS[user.role]}
                </span>
              </button>
            )}

            <NotificationBell onNavigate={onNavigate} onOpenWoChat={onOpenWoChat} />

            <button
              type="button"
              onClick={() => onNavigate('/profil')}
              className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <User className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden md:inline">Profil Saya</span>
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-4">{children}</main>
      </div>
    </div>
  );
}
