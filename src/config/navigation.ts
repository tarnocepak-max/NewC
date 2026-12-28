import {
  Activity,
  AlarmClock,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  CircleUser,
  ClipboardCheck,
  ClipboardList,
  Database,
  DatabaseBackup,
  FileText,
  Gauge,
  GitFork,
  HardHat,
  LayoutDashboard,
  LogIn,
  Map as MapIcon,
  MessageSquare,
  Phone,
  RefreshCw,
  ScrollText,
  Settings,
  Ticket,
  Timer,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react';
import type {
  AppRole,
  MenuGroupId,
  MenuItem,
  MenuPreferenceItem,
  RoleSidebarEntry,
} from '../types/app';

export const ROLE_LABELS: Record<AppRole, string> = {
  superadmin: 'Superadmin',
  dispatch: 'Dispatch',
  leader: 'Leader',
  installer: 'Installer',
};

export type MenuSlotId = MenuGroupId | 'top' | 'bottom';

export interface RoleMenuSlot {
  id: MenuSlotId;
  label: string;
  isAccordion: boolean;
  itemIds: string[];
}

const ALL_MENUS: Record<string, MenuItem> = {
  dashboard: {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    description: 'Ringkasan angka operasional hari ini dan daftar tiket terbaru.',
    icon: LayoutDashboard,
    implementedInStage1: true,
  },
  tiket_wo: {
    id: 'tiket_wo',
    label: 'Tiket WO',
    path: '/tiket-wo',
    description: 'Daftar lengkap Work Order FTTH dengan filter, pilih kolom, paginasi, dan export Excel.',
    icon: Ticket,
    implementedInStage1: true,
  },
  livechat: {
    id: 'livechat',
    label: 'LiveChat',
    path: '/livechat',
    description: 'Komunikasi operasional real-time melalui Supabase Realtime.',
    icon: MessageSquare,
    implementedInStage1: true,
  },
  overdue: {
    id: 'overdue',
    label: 'Overdue',
    path: '/overdue',
    description: 'Antrian Work Order yang melewati batas waktu jadwal dan SLA.',
    icon: AlarmClock,
  },
  verifikasi: {
    id: 'verifikasi',
    label: 'Verifikasi',
    path: '/verifikasi',
    description: 'Pemeriksaan hasil pekerjaan lapangan, lampiran foto, peta bukti, dan checklist QC.',
    icon: ClipboardCheck,
    implementedInStage1: true,
  },
  assign: {
    id: 'assign',
    label: 'Assign',
    path: '/assign',
    description: 'Penugasan Work Order baru kepada kontraktor dan installer.',
    icon: UserPlus,
    implementedInStage1: true,
  },
  reassign: {
    id: 'reassign',
    label: 'Reassign',
    path: '/reassign',
    description: 'Pemindahan penugasan Work Order antar installer atau kontraktor.',
    icon: UserCog,
    implementedInStage1: true,
  },
  import: {
    id: 'import',
    label: 'Import',
    path: '/import',
    description: 'Impor data Work Order dari berkas Excel atau tempel teks tabel ke database.',
    icon: Upload,
    implementedInStage1: true,
  },
  kelola_staff: {
    id: 'kelola_staff',
    label: 'Kelola Staff',
    path: '/kelola-staff',
    description: 'Buat akun, atur peran, kontraktor, kuota, status aktif, reset password, dan leader_scopes.',
    icon: Users,
    implementedInStage1: true,
  },
  profil: {
    id: 'profil',
    label: 'Profil Saya',
    path: '/profil',
    description: 'Informasi akun operasional dan ganti kata sandi.',
    icon: CircleUser,
    implementedInStage1: true,
  },
  form_sameday: {
    id: 'form_sameday',
    label: 'Form Sameday',
    path: '/form-sameday',
    description: 'Input cepat tiket instalasi prioritas sameday.',
    icon: CalendarPlus,
  },
  kontraktor_basecamp: {
    id: 'kontraktor_basecamp',
    label: 'Kontraktor & Basecamp',
    path: '/kontraktor-basecamp',
    description: 'Data mitra kontraktor dan lokasi basecamp operasional.',
    icon: Building2,
    implementedInStage1: true,
  },
  basecamp: {
    id: 'basecamp',
    label: 'Basecamp',
    path: '/basecamp',
    description: 'Daftar titik basecamp dan cakupan area.',
    icon: Warehouse,
    implementedInStage1: true,
  },
  peta: {
    id: 'peta',
    label: 'Peta',
    path: '/peta',
    description: 'Sebaran koordinat installer terakhir, lokasi foto bukti, dan basecamp menggunakan OpenStreetMap / Leaflet.',
    icon: MapIcon,
    implementedInStage1: true,
  },
  installer: {
    id: 'installer',
    label: 'Management Installer',
    path: '/installer',
    description: 'Pendaftaran, pengelolaan akun (khusus leader), status aktif, absensi, dan kuota teknisi lapangan.',
    icon: HardHat,
    implementedInStage1: true,
  },
  kuota: {
    id: 'kuota',
    label: 'Kuota',
    path: '/kuota',
    description: 'Pengaturan kapasitas harian per area, kontraktor, dan installer.',
    icon: Gauge,
    implementedInStage1: true,
  },
  jadwal: {
    id: 'jadwal',
    label: 'Jadwal',
    path: '/jadwal',
    description: 'Kalender roster, pengajuan cuti, approval leader/superadmin, dan pratinjau jadwal otomatis (settings.roster).',
    icon: CalendarDays,
    implementedInStage1: true,
  },
  progress: {
    id: 'progress',
    label: 'Monitoring & Rekap',
    path: '/progress',
    description: 'Monitoring progres harian, kehadiran, GPS online, dan rekap performa installer.',
    icon: Activity,
    implementedInStage1: true,
  },
  laporan: {
    id: 'laporan',
    label: 'Laporan',
    path: '/laporan',
    description: 'Laporan WO, Dispatch, Rekap Kontraktor/Area, dan Riwayat Progress per WO dengan export Excel.',
    icon: FileText,
    implementedInStage1: true,
  },
  sla: {
    id: 'sla',
    label: 'SLA',
    path: '/sla',
    description: 'Umur Work Order terhadap settings.sla_hours dari pukul 00.00 WIB appointment_date per kontraktor.',
    icon: Timer,
    implementedInStage1: true,
  },
  database: {
    id: 'database',
    label: 'Database',
    path: '/database',
    description: 'Ringkasan tabel, hapus/pulihkan WO (set_wo_deleted), cek kualitas data, dan backup export.',
    icon: Database,
    implementedInStage1: true,
  },
  sinkronisasi: {
    id: 'sinkronisasi',
    label: 'Sinkronisasi',
    path: '/sinkronisasi',
    description: 'Status koneksi Supabase, Realtime, staff online, dan antrean sinkronisasi offline.',
    icon: RefreshCw,
    implementedInStage1: true,
  },
  audit_data_backup: {
    id: 'audit_data_backup',
    label: 'Audit Data & Backup',
    path: '/audit-data-backup',
    description: 'Pemeriksaan kualitas data (duplikat, telepon tidak valid, kontraktor tanpa leader) dan backup JSON/Excel.',
    icon: DatabaseBackup,
    implementedInStage1: true,
  },
  hapus_data: {
    id: 'hapus_data',
    label: 'Hapus Data',
    path: '/hapus-data',
    description: 'Hapus sementara dan pulihkan Work Order terkontrol via set_wo_deleted.',
    icon: Trash2,
    implementedInStage1: true,
  },
  pengaturan: {
    id: 'pengaturan',
    label: 'Pengaturan',
    path: '/pengaturan',
    description: 'Droplist alasan/remarks, kuota, SLA, template WA, email Resend, menu/kolom per peran, suara, sesi, dan kesehatan sistem.',
    icon: Settings,
    implementedInStage1: true,
  },
  audit_log: {
    id: 'audit_log',
    label: 'Audit Log',
    path: '/audit-log',
    description: 'Riwayat perubahan data dan aksi penting pengguna.',
    icon: ScrollText,
    implementedInStage1: true,
  },
  arsitektur: {
    id: 'arsitektur',
    label: 'Arsitektur Sistem',
    path: '/arsitektur',
    description: 'Peta interaktif lapisan dan alur komponen MoraJaws (khusus superadmin).',
    icon: GitFork,
    implementedInStage1: true,
  },
  login_log: {
    id: 'login_log',
    label: 'Login Log',
    path: '/login-log',
    description: 'Riwayat aktivitas masuk, keluar, keluar semua perangkat, dan force logout.',
    icon: LogIn,
    implementedInStage1: true,
  },
  tugas_saya: {
    id: 'tugas_saya',
    label: 'Tugas Saya',
    path: '/tugas-saya',
    description: 'Daftar Work Order yang ditugaskan kepada Anda hari ini.',
    icon: ClipboardList,
    implementedInStage1: true,
  },
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp',
    path: '/whatsapp',
    description: 'Template WhatsApp (settings.wa_templates), tautan wa.me, dan pencatatan audit_logs.',
    icon: Phone,
    implementedInStage1: true,
  },
};

