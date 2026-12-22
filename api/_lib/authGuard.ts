import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getServerSchemaConfig,
  getSupabaseAdmin,
  isAdminConfigured,
  type AppRole,
} from './supabaseAdmin.js';

export interface ApiRequest extends IncomingMessage {
  method?: string;
  url?: string;
  headers: IncomingMessage['headers'];
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => ApiResponse | void;
}

export interface AuthenticatedCaller {
  userId: string;
  email: string | null;
  username: string | null;
  role: AppRole;
  active: boolean;
  fullName: string | null;
  contractorId: string | null;
  area: string | null;
  phone: string | null;
  altEmail: string | null;
  quota: number | null;
  mustChangePassword: boolean;
  appMetadata: Record<string, unknown>;
}

export interface RequireAuthOptions {
  allowInactive?: boolean;
  allowMustChangePassword?: boolean;
}

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);

export function sendJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const next = res.status(statusCode);
    if (typeof next?.json === 'function') {
      next.json(payload);
      return;
    }
  }

  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 1024 * 1024;
    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes <= maxBytes) {
        chunks.push(buf);
      }
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(text) as unknown;
        resolve(
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {},
        );
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export function extractBearerToken(req: ApiRequest): string | null {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
}

export function requireMethod(req: ApiRequest, res: ApiResponse, allowed: string[]): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (!allowed.includes(method)) {
    res.setHeader('Allow', allowed.join(', '));
    sendJson(res, 405, {
      error: `Metode ${method} tidak diizinkan.`,
    });
    return false;
  }
  return true;
}

export function readQuotaFromRow(row: Record<string, unknown> | null, quotaColumn: string): number | null {
  if (!row) return null;
  const candidates = [quotaColumn, 'daily_quota', 'quota', 'kuota'];
  for (const key of candidates) {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

export function readPhoneFromRow(row: Record<string, unknown> | null): string | null {
  if (!row) return null;
  const candidates = ['phone', 'wa_number', 'phone_number', 'whatsapp', 'no_hp', 'telepon'];
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

export function readAltEmailFromMetadata(appMeta: Record<string, unknown>): string | null {
  const candidates = ['email_alternatif', 'alt_email', 'alternative_email'];
  for (const key of candidates) {
    const val = appMeta[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

/**
 * Memverifikasi token JWT Supabase pemanggil, status profiles.active, app_metadata.must_change_password,
 * dan peran dari tabel profiles server.
 */
export async function requireAuth(
  req: ApiRequest,
  res: ApiResponse,
  allowedRoles: AppRole[],
  options: RequireAuthOptions = {},
): Promise<AuthenticatedCaller | null> {
  if (!isAdminConfigured()) {
    sendJson(res, 503, {
      error: 'Konfigurasi Supabase server (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) belum diatur.',
    });
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, {
      error: 'Token autentikasi tidak ditemukan. Silakan masuk terlebih dahulu.',
    });
    return null;
  }

  const admin = getSupabaseAdmin();
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) {
    sendJson(res, 401, {
      error: 'Token tidak valid atau sesi telah berakhir.',
    });
    return null;
  }

  const authUser = userData.user;
  const appMetadata =
    authUser.app_metadata && typeof authUser.app_metadata === 'object'
      ? (authUser.app_metadata as Record<string, unknown>)
      : {};
  const mustChangePassword = appMetadata.must_change_password === true;
  const altEmail = readAltEmailFromMetadata(appMetadata);

  // Tolak token lama jika akun telah di-force-logout / end_sessions
  const rawForceLogoutAt = appMetadata.force_logout_at;
  if (typeof rawForceLogoutAt === 'string' && rawForceLogoutAt.trim()) {
    const forceMs = Date.parse(rawForceLogoutAt);
    if (Number.isFinite(forceMs)) {
      let tokenIatMs = 0;
      try {
        const parts = token.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(
            Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
          ) as { iat?: unknown };
          if (typeof payload.iat === 'number' && Number.isFinite(payload.iat)) {
            tokenIatMs = payload.iat * 1000;
          }
        }
      } catch {
        tokenIatMs = 0;
      }
      if (tokenIatMs > 0 && tokenIatMs + 1000 < forceMs) {
        sendJson(res, 401, {
          error: 'Sesi Anda telah diakhiri. Silakan masuk kembali.',
          code: 'FORCE_LOGOUT',
        });
        return null;
      }
    }
  }

  const schema = getServerSchemaConfig();
  const { data: profileRow, error: profileError } = await admin
    .from(schema.profilesTable)
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (profileError) {
    sendJson(res, 500, {
      error: 'Gagal memverifikasi profil pengguna di database.',
    });
    return null;
  }

  const row = profileRow as Record<string, unknown> | null;
  const rawRole = row?.[schema.roleColumn];
  const role = typeof rawRole === 'string' ? (rawRole.trim().toLowerCase() as AppRole) : null;
  const active = row?.[schema.activeColumn] === true;
  const rawName = row?.[schema.nameColumn];
  const fullName = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null;
  const rawUsername = row?.[schema.usernameColumn];
  const username =
    typeof rawUsername === 'string' && rawUsername.trim()
      ? rawUsername.trim().toLowerCase()
      : null;
  const rawArea = row?.[schema.areaColumn];
  const area = typeof rawArea === 'string' && rawArea.trim() ? rawArea.trim() : null;
  const metaPhone =
    typeof authUser.user_metadata?.phone === 'string' && authUser.user_metadata.phone.trim()
      ? authUser.user_metadata.phone.trim()
      : null;
  const phone = readPhoneFromRow(row) ?? metaPhone ?? authUser.phone ?? null;
  const rawContractorId = row?.[schema.contractorIdColumn];
  const contractorId =
    typeof rawContractorId === 'string' && rawContractorId.trim() ? rawContractorId.trim() : null;
  const quota = readQuotaFromRow(row, schema.quotaColumn);

  if (!row) {
    if (options.allowInactive) {
      return {
        userId: authUser.id,
        email: authUser.email ?? null,
        username,
        role: 'installer',
        active: false,
        fullName,
        contractorId: null,
        area: null,
        phone,
        altEmail,
        quota: null,
        mustChangePassword,
        appMetadata,
      };
    }
    sendJson(res, 403, {
      error: 'Menunggu aktivasi',
    });
    return null;
  }

  if (!active && !options.allowInactive) {
    sendJson(res, 403, {
      error: 'Akun Anda belum aktif (Menunggu aktivasi).',
    });
    return null;
  }

  if (!role || !VALID_ROLES.has(role)) {
    if (options.allowInactive && !active) {
      return {
        userId: authUser.id,
        email: authUser.email ?? null,
        username,
        role: 'installer',
        active: false,
        fullName,
        contractorId,
        area,
        phone,
        altEmail,
        quota,
        mustChangePassword,
        appMetadata,
      };
    }
    sendJson(res, 403, {
      error: 'Akun ini belum memiliki peran operasional yang sah.',
    });
    return null;
  }

  if (!allowedRoles.includes(role)) {
    sendJson(res, 403, {
      error: 'Peran Anda tidak memiliki izin untuk mengakses endpoint ini.',
    });
    return null;
  }

  if (mustChangePassword && !options.allowMustChangePassword) {
    sendJson(res, 403, {
      error: 'Wajib mengganti kata sandi sebelum mengakses fitur ini.',
    });
    return null;
  }

  return {
    userId: authUser.id,
    email: authUser.email ?? null,
    username,
    role,
    active,
    fullName,
    contractorId,
    area,
    phone,
    altEmail,
    quota,
    mustChangePassword,
    appMetadata,
  };
}
