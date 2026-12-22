import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type AppRole = 'superadmin' | 'dispatch' | 'leader' | 'installer';

export interface ServerSchemaConfig {
  profilesTable: string;
  roleColumn: string;
  activeColumn: string;
  nameColumn: string;
  usernameColumn: string;
  emailColumn: string;
  areaColumn: string;
  phoneColumn: string;
  contractorIdColumn: string;
  quotaColumn: string;
  contractorsTable: string;
  leaderScopesTable: string;
  auditLogsTable: string;
  woTable: string;
  loginRateLimitsTable: string;
  endSessionsRpc: string;
}

const VALID_IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;

function sanitizeIdentifier(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed || !VALID_IDENTIFIER_RE.test(trimmed)) return fallback;
  return trimmed;
}

export function getServerSchemaConfig(): ServerSchemaConfig {
  return {
    profilesTable: sanitizeIdentifier(process.env.SUPABASE_PROFILES_TABLE, 'profiles'),
    roleColumn: sanitizeIdentifier(process.env.SUPABASE_ROLE_COLUMN, 'role'),
    activeColumn: sanitizeIdentifier(process.env.SUPABASE_ACTIVE_COLUMN, 'active'),
    nameColumn: sanitizeIdentifier(process.env.SUPABASE_NAME_COLUMN, 'full_name'),
    usernameColumn: sanitizeIdentifier(process.env.SUPABASE_USERNAME_COLUMN, 'username'),
    emailColumn: sanitizeIdentifier(process.env.SUPABASE_EMAIL_COLUMN, 'email'),
    areaColumn: sanitizeIdentifier(process.env.SUPABASE_AREA_COLUMN, 'area'),
    phoneColumn: sanitizeIdentifier(process.env.SUPABASE_PHONE_COLUMN, 'phone'),
    contractorIdColumn: sanitizeIdentifier(
      process.env.SUPABASE_CONTRACTOR_ID_COLUMN,
      'contractor_id',
    ),
    quotaColumn: sanitizeIdentifier(process.env.SUPABASE_QUOTA_COLUMN, 'daily_quota'),
    contractorsTable: sanitizeIdentifier(process.env.SUPABASE_CONTRACTORS_TABLE, 'contractors'),
    leaderScopesTable: sanitizeIdentifier(process.env.SUPABASE_LEADER_SCOPES_TABLE, 'leader_scopes'),
    auditLogsTable: sanitizeIdentifier(process.env.SUPABASE_AUDIT_LOGS_TABLE, 'audit_logs'),
    woTable: sanitizeIdentifier(process.env.SUPABASE_WO_TABLE, 'work_orders'),
    loginRateLimitsTable: sanitizeIdentifier(
      process.env.SUPABASE_LOGIN_RATE_LIMITS_TABLE,
      'login_rate_limits',
    ),
    endSessionsRpc: sanitizeIdentifier(process.env.SUPABASE_END_SESSIONS_RPC, 'end_sessions'),
  };
}

let loggedUrlMismatch = false;
let loggedAnonMismatch = false;

export function getSupabaseUrl(): string {
  const viteUrl = (process.env.VITE_SUPABASE_URL || '').trim();
  const serverUrl = (process.env.SUPABASE_URL || '').trim();
  if (viteUrl && serverUrl && viteUrl !== serverUrl && !loggedUrlMismatch) {
    loggedUrlMismatch = true;
    console.warn(
      '[supabase] SUPABASE_URL berbeda dengan VITE_SUPABASE_URL; menggunakan VITE_SUPABASE_URL.',
    );
  }
  return viteUrl || serverUrl;
}

export function getSupabaseAnonKey(): string {
  const viteAnon = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serverAnon = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (viteAnon && serverAnon && viteAnon !== serverAnon && !loggedAnonMismatch) {
    loggedAnonMismatch = true;
    console.warn(
      '[supabase] SUPABASE_ANON_KEY berbeda dengan VITE_SUPABASE_ANON_KEY; menggunakan VITE_SUPABASE_ANON_KEY.',
    );
  }
  return viteAnon || serverAnon;
}

export function getServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function isAdminConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getServiceRoleKey());
}

/**
 * Membuat klien Supabase anon sementara khusus server (mis. /api/login)
 * agar tidak menyimpan sesi di memori server.
 */
export function createSupabaseAnonServerClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedKeySignature = '';

/**
 * Mengembalikan klien Supabase dengan service_role.
 * HANYA boleh dipanggil di dalam fungsi server /api/* setelah verifikasi token dan peran.
 */
export function getSupabaseAdmin(): SupabaseClient {
  const url = getSupabaseUrl();
  const serviceRoleKey = getServiceRoleKey();

  if (!url || !serviceRoleKey) {
    throw new Error('SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.');
  }

  const signature = `${url}|${serviceRoleKey.slice(-8)}`;
  if (!cachedAdminClient || cachedKeySignature !== signature) {
    cachedAdminClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedKeySignature = signature;
  }

  return cachedAdminClient;
}