const ROLE_LABEL_OVERRIDES: Partial<Record<AppRole, Record<string, string>>> = {
  leader: {
    peta: 'Geo Monitoring',
  },
};

function getMenuForRole(role: AppRole, id: string): MenuItem {
  const base = ALL_MENUS[id];
  const overrideLabel = ROLE_LABEL_OVERRIDES[role]?.[id];
  if (!overrideLabel) return base;
  return { ...base, label: overrideLabel };
}

export const SUPERADMIN_MANAGEMENT_VENDOR_IDS = [
  'kontraktor_basecamp',
  'progress',
  'assign',
  'reassign',
  'peta',
  'installer',
  'kuota',
  'sla',
];

export const SUPERADMIN_DATA_SYSTEM_IDS = [
  'database',
  'sinkronisasi',
  'audit_data_backup',
  'audit_log',
  'login_log',
  'arsitektur',
  'hapus_data',
];

export const ROLE_SIDEBAR_STRUCTURE: Record<AppRole, RoleSidebarEntry[]> = {
  superadmin: [
    { kind: 'item', id: 'dashboard' },
    { kind: 'item', id: 'verifikasi' },
    { kind: 'item', id: 'tiket_wo' },
    { kind: 'item', id: 'laporan' },
    { kind: 'item', id: 'livechat' },
    { kind: 'item', id: 'overdue' },
    { kind: 'item', id: 'whatsapp' },
    { kind: 'item', id: 'import' },
    { kind: 'item', id: 'kelola_staff' },
    { kind: 'item', id: 'jadwal' },
    {
      kind: 'group',
      group: {
        id: 'management_vendor',
        label: 'Management Vendor',
        icon: Briefcase,
        itemIds: SUPERADMIN_MANAGEMENT_VENDOR_IDS,
      },
    },
    {
      kind: 'group',
      group: {
        id: 'data_system',
        label: 'Data System',
        icon: Database,
        itemIds: SUPERADMIN_DATA_SYSTEM_IDS,
      },
    },
    { kind: 'item', id: 'pengaturan' },
  ],
  dispatch: [
    { kind: 'item', id: 'dashboard' },
    { kind: 'item', id: 'tiket_wo' },
    { kind: 'item', id: 'livechat' },
    { kind: 'item', id: 'whatsapp' },
    { kind: 'item', id: 'overdue' },
    { kind: 'item', id: 'verifikasi' },
    { kind: 'item', id: 'form_sameday' },
    { kind: 'item', id: 'sla' },
    { kind: 'item', id: 'pengaturan' },
  ],
  leader: [
    { kind: 'item', id: 'dashboard' },
    { kind: 'item', id: 'progress' },
    { kind: 'item', id: 'assign' },
    { kind: 'item', id: 'reassign' },
    { kind: 'item', id: 'laporan' },
    { kind: 'item', id: 'livechat' },
    { kind: 'item', id: 'peta' },
    { kind: 'item', id: 'installer' },
    { kind: 'item', id: 'jadwal' },
    { kind: 'item', id: 'basecamp' },
    { kind: 'item', id: 'sla' },
  ],
  installer: [
    { kind: 'item', id: 'dashboard' },
    { kind: 'item', id: 'tugas_saya' },
    { kind: 'item', id: 'jadwal' },
    { kind: 'item', id: 'whatsapp' },
    { kind: 'item', id: 'livechat' },
  ],
};

