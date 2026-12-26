import { buildOrderedMenuPrefsForRole } from '../config/navigation';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { DEFAULT_QUOTA_FALLBACK, DEFAULT_SLA_HOURS_FALLBACK } from './leaderOps';
import { DEFAULT_SOUND_SETTINGS } from './sound';
import { normalizeWaTemplates } from './whatsapp';
import type {
  AppRole,
  ColumnPreferenceItem,
  DroplistItem,
  EmailNotifySettings,
  FullAppSettings,
  ManagedWaTemplate,
  MenuPreferenceItem,
  NotificationSoundSettings,
  ReportResultType,
  RoleColumnConfigMap,
  RoleMenuConfigMap,
  SystemHealthSnapshot,
  TableSummaryItem,
  VersionedRoleMenuConfig,
  WorkOrderColumnKey,
} from '../types/app';

export const MENU_CONFIG_V2_KEY = 'menu_config_v2';
export const MENU_CONFIG_VERSION = 2 as const;
export const ALL_APP_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

export interface WorkOrderColumnMeta {
  key: WorkOrderColumnKey;
  label: string;
  defaultVisible: boolean;
}

export const DEFAULT_WO_COLUMNS: WorkOrderColumnMeta[] = [
  { key: 'ticketCode', label: 'WO Number', defaultVisible: true },
  { key: 'customerName', label: 'Pelanggan', defaultVisible: true },
  { key: 'phone1', label: 'Telepon', defaultVisible: false },
  { key: 'address', label: 'Alamat', defaultVisible: true },
  { key: 'area', label: 'Area', defaultVisible: true },
  { key: 'slotTime', label: 'Slot', defaultVisible: true },
  { key: 'source', label: 'Sumber', defaultVisible: false },
  { key: 'serviceType', label: 'Kategori', defaultVisible: false },
  { key: 'contractor', label: 'Kontraktor', defaultVisible: true },
  { key: 'installer', label: 'Installer', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'scheduledAt', label: 'Jadwal (WIB)', defaultVisible: true },
  { key: 'overdueDays', label: 'Lama Overdue', defaultVisible: false },
  { key: 'updatedAt', label: 'Diperbarui (WIB)', defaultVisible: false },
];

export const DEFAULT_EMAIL_NOTIFY_SETTINGS: EmailNotifySettings = {
  enabled: false,
  onAssign: true,
  onRevision: true,
  replyTo: '',
};

export function buildDefaultMenuConfig(): RoleMenuConfigMap {
  return {
    superadmin: buildOrderedMenuPrefsForRole('superadmin', undefined),
    dispatch: buildOrderedMenuPrefsForRole('dispatch', undefined),
    leader: buildOrderedMenuPrefsForRole('leader', undefined),
    installer: buildOrderedMenuPrefsForRole('installer', undefined),
  };
}

export function buildDefaultColumnConfig(): RoleColumnConfigMap {
  const base = (): ColumnPreferenceItem[] =>
    DEFAULT_WO_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }));
  return {
    superadmin: base(),
    dispatch: base(),
    leader: base(),
    installer: base(),
  };
}

export function normalizeMenuConfig(raw: unknown): RoleMenuConfigMap {
  const defaults = buildDefaultMenuConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  // Hanya menerima payload konfigurasi versi 2 agar menu_config lama tidak pernah menimpa struktur baru.
  if (obj.version !== MENU_CONFIG_VERSION || !obj.roles || typeof obj.roles !== 'object' || Array.isArray(obj.roles)) {
    return defaults;
  }
  const rolesObj = obj.roles as Record<string, unknown>;
  const result: RoleMenuConfigMap = { ...defaults };

  for (const role of ALL_APP_ROLES) {
    const saved = rolesObj[role];
    if (!Array.isArray(saved)) continue;
    const sanitized: MenuPreferenceItem[] = [];
    for (const item of saved) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as { id?: unknown; visible?: unknown };
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (!id) continue;
      sanitized.push({ id, visible: entry.visible !== false });
    }
    result[role] = buildOrderedMenuPrefsForRole(role, sanitized);
  }

  return result;
}

export function serializeMenuConfigV2(menuConfig: RoleMenuConfigMap): VersionedRoleMenuConfig {
  return {
    version: MENU_CONFIG_VERSION,
    roles: {
      superadmin: buildOrderedMenuPrefsForRole('superadmin', menuConfig.superadmin),
      dispatch: buildOrderedMenuPrefsForRole('dispatch', menuConfig.dispatch),
      leader: buildOrderedMenuPrefsForRole('leader', menuConfig.leader),
      installer: buildOrderedMenuPrefsForRole('installer', menuConfig.installer),
    },
  };
}

