import { createHash } from 'node:crypto';
import {
  createSupabaseAnonServerClient,
  getServerSchemaConfig,
  getSupabaseAdmin,
  isAdminConfigured,
} from './_lib/supabaseAdmin.js';
import {
  readJsonBody,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

const RATE_LIMIT_WINDOW_SEC = 15 * 60;
const RATE_LIMIT_RPC = 'record_login_failures';
const MAX_FAILS_PER_IP_ID = 5;
const MAX_FAILS_PER_IP = 20;
const USERNAME_SAFE_RE = /^[a-z0-9][a-z0-9._-]{1,60}$/;

interface RateLimitRow {
  rate_key: string;
  attempts: number;
  reset_at: string;
}

function getClientIp(req: ApiRequest): string {
  const candidates = [
    req.headers['x-vercel-forwarded-for'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
  ];
  for (const header of candidates) {
    if (typeof header === 'string' && header.trim()) {
      return header.split(',')[0].trim().slice(0, 64);
    }
    if (Array.isArray(header) && header.length > 0 && String(header[0]).trim()) {
      return String(header[0]).split(',')[0].trim().slice(0, 64);
    }
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function hashKeyPart(prefix: 'ip' | 'id', value: string): string {
  const digest = createHash('sha256').update(`${prefix}:${value}`).digest('hex');
  return `${prefix}:${digest}`;
}

async function checkRateLimits(
  ipKey: string,
  pairKey: string,
  nowMs: number,
): Promise<{ limited: boolean; retryAfterSec: number; unavailable: boolean }> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const { data, error } = await admin
    .from(schema.loginRateLimitsTable)
    .select('rate_key, attempts, reset_at')
    .in('rate_key', [ipKey, pairKey]);

  if (error) {
    console.error('[login] Gagal memeriksa login_rate_limits:', error.code || 'db_error');
    return { limited: false, retryAfterSec: 0, unavailable: true };
  }

  let retryAfterSec = 0;
  for (const row of (data ?? []) as RateLimitRow[]) {
    const resetMs = Date.parse(row.reset_at);
    if (!Number.isFinite(resetMs) || resetMs <= nowMs) continue;
    const maxAttempts = row.rate_key === ipKey ? MAX_FAILS_PER_IP : MAX_FAILS_PER_IP_ID;
    if (row.attempts >= maxAttempts) {
      const waitSec = Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
      if (waitSec > retryAfterSec) retryAfterSec = waitSec;
    }
  }

  return {
    limited: retryAfterSec > 0,
    retryAfterSec,
    unavailable: false,
  };
}

async function recordFailures(keys: string[]): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error } = await admin.rpc(RATE_LIMIT_RPC, {
    p_keys: keys,
    p_window_seconds: RATE_LIMIT_WINDOW_SEC,
  });

  if (error) {
    console.error('[login] Gagal mencatat kegagalan login:', error.code || 'rpc_error');
  }
}

async function clearPairRateLimit(pairKey: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const { error } = await admin
    .from(schema.loginRateLimitsTable)
    .delete()
    .eq('rate_key', pairKey);

  if (error) {
    console.error('[login] Gagal mereset batas percobaan login:', error.code || 'db_error');
  }
}

function jitterDelay(minMs = 120, extraMs = 80): Promise<void> {
  const ms = minMs + Math.floor(Math.random() * extraMs);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveEmailByUsername(username: string): Promise<string | null> {
  if (!USERNAME_SAFE_RE.test(username)) {
    return null;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const resolveFromRow = async (row: Record<string, unknown>): Promise<string | null> => {
    const id = typeof row.id === 'string' ? row.id : '';
    if (id) {
      const { data: authLookup, error: authLookupError } = await admin.auth.admin.getUserById(id);
      if (authLookupError) {
        console.warn(
          `[login] auth.admin.getUserById gagal: code=${authLookupError.code ?? 'unknown'} status=${authLookupError.status ?? 'n/a'} message=${String(authLookupError.message || '').replace(/\s+/g, ' ').trim()}`,
        );
      } else if (authLookup?.user?.email && authLookup.user.email.includes('@')) {
        return authLookup.user.email.trim().toLowerCase();
      }
    }

    const rowEmail =
      typeof row[schema.emailColumn] === 'string' && (row[schema.emailColumn] as string).trim()
        ? (row[schema.emailColumn] as string).trim().toLowerCase()
        : '';
    if (rowEmail && rowEmail.includes('@')) {
      return rowEmail;
    }

    return null;
  };

  // 1) Cari exact match pada kolom profiles.username (disimpan lowercase)
  const { data: profileRow, error: profileError } = await admin
    .from(schema.profilesTable)
    .select(`id, ${schema.emailColumn}, ${schema.usernameColumn}`)
    .eq(schema.usernameColumn, username)
    .maybeSingle();

  if (profileError) {
    console.error(
      `[login] profiles lookup error: code=${profileError.code ?? 'unknown'} message=${String(profileError.message || '').replace(/\s+/g, ' ').trim()}`,
    );
  }

  if (profileRow) {
    const resolved = await resolveFromRow(profileRow as unknown as Record<string, unknown>);
    if (resolved) return resolved;
  }

  // 2) Fallback: cari case-insensitive terbatas jika data lama berhuruf besar/kecil
  const { data: candidateRows, error: candidateError } = await admin
    .from(schema.profilesTable)
    .select(`id, ${schema.emailColumn}, ${schema.usernameColumn}`)
    .ilike(schema.usernameColumn, username.replace(/[%_]/g, '\\$&'))
    .limit(5);

  if (candidateError) {
    console.error(
      `[login] profiles fallback lookup error: code=${candidateError.code ?? 'unknown'} message=${String(candidateError.message || '').replace(/\s+/g, ' ').trim()}`,
    );
  }

  for (const raw of (candidateRows ?? []) as unknown as Array<Record<string, unknown>>) {
    const rawUsername = String(raw[schema.usernameColumn] ?? '').trim().toLowerCase();
    if (rawUsername !== username) continue;
    const resolved = await resolveFromRow(raw);
    if (resolved) return resolved;
  }

  return null;
}

async function writeLoginAudit(userId: string, via: 'email' | 'username'): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    const schema = getServerSchemaConfig();
    const { error } = await admin.from(schema.auditLogsTable).insert({
      user_id: userId,
      action: 'login',
      metadata: { via },
    });
    if (error) {
      await admin.from(schema.auditLogsTable).insert({
        user_id: userId,
        action: 'login',
      });
    }
  } catch {
    // Jangan menghalangi proses login jika pencatatan audit mengalami kendala sementara
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  if (!isAdminConfigured()) {
    sendJson(res, 503, {
      error: 'Konfigurasi Supabase server belum lengkap.',
    });
    return;
  }

  const anonClient = createSupabaseAnonServerClient();
  if (!anonClient) {
    sendJson(res, 503, {
      error: 'Konfigurasi Supabase anon key belum tersedia di server.',
    });
    return;
  }

  const body = await readJsonBody(req);
  const rawIdentifier =
    typeof body.identifier === 'string'
      ? body.identifier
      : typeof body.username === 'string'
        ? body.username
        : '';
  const identifier = rawIdentifier.trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (identifier.includes('@')) {
    sendJson(res, 400, {
      error: 'Endpoint /api/login hanya untuk login menggunakan username.',
    });
    return;
  }

  if (!identifier || !password || identifier.length > 200 || password.length > 128) {
    sendJson(res, 400, {
      error: 'Username dan kata sandi wajib diisi.',
    });
    return;
  }

  const now = Date.now();
  const clientIp = getClientIp(req);
  const ipKey = hashKeyPart('ip', clientIp);
  const pairKey = hashKeyPart('id', `${clientIp}|${identifier}`);

  const rateLimit = await checkRateLimits(ipKey, pairKey, now);
  if (rateLimit.unavailable) {
    sendJson(res, 503, {
      error:
        'Pembatasan percobaan login belum siap di database. Pastikan tabel login_rate_limits sudah dibuat.',
    });
    return;
  }
  if (rateLimit.limited) {
    res.setHeader('Retry-After', String(rateLimit.retryAfterSec));
    sendJson(res, 429, {
      error: 'Terlalu banyak percobaan masuk. Silakan tunggu beberapa menit lalu coba kembali.',
    });
    return;
  }

  const resolvedEmail = await resolveEmailByUsername(identifier);

  if (!resolvedEmail) {
    await recordFailures([ipKey, pairKey]);
    await jitterDelay();
    sendJson(res, 401, { error: 'Username atau kata sandi tidak valid.', code: 'invalid_credentials' });
    return;
  }

  const { data, error } = await anonClient.auth.signInWithPassword({
    email: resolvedEmail,
    password,
  });

  if (error) {
    const errorCode =
      typeof error.code === 'string' && error.code.trim() ? error.code.trim() : null;
    const errorStatus = typeof error.status === 'number' ? error.status : null;
    const errorMessage = (error.message || 'Unknown error').replace(/\s+/g, ' ').trim();
    const errorLogLine = `[login] Supabase signInWithPassword error: code=${errorCode ?? 'unknown'} status=${errorStatus ?? 'n/a'} message=${errorMessage}`;

    if (errorCode === 'invalid_credentials') {
      console.warn(errorLogLine);
      await recordFailures([ipKey, pairKey]);
      await jitterDelay();
      sendJson(res, 401, {
        error: 'Username atau kata sandi tidak valid.',
        code: 'invalid_credentials',
      });
      return;
    }

    console.error(errorLogLine);

    if (errorCode === 'email_not_confirmed') {
      sendJson(res, 403, {
        error: 'Email akun belum terkonfirmasi. Silakan verifikasi email terlebih dahulu.',
        code: errorCode,
      });
      return;
    }

    if (errorCode === 'user_banned') {
      sendJson(res, 403, {
        error: 'Akun ini sedang diblokir atau dinonaktifkan di autentikasi.',
        code: errorCode,
      });
      return;
    }

    if (errorCode === 'over_request_rate_limit' || errorStatus === 429) {
      sendJson(res, 429, {
        error: 'Terlalu banyak permintaan ke layanan autentikasi. Silakan tunggu beberapa saat.',
        code: errorCode ?? 'over_request_rate_limit',
      });
      return;
    }

    if (errorCode === 'request_timeout' || errorStatus === 408 || errorStatus === 504) {
      sendJson(res, 504, {
        error: 'Koneksi ke layanan autentikasi melewati batas waktu. Silakan coba lagi.',
        code: errorCode ?? 'request_timeout',
      });
      return;
    }

    const httpStatus = errorStatus && errorStatus >= 400 && errorStatus < 600 ? errorStatus : 502;
    sendJson(res, httpStatus, {
      error: errorCode
        ? `Gagal masuk karena kendala autentikasi (${errorCode}).`
        : 'Gagal masuk karena kendala layanan autentikasi. Silakan coba lagi.',
      code: errorCode ?? 'auth_error',
    });
    return;
  }

  if (!data?.session || !data?.user) {
    console.error('[login] Supabase signInWithPassword tidak mengembalikan session/user.');
    sendJson(res, 502, {
      error: 'Layanan autentikasi tidak mengembalikan sesi yang valid. Silakan coba lagi.',
      code: 'missing_session',
    });
    return;
  }

  // Hapus hitungan percobaan gagal untuk pasangan (IP, identifier) setelah sukses
  await clearPairRateLimit(pairKey);

  // Catat login sukses di audit_logs tanpa menyimpan password maupun email
  await writeLoginAudit(data.user.id, 'username');

  sendJson(res, 200, {
    ok: true,
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      expires_in: data.session.expires_in,
      token_type: data.session.token_type,
    },
  });
}