function buildRoleMenus(role: AppRole): MenuItem[] {
  const result: MenuItem[] = [];
  for (const entry of ROLE_SIDEBAR_STRUCTURE[role]) {
    if (entry.kind === 'item') {
      result.push(getMenuForRole(role, entry.id));
    } else {
      for (const id of entry.group.itemIds) {
        result.push(getMenuForRole(role, id));
      }
    }
  }
  return result;
}

export const ROLE_MENUS: Record<AppRole, MenuItem[]> = {
  superadmin: buildRoleMenus('superadmin'),
  dispatch: buildRoleMenus('dispatch'),
  leader: buildRoleMenus('leader'),
  installer: buildRoleMenus('installer'),
};

export const ROLE_MENU_SLOTS: Record<AppRole, RoleMenuSlot[]> = {
  superadmin: [
    {
      id: 'top',
      label: 'Menu Utama',
      isAccordion: false,
      itemIds: [
        'dashboard',
        'verifikasi',
        'tiket_wo',
        'laporan',
        'livechat',
        'overdue',
        'whatsapp',
        'import',
        'kelola_staff',
        'jadwal',
      ],
    },
    {
      id: 'management_vendor',
      label: 'Management Vendor',
      isAccordion: true,
      itemIds: SUPERADMIN_MANAGEMENT_VENDOR_IDS,
    },
    {
      id: 'data_system',
      label: 'Data System',
      isAccordion: true,
      itemIds: SUPERADMIN_DATA_SYSTEM_IDS,
    },
    {
      id: 'bottom',
      label: 'Menu Bawah',
      isAccordion: false,
      itemIds: ['pengaturan'],
    },
  ],
  dispatch: [
    {
      id: 'top',
      label: 'Menu Utama',
      isAccordion: false,
      itemIds: ROLE_MENUS.dispatch.map((m) => m.id),
    },
  ],
  leader: [
    {
      id: 'top',
      label: 'Menu Utama',
      isAccordion: false,
      itemIds: ROLE_MENUS.leader.map((m) => m.id),
    },
  ],
  installer: [
    {
      id: 'top',
      label: 'Navigasi Bawah',
      isAccordion: false,
      itemIds: ROLE_MENUS.installer.map((m) => m.id),
    },
  ],
};