export function normalizeColumnConfig(raw: unknown): RoleColumnConfigMap {
  const defaults = buildDefaultColumnConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  const validKeys = new Set<WorkOrderColumnKey>(DEFAULT_WO_COLUMNS.map((c) => c.key));
  const result: RoleColumnConfigMap = { ...defaults };

  for (const role of ALL_APP_ROLES) {
    const saved = obj[role];
    if (!Array.isArray(saved)) continue;

    const merged: ColumnPreferenceItem[] = [];
    const seen = new Set<WorkOrderColumnKey>();
    for (const item of saved) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as { key?: unknown; visible?: unknown };
      const key = typeof entry.key === 'string' ? (entry.key.trim() as WorkOrderColumnKey) : null;
      if (!key || !validKeys.has(key) || seen.has(key)) continue;
      seen.add(key);
      merged.push({ key, visible: entry.visible !== false });
    }
    for (const def of DEFAULT_WO_COLUMNS) {
      if (!seen.has(def.key)) {
        merged.push({ key: def.key, visible: def.defaultVisible });
      }
    }
    if (!merged.some((c) => c.visible) && merged.length > 0) {
      merged[0] = { ...merged[0], visible: true };
    }
    result[role] = merged;
  }

  return result;
}

export function normalizeEmailNotifySettings(raw: unknown): EmailNotifySettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_EMAIL_NOTIFY_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled: obj.enabled === true,
    onAssign: obj.onAssign !== false,
    onRevision: obj.onRevision !== false,
    replyTo: typeof obj.replyTo === 'string' ? obj.replyTo.trim() : '',
  };
}

export function normalizeSoundSettings(raw: unknown): NotificationSoundSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SOUND_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const presetRaw = typeof obj.preset === 'string' ? obj.preset.trim() : '';
  const preset =
    presetRaw === 'jelas' || presetRaw === 'lembut' || presetRaw === 'ringkas'
      ? presetRaw
      : DEFAULT_SOUND_SETTINGS.preset;
  const volNum =
    typeof obj.volume === 'number' && Number.isFinite(obj.volume)
      ? obj.volume
      : DEFAULT_SOUND_SETTINGS.volume;
  return {
    enabled: obj.enabled !== false,
    preset,
    volume: Math.max(0, Math.min(100, Math.round(volNum))),
  };
}

function parseIntOrFallback(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    return Math.round(Number(raw));
  }
  return fallback;
}

export function buildDefaultFullSettings(): FullAppSettings {
  return {
    defaultQuota: DEFAULT_QUOTA_FALLBACK,
    slaHours: DEFAULT_SLA_HOURS_FALLBACK,
    waTemplates: [],
    menuConfig: buildDefaultMenuConfig(),
    columnConfig: buildDefaultColumnConfig(),
    emailNotify: { ...DEFAULT_EMAIL_NOTIFY_SETTINGS },
    notificationSound: { ...DEFAULT_SOUND_SETTINGS },
  };
}

export async function recordClientAuditLog(
  userId: string | null | undefined,
  action: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (!isSupabaseConfigured || !userId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    const { error } = await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
      user_id: userId,
      action,
      ...(metadata ? { metadata } : {}),
    });
    if (error) {
      await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
        action,
        ...(metadata ? { metadata } : {}),
      });
    }
  } catch {
    // Jangan ganggu alur utama jika audit_logs sementara menolak kolom tambahan
  }
}

