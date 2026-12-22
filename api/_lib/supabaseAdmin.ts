import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type AppRole = 'superadmin' | 'dispatch' | 'leader' | 'installer';

export interface ServerSchemaConfig {
  profilesTable: string;
  roleColumn: string;
  activeColumn: string;
  nameColumn: string;
  contractorIdColumn: string;
  quotaColumn: string;
  contractorsTable: string;
  leaderScopesTable: string;
  auditLogsTable: string;
  woTable: string;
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
    contractorIdColumn: sanitizeIdentifier(
      process.env.SUPABASE_CONTRACTOR_ID_COLUMN,
      'contractor_id',
    ),
    quotaColumn: sanitizeIdentifier(process.env.SUPABASE_QUOTA_COLUMN, 'daily_quota'),
    contractorsTable: sanitizeIdentifier(process.env.SUPABASE_CONTRACTORS_TABLE, 'contractors'),
    leaderScopesTable: sanitizeIdentifier(process.env.SUPABASE_LEADER_SCOPES_TABLE, 'leader_scopes'),
    auditLogsTable: sanitizeIdentifier(process.env.SUPABASE_AUDIT_LOGS_TABLE, 'audit_logs'),
    woTable: sanitizeIdentifier(process.env.SUPABASE_WO_TABLE, 'work_orders'),
  };
}

export function getSupabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

export function getServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function isAdminConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getServiceRoleKey());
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