export function getSlotIdForMenu(role: AppRole, menuId: string): MenuSlotId {
  for (const slot of ROLE_MENU_SLOTS[role]) {
    if (slot.itemIds.includes(menuId)) return slot.id;
  }
  return 'top';
}

export function getGroupIdForMenu(role: AppRole, menuId: string): MenuGroupId | null {
  for (const entry of ROLE_SIDEBAR_STRUCTURE[role]) {
    if (entry.kind === 'group' && entry.group.itemIds.includes(menuId)) {
      return entry.group.id;
    }
  }
  return null;
}

export type ResolvedSidebarEntry =
  | { kind: 'item'; item: MenuItem }
  | { kind: 'group'; id: MenuGroupId; label: string; icon: MenuItem['icon']; items: MenuItem[] };

function mergeSlotPreferences(
  role: AppRole,
  defaultIds: string[],
  slotId: MenuSlotId,
  savedPrefs: MenuPreferenceItem[] | undefined,
): MenuPreferenceItem[] {
  const allowedSet = new Set(defaultIds);
  const savedMap = new Map<string, MenuPreferenceItem>();
  const savedValidIds: string[] = [];

  if (savedPrefs?.length) {
    for (const pref of savedPrefs) {
      if (!pref || typeof pref.id !== 'string') continue;
      if (!allowedSet.has(pref.id) || savedMap.has(pref.id)) continue;
      savedMap.set(pref.id, pref);
      savedValidIds.push(pref.id);
    }
  }

  const orderedIds = [...savedValidIds];
  for (let defaultIdx = 0; defaultIdx < defaultIds.length; defaultIdx++) {
    const id = defaultIds[defaultIdx];
    if (savedMap.has(id)) continue;
    const insertAt = Math.min(defaultIdx, orderedIds.length);
    orderedIds.splice(insertAt, 0, id);
  }

  return orderedIds.map((id) => {
    const saved = savedMap.get(id);
    const keepVisible =
      (saved ? saved.visible !== false : true) ||
      (role === 'superadmin' && id === 'pengaturan');
    return {
      id,
      visible: keepVisible,
      groupId: slotId,
    };
  });
}