export async function fetchFullAppSettings(): Promise<{
  settings: FullAppSettings;
  error: string | null;
}> {
  const settings = buildDefaultFullSettings();
  if (!isSupabaseConfigured) {
    return { settings, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { settings, error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .select('key, value');

  if (error) {
    return { settings, error: error.message };
  }

  for (const row of (data ?? []) as Array<{ key?: string; value?: unknown }>) {
    switch (row.key) {
      case 'default_quota':
        settings.defaultQuota = Math.max(0, parseIntOrFallback(row.value, DEFAULT_QUOTA_FALLBACK));
        break;
      case 'sla_hours':
        settings.slaHours = Math.max(1, parseIntOrFallback(row.value, DEFAULT_SLA_HOURS_FALLBACK));
        break;
      case 'wa_templates':
        if (Array.isArray(row.value)) {
          settings.waTemplates = normalizeWaTemplates(row.value as Array<string | Record<string, unknown>>);
        }
        break;
      case MENU_CONFIG_V2_KEY:
        settings.menuConfig = normalizeMenuConfig(row.value);
        break;
      case 'menu_config':
        // Konfigurasi versi lama sengaja dibiarkan di database dan diabaikan oleh aplikasi.
        break;
      case 'column_config':
        settings.columnConfig = normalizeColumnConfig(row.value);
        break;
      case 'email_notify':
        settings.emailNotify = normalizeEmailNotifySettings(row.value);
        break;
      case 'notification_sound':
        settings.notificationSound = normalizeSoundSettings(row.value);
        break;
      default:
        break;
    }
  }

  return { settings, error: null };
}

export async function upsertSettingValue(
  key: string,
  value: unknown,
  actorUserId?: string | null,
  auditAction = 'update_setting',
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .upsert({ key, value }, { onConflict: 'key' });

  if (error) return { ok: false, error: error.message };

  await recordClientAuditLog(actorUserId, auditAction, { key });
  return { ok: true, error: null };
}

export async function saveWaTemplatesSetting(
  templates: ManagedWaTemplate[],
  actorUserId?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  const clean = templates.map((t) => ({
    id: t.id,
    name: t.name.trim(),
    body: t.body,
    active: t.active,
  }));
  return upsertSettingValue('wa_templates', clean, actorUserId, 'update_wa_templates');
}

// ---------- Droplists CRUD ----------

export async function fetchAllDroplists(): Promise<{
  items: DroplistItem[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { items: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { items: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.droplistsTable)
    .select('*')
    .order('result', { ascending: true })
    .order('reason', { ascending: true });

  if (error) return { items: [], error: error.message };

  const items: DroplistItem[] = ((data ?? []) as Array<Record<string, unknown>>).map((row, idx) => ({
    id: String(row.id ?? `drop-${idx}`),
    result: String(row.result ?? 'pending'),
    reason: String(row.reason ?? ''),
    remark: String(row.remark ?? ''),
    active: row.active !== false,
  }));

  return { items, error: null };
}

export async function createDroplistItem(
  payload: { result: ReportResultType | string; reason: string; remark: string; active: boolean },
  actorUserId?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (!payload.reason.trim()) {
    return { ok: false, error: 'Alasan wajib diisi.' };
  }
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.from(SCHEMA_MAPPING.droplistsTable).insert({
    result: payload.result,
    reason: payload.reason.trim(),
    remark: payload.remark.trim(),
    active: payload.active,
  });

  if (error) return { ok: false, error: error.message };
  await recordClientAuditLog(actorUserId, 'droplist_create', {
    result: payload.result,
    reason: payload.reason.trim(),
  });
  return { ok: true, error: null };
}

export async function updateDroplistItem(
  id: string,
  payload: { result: ReportResultType | string; reason: string; remark: string; active: boolean },
  actorUserId?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (!payload.reason.trim()) {
    return { ok: false, error: 'Alasan wajib diisi.' };
  }
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase
    .from(SCHEMA_MAPPING.droplistsTable)
    .update({
      result: payload.result,
      reason: payload.reason.trim(),
      remark: payload.remark.trim(),
      active: payload.active,
    })
    .eq('id', id);

  if (error) return { ok: false, error: error.message };
  await recordClientAuditLog(actorUserId, 'droplist_update', {
    id,
    result: payload.result,
    reason: payload.reason.trim(),
    active: payload.active,
  });
  return { ok: true, error: null };
}

export async function deleteDroplistItem(
  id: string,
  reasonLabel: string,
  actorUserId?: string | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const { error } = await supabase.from(SCHEMA_MAPPING.droplistsTable).delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  await recordClientAuditLog(actorUserId, 'droplist_delete', { id, reason: reasonLabel });
  return { ok: true, error: null };
}

// ---------- Ringkasan Tabel & Kesehatan Sistem ----------

export const CORE_TABLE_SPECS: Array<{ table: string; label: string }> = [
  { table: SCHEMA_MAPPING.workOrdersTable, label: 'Work Orders' },
  { table: SCHEMA_MAPPING.profilesTable, label: 'Profil Staff' },
  { table: SCHEMA_MAPPING.contractorsTable, label: 'Kontraktor' },
  { table: SCHEMA_MAPPING.basecampsTable, label: 'Basecamp' },
  { table: SCHEMA_MAPPING.leaderScopesTable, label: 'Cakupan Leader' },
  { table: SCHEMA_MAPPING.droplistsTable, label: 'Droplist Alasan' },
  { table: SCHEMA_MAPPING.settingsTable, label: 'Pengaturan' },
  { table: SCHEMA_MAPPING.attendanceTable, label: 'Absensi' },
  { table: SCHEMA_MAPPING.leavesTable, label: 'Cuti / Izin' },
  { table: SCHEMA_MAPPING.evidenceTable, label: 'Bukti Foto' },
  { table: SCHEMA_MAPPING.reportsTable, label: 'Laporan Lapangan' },
  { table: SCHEMA_MAPPING.verificationsTable, label: 'Verifikasi' },
  { table: SCHEMA_MAPPING.detailTables.messages, label: 'Pesan LiveChat' },
  { table: SCHEMA_MAPPING.notificationsTable, label: 'Notifikasi' },
  { table: SCHEMA_MAPPING.installerLocationsTable, label: 'Lokasi Installer' },
  { table: SCHEMA_MAPPING.auditLogsTable, label: 'Audit Logs' },
];

export function isMissingTableErr(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export async function fetchTableSummaries(): Promise<TableSummaryItem[]> {
  if (!isSupabaseConfigured) {
    return CORE_TABLE_SPECS.map((s) => ({
      table: s.table,
      label: s.label,
      count: null,
      status: 'error',
      message: 'Supabase belum dikonfigurasi.',
    }));
  }
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  return Promise.all(
    CORE_TABLE_SPECS.map(async (spec): Promise<TableSummaryItem> => {
      try {
        const { count, error } = await supabase
          .from(spec.table)
          .select('*', { count: 'exact', head: true });
        if (error) {
          if (isMissingTableErr(error)) {
            return {
              table: spec.table,
              label: spec.label,
              count: null,
              status: 'missing',
              message: 'Tabel belum tersedia di database.',
            };
          }
          const isPerm = error.code === '42501' || /permission|rls|policy/i.test(error.message);
          return {
            table: spec.table,
            label: spec.label,
            count: null,
            status: isPerm ? 'restricted' : 'error',
            message: error.message,
          };
        }
        return {
          table: spec.table,
          label: spec.label,
          count: typeof count === 'number' ? count : 0,
          status: 'ready',
          message: null,
        };
      } catch (err) {
        return {
          table: spec.table,
          label: spec.label,
          count: null,
          status: 'error',
          message: err instanceof Error ? err.message : 'Gagal memeriksa tabel.',
        };
      }
    }),
  );
}

export async function runSystemHealthCheck(): Promise<SystemHealthSnapshot> {
  const checkedAt = new Date().toISOString();
  const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  let apiOk = false;
  let apiLatencyMs: number | null = null;
  let supabaseUrlConfigured = false;
  let serviceRoleConfigured = false;
  let schemaConfigured = false;
  let resendConfigured = false;
  let resendFromConfigured = false;

  try {
    const t0 = performance.now();
    const res = await fetch('/api/health', { cache: 'no-store' });
    apiLatencyMs = Math.round(performance.now() - t0);
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      apiOk = json.ok === true;
      supabaseUrlConfigured = json.supabaseUrlConfigured === true;
      serviceRoleConfigured = json.serviceRoleConfigured === true;
      schemaConfigured = json.schemaConfigured === true;
      resendConfigured = json.resendConfigured === true;
      resendFromConfigured = json.resendFromConfigured === true;
    }
  } catch {
    apiOk = false;
  }

  let dbOk = false;
  let dbLatencyMs: number | null = null;
  let dbError: string | null = null;
  const buckets: Array<{ name: string; ok: boolean; detail: string }> = [];

  if (isSupabaseConfigured) {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const t0 = performance.now();
        const { error } = await supabase.from(SCHEMA_MAPPING.settingsTable).select('key').limit(1);
        dbLatencyMs = Math.round(performance.now() - t0);
        if (error) {
          dbOk = false;
          dbError = error.message;
        } else {
          dbOk = true;
        }
      } catch (err) {
        dbOk = false;
        dbError = err instanceof Error ? err.message : 'Koneksi database gagal.';
      }

      for (const bucketName of [
        SCHEMA_MAPPING.storageBuckets.evidence,
        SCHEMA_MAPPING.storageBuckets.attendance,
      ]) {
        try {
          const { error } = await supabase.storage.from(bucketName).list('', { limit: 1 });
          if (error) {
            buckets.push({ name: bucketName, ok: false, detail: error.message });
          } else {
            buckets.push({ name: bucketName, ok: true, detail: 'Dapat diakses' });
          }
        } catch (err) {
          buckets.push({
            name: bucketName,
            ok: false,
            detail: err instanceof Error ? err.message : 'Gagal mengakses bucket.',
          });
        }
      }
    }
  } else {
    dbError = 'Variabel VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diatur.';
  }

  const tables = await fetchTableSummaries();

  return {
    checkedAt,
    apiOk,
    apiLatencyMs,
    supabaseUrlConfigured,
    serviceRoleConfigured,
    schemaConfigured,
    resendConfigured,
    resendFromConfigured,
    dbOk,
    dbLatencyMs,
    dbError,
    browserOnline,
    buckets,
    tables,
  };
}