export function buildOrderedMenuPrefsForRole(
  role: AppRole,
  savedPrefs: MenuPreferenceItem[] | undefined,
): MenuPreferenceItem[] {
  const slots = ROLE_MENU_SLOTS[role];
  const merged: MenuPreferenceItem[] = [];
  for (const slot of slots) {
    const slotItems = mergeSlotPreferences(role, slot.itemIds, slot.id, savedPrefs);
    merged.push(...slotItems);
  }
  if (!merged.some((item) => item.visible) && merged.length > 0) {
    merged[0] = { ...merged[0], visible: true };
  }
  return merged;
}

export function resolveSidebarEntries(
  role: AppRole,
  savedPrefs: MenuPreferenceItem[] | undefined,
): ResolvedSidebarEntry[] {
  const mergedPrefs = buildOrderedMenuPrefsForRole(role, savedPrefs);
  const visibleBySlot = new Map<MenuSlotId, MenuItem[]>();

  for (const slot of ROLE_MENU_SLOTS[role]) {
    visibleBySlot.set(slot.id, []);
  }

  for (const pref of mergedPrefs) {
    if (!pref.visible) continue;
    const slotId = getSlotIdForMenu(role, pref.id);
    const bucket = visibleBySlot.get(slotId);
    if (!bucket) continue;
    bucket.push(getMenuForRole(role, pref.id));
  }

  const entries: ResolvedSidebarEntry[] = [];
  for (const slot of ROLE_MENU_SLOTS[role]) {
    const items = visibleBySlot.get(slot.id) ?? [];
    if (items.length === 0) continue;

    if (!slot.isAccordion) {
      for (const item of items) {
        entries.push({ kind: 'item', item });
      }
      continue;
    }

    const structureMatch = ROLE_SIDEBAR_STRUCTURE[role].find(
      (entry) => entry.kind === 'group' && entry.group.id === slot.id,
    );
    if (!structureMatch || structureMatch.kind !== 'group') continue;

    entries.push({
      kind: 'group',
      id: structureMatch.group.id,
      label: structureMatch.group.label,
      icon: structureMatch.group.icon,
      items,
    });
  }

  return entries;
}

export function resolveFlatMenus(
  role: AppRole,
  savedPrefs: MenuPreferenceItem[] | undefined,
): MenuItem[] {
  const entries = resolveSidebarEntries(role, savedPrefs);
  const result: MenuItem[] = [];
  for (const entry of entries) {
    if (entry.kind === 'item') {
      result.push(entry.item);
    } else {
      result.push(...entry.items);
    }
  }
  return result.length > 0 ? result : ROLE_MENUS[role];
}

export function normalizePathname(path: string): string {
  const clean = path.split('?')[0].split('#')[0] || '/';
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean;
}

export function matchMenuByPath(role: AppRole, path: string): MenuItem | null {
  const cleanPath = normalizePathname(path);
  if (cleanPath === '/profil') {
    return ALL_MENUS.profil;
  }
  const menus = ROLE_MENUS[role];
  return menus.find((item) => item.path === cleanPath) ?? null;
}

export function canRoleAccessPath(role: AppRole, path: string): boolean {
  return matchMenuByPath(role, path) !== null;
}

export function findMenuByPath(role: AppRole, path: string): MenuItem {
  return matchMenuByPath(role, path) ?? ROLE_MENUS[role][0];
}
