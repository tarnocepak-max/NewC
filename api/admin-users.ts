import { randomInt } from 'node:crypto';
import type { User } from '@supabase/supabase-js';
import {
  getServerSchemaConfig,
  getSupabaseAdmin,
  type AppRole,
} from './_lib/supabaseAdmin.js';
import {
  readAltEmailFromMetadata,
  readJsonBody,
  readPhoneFromRow,
  readQuotaFromRow,
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
  type AuthenticatedCaller,
} from './_lib/authGuard.js';

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);
const STAFF_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const MIN_PASSWORD_LENGTH = 8;
const TOKEN_EXPIRES_IN_HOURS = 24;
const STAFF_EMAIL_DOMAIN = 'morajaws.id';
const INSTALLER_EMAIL_DOMAIN = 'installer.morajaws.net';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*_-+=';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

interface LeaderScopeItem {
  leaderId: string;
  contractorId: string;
  contractorName?: string;
  area: string;
}

function generateSecurePassword(length = 16): string {
  const targetLen = Math.max(MIN_PASSWORD_LENGTH, length);
  const chars: string[] = [
    UPPER[randomInt(UPPER.length)],
    LOWER[randomInt(LOWER.length)],
    DIGITS[randomInt(DIGITS.length)],
    SYMBOLS[randomInt(SYMBOLS.length)],
  ];
  for (let i = chars.length; i < targetLen; i += 1) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function slugifyUsername(fullName: string): string {
  return fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 40);
}

function normalizeUsername(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '.');
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asNullableUuid(value: unknown): string | null {
  const str = asTrimmedString(value);
  return str && UUID_RE.test(str) ? str : null;
}

function asOptionalQuota(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

function isMissingColumnError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('column') &&
    (lower.includes('does not exist') || lower.includes('could not find'))
  );
}

function isUniqueConstraintError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('duplicate key') ||
    lower.includes('unique constraint') ||
    lower.includes('already exists')
  );
}

function validatePasswordPair(password: string, confirmPassword: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (/\s/.test(password)) {
    return 'Kata sandi tidak boleh mengandung spasi.';
  }
  if (password.length > 128) {
    return 'Kata sandi terlalu panjang (maksimal 128 karakter).';
  }
  if (password !== confirmPassword) {
    return 'Konfirmasi kata sandi tidak cocok.';
  }
  return null;
}

function resolveAppOrigin(req: ApiRequest): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader && /^https?:\/\//i.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const host = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  const protoHeader =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : 'https';
  const proto = protoHeader === 'http' ? 'http' : 'https';
  if (host && /^[a-z0-9.:-]+$/i.test(host)) {
    return `${proto}://${host}`;
  }
  return '';
}

async function listAllAuthUsers(): Promise<User[]> {
  const admin = getSupabaseAdmin();
  const users: User[] = [];
  const perPage = 200;
  let page = 1;

  while (page <= 25) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Gagal memuat daftar akun autentikasi: ${error.message}`);
    }
    const batch = data?.users ?? [];
    users.push(...batch);
    if (batch.length < perPage) break;
    page += 1;
  }

  return users;
}

async function writeAuditLog(
  userId: string,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  // Pastikan tidak pernah ada field rahasia di audit log
  const forbiddenKeys = new Set([
    'password',
    'newPassword',
    'confirmPassword',
    'temporaryPassword',
    'token',
    'tokenHash',
    'token_hash',
    'actionLink',
    'action_link',
    'recoveryToken',
  ]);
  const cleanDetails: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (!forbiddenKeys.has(k)) {
      cleanDetails[k] = v;
    }
  }

  try {
    const admin = getSupabaseAdmin();
    const schema = getServerSchemaConfig();
    const { error } = await admin.from(schema.auditLogsTable).insert({
      user_id: userId,
      action,
      metadata: cleanDetails,
    });
    if (error) {
      await admin.from(schema.auditLogsTable).insert({
        user_id: userId,
        action,
      });
    }
  } catch {
    // Jangan gagalkan operasi utama jika audit_logs memiliki kendala skema sementara
  }
}

async function fetchLeaderScopesFor(leaderId: string): Promise<LeaderScopeItem[]> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const { data, error } = await admin
    .from(schema.leaderScopesTable)
    .select('leader_id, contractor_id, area')
    .eq('leader_id', leaderId);
  if (error || !data) return [];
  return (data as Array<{ leader_id: string; contractor_id: string; area: string }>).map((s) => ({
    leaderId: s.leader_id,
    contractorId: s.contractor_id,
    area: s.area,
  }));
}

function isInLeaderScopes(
  scopes: LeaderScopeItem[],
  contractorId: string | null,
  area: string | null,
): boolean {
  if (!contractorId || scopes.length === 0) return false;
  const normalizedArea = (area ?? '').trim().toLowerCase();
  if (!normalizedArea) {
    return scopes.some((s) => s.contractorId === contractorId);
  }
  return scopes.some(
    (s) =>
      s.contractorId === contractorId &&
      s.area.trim().toLowerCase() === normalizedArea,
  );
}

function isExactScopeMatch(
  scopes: LeaderScopeItem[],
  contractorId: string,
  area: string,
): boolean {
  const normalizedArea = area.trim().toLowerCase();
  return scopes.some(
    (s) =>
      s.contractorId === contractorId &&
      s.area.trim().toLowerCase() === normalizedArea,
  );
}

async function isUsernameTaken(
  username: string,
  excludeUserId?: string,
): Promise<boolean> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const { data: rows } = await admin
    .from(schema.profilesTable)
    .select(`id, ${schema.usernameColumn}`)
    .ilike(schema.usernameColumn, username.replace(/[%_]/g, '\\$&'))
    .limit(10);

  for (const raw of (rows ?? []) as unknown as Array<Record<string, unknown>>) {
    const id = String(raw.id ?? '');
    if (excludeUserId && id === excludeUserId) continue;
    const val = String(raw[schema.usernameColumn] ?? '').trim().toLowerCase();
    if (val === username) return true;
  }

  return false;
}

async function suggestUniqueUsername(base: string): Promise<string> {
  const cleanBase = (base || 'user').slice(0, 36);
  if (!(await isUsernameTaken(cleanBase))) return cleanBase;
  for (let i = 2; i <= 99; i += 1) {
    const candidate = `${cleanBase}.${i}`;
    if (!(await isUsernameTaken(candidate))) return candidate;
  }
  return `${cleanBase}.${randomInt(100, 999)}`;
}

async function endUserSessionsServer(
  targetUserId: string,
  callerUserId: string,
  req: ApiRequest,
): Promise<{ rpcCalled: boolean; rpcError: string | null; forceLogoutAt: string }> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  let rpcCalled = false;
  let rpcError: string | null = null;

  // 1) Panggil SQL RPC end_sessions (dukung variasi nama parameter umum)
  const argCandidates: Array<Record<string, unknown>> = [
    { target_user_id: targetUserId },
    { p_user_id: targetUserId },
    { user_id: targetUserId },
    { uid: targetUserId },
  ];
  for (const args of argCandidates) {
    const { error } = await admin.rpc(schema.endSessionsRpc, args);
    if (!error) {
      rpcCalled = true;
      rpcError = null;
      break;
    }
    const lower = error.message.toLowerCase();
    if (lower.includes('could not find the function') || lower.includes('pgrst202')) {
      rpcError = error.message;
      continue;
    }
    // Jika RPC ditemukan tetapi mengembalikan error lain, hentikan percobaan
    rpcCalled = false;
    rpcError = error.message;
    break;
  }

  // 2) Set force_logout_at di app_metadata agar authGuard langsung menolak JWT lama
  const forceLogoutAt = new Date().toISOString();
  const { data: userLookup } = await admin.auth.admin.getUserById(targetUserId);
  if (userLookup?.user) {
    const existingMeta =
      userLookup.user.app_metadata && typeof userLookup.user.app_metadata === 'object'
        ? (userLookup.user.app_metadata as Record<string, unknown>)
        : {};
    await admin.auth.admin.updateUserById(targetUserId, {
      app_metadata: {
        ...existingMeta,
        force_logout_at: forceLogoutAt,
      },
    });
  }

  // 3) Jika mengakhiri sesi diri sendiri, cabut refresh token global saat ini
  if (targetUserId === callerUserId) {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      const jwt = authHeader.slice(7).trim();
      if (jwt) {
        await admin.auth.admin.signOut(jwt, 'global').catch(() => undefined);
      }
    }
  }

  return { rpcCalled, rpcError, forceLogoutAt };
}

async function authorizeTargetAccess(
  caller: AuthenticatedCaller,
  targetUserId: string,
  res: ApiResponse,
): Promise<{
  targetAuthUser: User;
  targetProfile: Record<string, unknown> | null;
  targetRole: AppRole;
  targetContractorId: string | null;
  targetArea: string | null;
  callerScopes: LeaderScopeItem[];
} | null> {
  if (!UUID_RE.test(targetUserId)) {
    sendJson(res, 400, { error: 'ID pengguna tidak valid.' });
    return null;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const [lookupRes, profileRes, callerScopes] = await Promise.all([
    admin.auth.admin.getUserById(targetUserId),
    admin.from(schema.profilesTable).select('*').eq('id', targetUserId).maybeSingle(),
    caller.role === 'leader' ? fetchLeaderScopesFor(caller.userId) : Promise.resolve([]),
  ]);

  if (lookupRes.error || !lookupRes.data?.user) {
    sendJson(res, 404, { error: 'Akun pengguna tidak ditemukan.' });
    return null;
  }

  const targetProfile = (profileRes.data as Record<string, unknown> | null) ?? null;
  const rawRole =
    typeof targetProfile?.[schema.roleColumn] === 'string'
      ? (targetProfile[schema.roleColumn] as string).trim().toLowerCase()
      : 'installer';
  const targetRole: AppRole = VALID_ROLES.has(rawRole as AppRole)
    ? (rawRole as AppRole)
    : 'installer';
  const rawContractor = targetProfile?.[schema.contractorIdColumn];
  const targetContractorId =
    typeof rawContractor === 'string' && rawContractor.trim() ? rawContractor.trim() : null;
  const rawArea = targetProfile?.[schema.areaColumn];
  const targetArea = typeof rawArea === 'string' && rawArea.trim() ? rawArea.trim() : null;

  if (caller.role === 'leader') {
    if (targetRole !== 'installer') {
      sendJson(res, 403, { error: 'Leader hanya dapat mengelola akun installer.' });
      return null;
    }
    if (!isInLeaderScopes(callerScopes, targetContractorId, targetArea)) {
      sendJson(res, 403, {
        error: 'Installer ini berada di luar cakupan (leader_scopes) Anda.',
      });
      return null;
    }
  }

  return {
    targetAuthUser: lookupRes.data.user,
    targetProfile,
    targetRole,
    targetContractorId,
    targetArea,
    callerScopes,
  };
}

async function checkUserOperationalHistory(targetUserId: string): Promise<string[]> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const reasons: string[] = [];

  const checks: Array<{ label: string; table: string; column: string }> = [
    { label: 'Work Order', table: schema.woTable, column: 'installer_id' },
    { label: 'Laporan WO', table: 'reports', column: 'installer_id' },
    { label: 'Laporan WO', table: 'reports', column: 'user_id' },
    { label: 'Verifikasi', table: 'verifications', column: 'verified_by' },
    { label: 'Absensi', table: 'attendance', column: 'staff_id' },
    { label: 'Pengajuan Cuti', table: 'leaves', column: 'staff_id' },
    { label: 'Persetujuan Cuti', table: 'leaves', column: 'decided_by' },
    { label: 'Bukti Foto', table: 'evidence', column: 'uploaded_by' },
    { label: 'Bukti Foto', table: 'evidence', column: 'staff_id' },
    { label: 'Pesan Chat', table: 'messages', column: 'sender_id' },
    { label: 'Audit Log', table: schema.auditLogsTable, column: 'user_id' },
  ];

  const seenLabels = new Set<string>();
  for (const check of checks) {
    if (seenLabels.has(check.label)) continue;
    try {
      const { count, error } = await admin
        .from(check.table)
        .select('id', { count: 'exact', head: true })
        .eq(check.column, targetUserId)
        .limit(1);
      if (!error && typeof count === 'number' && count > 0) {
        seenLabels.add(check.label);
        reasons.push(`${check.label} (${count})`);
      }
    } catch {
      // Abaikan jika tabel/kolom opsional belum tersedia
    }
  }

  return reasons;
}

async function upsertProfileWithFallback(payload: Record<string, unknown>): Promise<{ error: { message: string } | null }> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const attempt = { ...payload };

  for (let i = 0; i < 4; i += 1) {
    const { error } = await admin.from(schema.profilesTable).upsert(attempt, { onConflict: 'id' });
    if (!error) return { error: null };
    if (!isMissingColumnError(error.message)) return { error };

    const msg = error.message.toLowerCase();
    if (msg.includes(schema.quotaColumn.toLowerCase()) && schema.quotaColumn in attempt) {
      delete attempt[schema.quotaColumn];
      continue;
    }
    if (msg.includes(schema.phoneColumn.toLowerCase()) && schema.phoneColumn in attempt) {
      delete attempt[schema.phoneColumn];
      continue;
    }
    return { error };
  }
  return { error: { message: 'Gagal menyimpan baris profil.' } };
}

async function updateProfileWithFallback(
  userId: string,
  payload: Record<string, unknown>,
): Promise<{ error: { message: string } | null }> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const attempt = { ...payload };

  for (let i = 0; i < 4; i += 1) {
    const { error } = await admin.from(schema.profilesTable).update(attempt).eq('id', userId);
    if (!error) return { error: null };
    if (!isMissingColumnError(error.message)) return { error };

    const msg = error.message.toLowerCase();
    if (msg.includes(schema.quotaColumn.toLowerCase()) && schema.quotaColumn in attempt) {
      delete attempt[schema.quotaColumn];
      continue;
    }
    if (msg.includes(schema.phoneColumn.toLowerCase()) && schema.phoneColumn in attempt) {
      delete attempt[schema.phoneColumn];
      continue;
    }
    return { error };
  }
  return { error: { message: 'Gagal memperbarui baris profil.' } };
}

async function buildRecoveryTokenResult(
  req: ApiRequest,
  userId: string,
  email: string,
  username: string | null,
  fullName: string | null,
  role: AppRole,
): Promise<{
  data: {
    userId: string;
    email: string;
    username: string | null;
    fullName: string | null;
    role: AppRole;
    actionLink: string;
    tokenHash: string | null;
    setPasswordUrl: string | null;
    verificationType: string | null;
    expiresInHours: number;
    expiresAt: string;
  } | null;
  error: string | null;
}> {
  const admin = getSupabaseAdmin();
  const origin = resolveAppOrigin(req);
  const redirectTo = origin ? `${origin}/atur-password` : undefined;

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: redirectTo ? { redirectTo } : undefined,
  });

  if (linkError || !linkData?.properties?.action_link) {
    return {
      data: null,
      error: linkError?.message || 'Gagal membangkitkan token aktivasi/reset.',
    };
  }

  const tokenHash = linkData.properties.hashed_token ?? null;
  const verificationType = linkData.properties.verification_type ?? 'recovery';
  const setPasswordUrl =
    origin && tokenHash
      ? `${origin}/atur-password?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(verificationType)}`
      : null;
  const expiresAt = new Date(Date.now() + TOKEN_EXPIRES_IN_HOURS * 60 * 60 * 1000).toISOString();

  return {
    data: {
      userId,
      email,
      username,
      fullName,
      role,
      actionLink: linkData.properties.action_link,
      tokenHash,
      setPasswordUrl,
      verificationType,
      expiresInHours: TOKEN_EXPIRES_IN_HOURS,
      expiresAt,
    },
    error: null,
  };
}

async function fetchAllUniqueWorkOrderAreas(): Promise<string[]> {
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();
  const pageSize = 1000;
  const maxPages = 200;
  const areaMap = new Map<string, string>();

  try {
    for (let page = 0; page < maxPages; page += 1) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const { data, error } = await admin
        .from(schema.woTable)
        .select(schema.areaColumn)
        .not(schema.areaColumn, 'is', null)
        .neq(schema.areaColumn, '')
        .order(schema.areaColumn, { ascending: true })
        .range(from, to);

      if (error || !data || data.length === 0) break;

      for (const row of data as unknown as Array<Record<string, unknown>>) {
        const raw = row[schema.areaColumn];
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!areaMap.has(key)) {
          areaMap.set(key, trimmed);
        }
      }

      if (data.length < pageSize) break;
    }
  } catch {
    // Abaikan jika tabel work_orders belum tersedia; tetap gabungkan dari leader_scopes
  }

  return Array.from(areaMap.values());
}

async function findLeaderScopeConflicts(
  normalizedScopes: Array<{ contractor_id: string; area: string }>,
  excludeLeaderId?: string,
): Promise<
  Array<{
    contractorId: string;
    contractorName: string;
    area: string;
    currentLeaderId: string;
    currentLeaderName: string;
  }>
> {
  if (normalizedScopes.length === 0) return [];
  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const { data: existingScopes, error: existingErr } = await admin
    .from(schema.leaderScopesTable)
    .select('leader_id, contractor_id, area');

  if (existingErr) {
    throw new Error(`Gagal memeriksa leader_scopes: ${existingErr.message}`);
  }

  const existingList = (existingScopes ?? []) as Array<{
    leader_id: string;
    contractor_id: string;
    area: string;
  }>;

  const rawConflicts = normalizedScopes
    .map((target) => {
      const hit = existingList.find(
        (row) =>
          row.contractor_id === target.contractor_id &&
          row.area.trim().toLowerCase() === target.area.trim().toLowerCase() &&
          (!excludeLeaderId || row.leader_id !== excludeLeaderId),
      );
      return hit
        ? {
            contractorId: hit.contractor_id,
            area: target.area,
            currentLeaderId: hit.leader_id,
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (rawConflicts.length === 0) return [];

  const conflictLeaderIds = Array.from(new Set(rawConflicts.map((c) => c.currentLeaderId)));
  const [profilesRes, contractorsRes] = await Promise.all([
    admin
      .from(schema.profilesTable)
      .select(`id, ${schema.nameColumn}`)
      .in('id', conflictLeaderIds),
    admin.from(schema.contractorsTable).select('id, name'),
  ]);

  const leaderNameMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as unknown as Array<Record<string, unknown>>) {
    leaderNameMap.set(String(p.id), String(p[schema.nameColumn] ?? p.id));
  }
  const contractorNameMap = new Map<string, string>();
  for (const c of (contractorsRes.data ?? []) as Array<{ id: string; name: string }>) {
    contractorNameMap.set(c.id, c.name);
  }

  return rawConflicts.map((c) => ({
    contractorId: c.contractorId,
    contractorName: contractorNameMap.get(c.contractorId) ?? c.contractorId,
    area: c.area,
    currentLeaderId: c.currentLeaderId,
    currentLeaderName: leaderNameMap.get(c.currentLeaderId) ?? c.currentLeaderId,
  }));
}

function getQueryParam(req: ApiRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    return Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
  }
  const urlText = req.url || '';
  const qIdx = urlText.indexOf('?');
  if (qIdx === -1) return '';
  const params = new URLSearchParams(urlText.slice(qIdx + 1));
  return params.get(key) || '';
}

async function handleList(req: ApiRequest, res: ApiResponse): Promise<void> {
  const caller = await requireAuth(req, res, ['superadmin', 'leader']);
  if (!caller) return;

  const scopeParam = getQueryParam(req, 'scope').trim().toLowerCase();
  const installersOnly = caller.role === 'leader' || scopeParam === 'installers';

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const [authUsers, profilesRes, contractorsRes, scopesRes, woAreas] = await Promise.all([
    listAllAuthUsers(),
    admin.from(schema.profilesTable).select('*'),
    admin.from(schema.contractorsTable).select('id, name').order('name', { ascending: true }),
    admin.from(schema.leaderScopesTable).select('leader_id, contractor_id, area'),
    installersOnly ? Promise.resolve([] as string[]) : fetchAllUniqueWorkOrderAreas(),
  ]);

  if (profilesRes.error) {
    sendJson(res, 500, { error: `Gagal memuat tabel profil: ${profilesRes.error.message}` });
    return;
  }

  const allContractors = ((contractorsRes.data ?? []) as Array<{ id: string; name: string }>).map(
    (c) => ({ id: c.id, name: c.name }),
  );
  const contractorNameMap = new Map<string, string>();
  for (const c of allContractors) contractorNameMap.set(c.id, c.name);

  const authMap = new Map<string, User>();
  for (const u of authUsers) authMap.set(u.id, u);

  const scopeMap = new Map<string, LeaderScopeItem[]>();
  const allLeaderScopes: LeaderScopeItem[] = [];
  for (const raw of (scopesRes.data ?? []) as Array<{
    leader_id: string;
    contractor_id: string;
    area: string;
  }>) {
    const item: LeaderScopeItem = {
      leaderId: raw.leader_id,
      contractorId: raw.contractor_id,
      contractorName: contractorNameMap.get(raw.contractor_id) ?? raw.contractor_id,
      area: raw.area,
    };
    allLeaderScopes.push(item);
    const arr = scopeMap.get(raw.leader_id) ?? [];
    arr.push(item);
    scopeMap.set(raw.leader_id, arr);
  }

  const callerScopes = caller.role === 'leader' ? (scopeMap.get(caller.userId) ?? []) : [];
  const callerContractorIds = new Set(callerScopes.map((s) => s.contractorId));

  const profileRows = (profilesRes.data ?? []) as Array<Record<string, unknown>>;
  const seenIds = new Set<string>();

  const users = profileRows
    .map((row) => {
      const id = String(row.id ?? '');
      seenIds.add(id);
      const authUser = authMap.get(id);
      const rawRole =
        typeof row[schema.roleColumn] === 'string'
          ? (row[schema.roleColumn] as string).trim().toLowerCase()
          : 'installer';
      const role: AppRole = VALID_ROLES.has(rawRole as AppRole)
        ? (rawRole as AppRole)
        : 'installer';
      const rawName = row[schema.nameColumn];
      const rawUsername = row[schema.usernameColumn];
      const rawArea = row[schema.areaColumn];
      const contractorId =
        typeof row[schema.contractorIdColumn] === 'string' && row[schema.contractorIdColumn]
          ? String(row[schema.contractorIdColumn])
          : null;
      const appMeta =
        authUser?.app_metadata && typeof authUser.app_metadata === 'object'
          ? (authUser.app_metadata as Record<string, unknown>)
          : {};
      const metaPhone =
        typeof authUser?.user_metadata?.phone === 'string' && authUser.user_metadata.phone.trim()
          ? authUser.user_metadata.phone.trim()
          : null;

      return {
        id,
        email:
          authUser?.email ??
          (typeof row[schema.emailColumn] === 'string' ? String(row[schema.emailColumn]) : ''),
        username:
          typeof rawUsername === 'string' && rawUsername.trim()
            ? rawUsername.trim().toLowerCase()
            : null,
        altEmail: readAltEmailFromMetadata(appMeta),
        phone: readPhoneFromRow(row) ?? metaPhone ?? authUser?.phone ?? null,
        area: typeof rawArea === 'string' && rawArea.trim() ? rawArea.trim() : null,
        fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
        role,
        active: row[schema.activeColumn] === true,
        mustChangePassword: appMeta.must_change_password === true,
        contractorId,
        contractorName: contractorId ? (contractorNameMap.get(contractorId) ?? null) : null,
        quota: readQuotaFromRow(row, schema.quotaColumn),
        lastSignInAt: authUser?.last_sign_in_at ?? null,
        leaderScopes: scopeMap.get(id) ?? [],
      };
    })
    .filter((u) => {
      if (caller.role === 'leader') {
        if (u.role !== 'installer') return false;
        return isInLeaderScopes(callerScopes, u.contractorId, u.area);
      }
      if (installersOnly) {
        return u.role === 'installer';
      }
      return true;
    });

  // Khusus superadmin pada tampilan semua staff, sertakan auth user tanpa profil
  if (caller.role === 'superadmin' && !installersOnly) {
    for (const authUser of authUsers) {
      if (seenIds.has(authUser.id)) continue;
      const appMeta =
        authUser.app_metadata && typeof authUser.app_metadata === 'object'
          ? (authUser.app_metadata as Record<string, unknown>)
          : {};
      users.push({
        id: authUser.id,
        email: authUser.email ?? '',
        username:
          typeof authUser.user_metadata?.username === 'string'
            ? authUser.user_metadata.username
            : null,
        altEmail: readAltEmailFromMetadata(appMeta),
        phone:
          typeof authUser.user_metadata?.phone === 'string'
            ? authUser.user_metadata.phone
            : null,
        area: null,
        fullName:
          typeof authUser.user_metadata?.full_name === 'string'
            ? authUser.user_metadata.full_name
            : null,
        role: 'installer',
        active: false,
        mustChangePassword: appMeta.must_change_password === true,
        contractorId: null,
        contractorName: null,
        quota: null,
        lastSignInAt: authUser.last_sign_in_at ?? null,
        leaderScopes: [],
      });
    }
  }

  users.sort((a, b) => {
    const nameA = (a.fullName || a.username || a.email || '').toLowerCase();
    const nameB = (b.fullName || b.username || b.email || '').toLowerCase();
    return nameA.localeCompare(nameB, 'id');
  });

  const contractors =
    caller.role === 'leader'
      ? allContractors.filter((c) => callerContractorIds.has(c.id))
      : allContractors;

  const leaderScopes = caller.role === 'leader' ? callerScopes : allLeaderScopes;

  // Gabungkan area unik dari seluruh work_orders.area + leader_scopes.area
  const mergedAreaMap = new Map<string, string>();
  for (const areaName of woAreas) {
    const trimmed = areaName.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!mergedAreaMap.has(key)) mergedAreaMap.set(key, trimmed);
  }
  for (const scope of leaderScopes) {
    const trimmed = scope.area.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!mergedAreaMap.has(key)) mergedAreaMap.set(key, trimmed);
  }
  const areas = Array.from(mergedAreaMap.values()).sort((a, b) => a.localeCompare(b, 'id'));

  sendJson(res, 200, {
    users,
    contractors,
    leaderScopes,
    areas,
    currentUserId: caller.userId,
    currentUserRole: caller.role,
    quotaColumn: schema.quotaColumn,
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;

  if ((req.method || 'GET').toUpperCase() === 'GET') {
    await handleList(req, res);
    return;
  }

  const body = await readJsonBody(req);
  const action = asTrimmedString(body.action);

  if (!action) {
    sendJson(res, 400, { error: 'Parameter action wajib diisi.' });
    return;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  // 1) Ganti kata sandi sendiri (terbuka untuk semua pengguna aktif termasuk must_change_password = true)
  if (action === 'change_own_password') {
    const caller = await requireAuth(
      req,
      res,
      ['superadmin', 'dispatch', 'leader', 'installer'],
      { allowMustChangePassword: true },
    );
    if (!caller) return;

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : newPassword;

    const pwErr = validatePasswordPair(newPassword, confirmPassword);
    if (pwErr) {
      sendJson(res, 400, { error: pwErr });
      return;
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(caller.userId, {
      password: newPassword,
      app_metadata: {
        ...caller.appMetadata,
        must_change_password: false,
      },
    });

    if (updateError) {
      sendJson(res, 500, { error: 'Gagal memperbarui kata sandi akun Anda.' });
      return;
    }

    await writeAuditLog(caller.userId, 'change_password', { self: true });
    sendJson(res, 200, { ok: true, mustChangePassword: false });
    return;
  }

  // Semua aksi berikut membutuhkan superadmin atau leader aktif (lolos must_change_password)
  const caller = await requireAuth(req, res, ['superadmin', 'leader']);
  if (!caller) return;

  // 2) Cek ketersediaan username (untuk UI real-time)
  if (action === 'check_username') {
    const rawUsername = asTrimmedString(body.username);
    const fullName = asTrimmedString(body.fullName);
    const excludeUserId = asNullableUuid(body.excludeUserId) ?? undefined;
    const base = normalizeUsername(rawUsername || slugifyUsername(fullName));

    if (!base) {
      sendJson(res, 200, { ok: true, available: false, normalized: '', suggestion: '' });
      return;
    }
    if (!USERNAME_RE.test(base)) {
      sendJson(res, 200, {
        ok: true,
        available: false,
        normalized: base,
        error: 'Username hanya boleh huruf kecil, angka, titik, strip, atau garis bawah (3-50 karakter).',
      });
      return;
    }

    const taken = await isUsernameTaken(base, excludeUserId);
    const suggestion = taken ? await suggestUniqueUsername(base) : base;
    sendJson(res, 200, { ok: true, available: !taken, normalized: base, suggestion });
    return;
  }

  // 3) KELOLA STAFF — Buat akun staff (superadmin ONLY, role: superadmin/dispatch/leader)
  if (action === 'create_staff' || action === 'create_user') {
    if (caller.role !== 'superadmin') {
      sendJson(res, 403, { error: 'Hanya superadmin yang dapat membuat akun staff.' });
      return;
    }

    const fullName = asTrimmedString(body.fullName);
    const rawUsername = asTrimmedString(body.username);
    const username = normalizeUsername(rawUsername || slugifyUsername(fullName));
    const roleRaw = asTrimmedString(body.role).toLowerCase() as AppRole;
    const rawEmail = asTrimmedString(body.email).toLowerCase();
    const altEmail = asTrimmedString(body.altEmail).toLowerCase();
    const phone = asTrimmedString(body.phone);
    const contractorId = asNullableUuid(body.contractorId);
    const quota = asOptionalQuota(body.quota);
    const active = body.active !== undefined ? Boolean(body.active) : true;
    const mustChangePassword =
      body.mustChangePassword !== undefined ? Boolean(body.mustChangePassword) : true;
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    // Area: terima single string `area` atau array `areas`
    const rawAreas: string[] = [];
    if (Array.isArray(body.areas)) {
      for (const a of body.areas) {
        const s = asTrimmedString(a);
        if (s) rawAreas.push(s);
      }
    }
    const singleArea = asTrimmedString(body.area);
    if (singleArea) rawAreas.push(singleArea);
    const uniqueAreas = Array.from(
      new Map(rawAreas.map((a) => [a.toLowerCase(), a])).values(),
    );

    if (roleRaw === 'installer') {
      sendJson(res, 400, {
        error:
          'Akun installer tidak dibuat melalui Kelola Staff. Gunakan menu Management Installer (khusus role leader).',
      });
      return;
    }
    if (!STAFF_ROLES.has(roleRaw)) {
      sendJson(res, 400, {
        error: 'Peran staff harus salah satu dari: superadmin, dispatch, atau leader.',
      });
      return;
    }
    if (!fullName) {
      sendJson(res, 400, { error: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!USERNAME_RE.test(username)) {
      sendJson(res, 400, {
        error: 'Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
      });
      return;
    }
    if (await isUsernameTaken(username)) {
      const suggestion = await suggestUniqueUsername(username);
      sendJson(res, 409, {
        error: `Username '${username}' sudah digunakan. Saran: ${suggestion}`,
        suggestion,
      });
      return;
    }

    const email = rawEmail || `${username}@${STAFF_EMAIL_DOMAIN}`;
    if (!EMAIL_RE.test(email)) {
      sendJson(res, 400, { error: 'Format email utama tidak valid.' });
      return;
    }
    if (altEmail && !EMAIL_RE.test(altEmail)) {
      sendJson(res, 400, { error: 'Format email alternatif tidak valid.' });
      return;
    }

    const pwErr = validatePasswordPair(password, confirmPassword);
    if (pwErr) {
      sendJson(res, 400, { error: pwErr });
      return;
    }

    if (roleRaw === 'leader') {
      if (!contractorId) {
        sendJson(res, 400, { error: 'Kontraktor wajib dipilih untuk peran leader.' });
        return;
      }
      if (uniqueAreas.length === 0) {
        sendJson(res, 400, { error: 'Area wajib diisi untuk peran leader (masuk leader_scopes).' });
        return;
      }

      // Cek konflik leader_scopes (contractor_id, area) sebelum membuat user auth
      let conflicts: Array<{
        contractorId: string;
        contractorName: string;
        area: string;
        currentLeaderId: string;
        currentLeaderName: string;
      }> = [];
      try {
        conflicts = await findLeaderScopeConflicts(
          uniqueAreas.map((area) => ({ contractor_id: contractorId, area })),
        );
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Gagal memeriksa leader_scopes.',
        });
        return;
      }

      if (conflicts.length > 0) {
        const conflictingAreas = conflicts.map((c) => c.area);
        const detail = conflicts
          .map((c) => `${c.area} (dipegang ${c.currentLeaderName})`)
          .join(', ');
        sendJson(res, 409, {
          error: `Penyimpanan ditolak karena area sudah dipegang leader lain: ${detail}.`,
          conflictingAreas,
          conflicts,
        });
        return;
      }
    }

    const appMetadata: Record<string, unknown> = {
      must_change_password: mustChangePassword,
    };
    if (altEmail) {
      appMetadata.email_alternatif = altEmail;
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: appMetadata,
      user_metadata: {
        full_name: fullName,
        username,
        ...(phone ? { phone } : {}),
      },
    });

    if (createError || !created?.user) {
      const msg = createError?.message || 'Gagal membuat akun baru.';
      sendJson(res, isUniqueConstraintError(msg) ? 409 : 400, {
        error: isUniqueConstraintError(msg)
          ? 'Email atau akun tersebut sudah terdaftar.'
          : msg,
      });
      return;
    }

    const newUserId = created.user.id;
    const primaryArea = uniqueAreas.length > 0 ? uniqueAreas.join(', ') : null;

    const profilePayload: Record<string, unknown> = {
      id: newUserId,
      [schema.nameColumn]: fullName,
      [schema.usernameColumn]: username,
      [schema.emailColumn]: email,
      [schema.roleColumn]: roleRaw,
      [schema.contractorIdColumn]: contractorId,
      [schema.areaColumn]: roleRaw === 'leader' ? primaryArea : (uniqueAreas[0] || null),
      [schema.activeColumn]: active,
    };
    if (phone) profilePayload[schema.phoneColumn] = phone;
    if (quota !== null) profilePayload[schema.quotaColumn] = quota;

    const { error: profileErr } = await upsertProfileWithFallback(profilePayload);
    if (profileErr) {
      await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
      sendJson(res, isUniqueConstraintError(profileErr.message) ? 409 : 500, {
        error: isUniqueConstraintError(profileErr.message)
          ? 'Username atau email sudah digunakan pada database.'
          : `Gagal menyimpan profil pengguna baru: ${profileErr.message}`,
      });
      return;
    }

    if (roleRaw === 'leader' && contractorId && uniqueAreas.length > 0) {
      const scopeRows = uniqueAreas.map((area) => ({
        leader_id: newUserId,
        contractor_id: contractorId,
        area,
      }));
      const { error: scopeInsertErr } = await admin
        .from(schema.leaderScopesTable)
        .insert(scopeRows);

      if (scopeInsertErr) {
        // Rollback profil dan auth user agar tidak meninggalkan data yatim
        try {
          await admin.from(schema.profilesTable).delete().eq('id', newUserId);
        } catch {
          // Abaikan error rollback profil
        }
        await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
        sendJson(res, isUniqueConstraintError(scopeInsertErr.message) ? 409 : 500, {
          error: isUniqueConstraintError(scopeInsertErr.message)
            ? 'Kombinasi kontraktor + area sudah memiliki leader.'
            : `Gagal menyimpan leader_scopes: ${scopeInsertErr.message}`,
        });
        return;
      }
    }

    await writeAuditLog(caller.userId, 'create_staff', {
      target_user_id: newUserId,
      target_username: username,
      target_email: email,
      role: roleRaw,
      contractor_id: contractorId,
      areas: uniqueAreas,
      active,
      must_change_password: mustChangePassword,
    });

    sendJson(res, 201, {
      ok: true,
      user: {
        id: newUserId,
        fullName,
        username,
        email,
        altEmail: altEmail || null,
        phone: phone || null,
        role: roleRaw,
        contractorId,
        area: primaryArea,
        active,
        mustChangePassword,
      },
    });
    return;
  }

  // 4) MANAGEMENT INSTALLER — Buat akun installer (leader ONLY!)
  if (action === 'create_installer') {
    if (caller.role !== 'leader') {
      sendJson(res, 403, {
        error: 'Hanya leader yang dapat membuat akun installer baru. Superadmin hanya dapat melihat, mengedit, mereset, atau menonaktifkan.',
      });
      return;
    }

    const callerScopes = await fetchLeaderScopesFor(caller.userId);
    if (callerScopes.length === 0) {
      sendJson(res, 403, {
        error: 'Anda belum memiliki cakupan (leader_scopes). Hubungi superadmin untuk menambahkan kontraktor dan area Anda.',
      });
      return;
    }

    const fullName = asTrimmedString(body.fullName);
    const rawUsername = asTrimmedString(body.username);
    const username = normalizeUsername(rawUsername || slugifyUsername(fullName));
    const phone = asTrimmedString(body.phone);
    const rawEmail = asTrimmedString(body.email).toLowerCase();
    const contractorId = asNullableUuid(body.contractorId);
    const area = asTrimmedString(body.area);
    const active = body.active !== undefined ? Boolean(body.active) : true;
    const quota = asOptionalQuota(body.quota);
    const method = asTrimmedString(body.method).toLowerCase() === 'token' ? 'token' : 'password';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const mustChangePassword =
      method === 'token'
        ? true
        : body.mustChangePassword !== undefined
          ? Boolean(body.mustChangePassword)
          : true;

    if (!fullName) {
      sendJson(res, 400, { error: 'Nama lengkap installer wajib diisi.' });
      return;
    }
    if (!USERNAME_RE.test(username)) {
      sendJson(res, 400, {
        error: 'Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
      });
      return;
    }
    if (!phone) {
      sendJson(res, 400, { error: 'Nomor WhatsApp installer wajib diisi.' });
      return;
    }
    if (!contractorId || !area) {
      sendJson(res, 400, { error: 'Kontraktor dan area wajib dipilih dari scope Anda.' });
      return;
    }
    if (!isExactScopeMatch(callerScopes, contractorId, area)) {
      sendJson(res, 403, {
        error: 'Kombinasi kontraktor dan area tidak termasuk dalam leader_scopes Anda.',
      });
      return;
    }
    if (await isUsernameTaken(username)) {
      const suggestion = await suggestUniqueUsername(username);
      sendJson(res, 409, {
        error: `Username '${username}' sudah digunakan. Saran: ${suggestion}`,
        suggestion,
      });
      return;
    }

    const email = rawEmail || `${username}@${INSTALLER_EMAIL_DOMAIN}`;
    if (!EMAIL_RE.test(email)) {
      sendJson(res, 400, { error: 'Format email installer tidak valid.' });
      return;
    }

    let initialPassword = '';
    if (method === 'password') {
      const pwErr = validatePasswordPair(password, confirmPassword);
      if (pwErr) {
        sendJson(res, 400, { error: pwErr });
        return;
      }
      initialPassword = password;
    } else {
      // Untuk metode token aktivasi, gunakan password acak kuat internal yang tidak pernah dikembalikan atau dilog
      initialPassword = generateSecurePassword(32);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
      app_metadata: {
        must_change_password: mustChangePassword,
      },
      user_metadata: {
        full_name: fullName,
        username,
        phone,
      },
    });

    if (createError || !created?.user) {
      const msg = createError?.message || 'Gagal membuat akun installer.';
      sendJson(res, isUniqueConstraintError(msg) ? 409 : 400, {
        error: isUniqueConstraintError(msg)
          ? 'Email installer tersebut sudah terdaftar.'
          : msg,
      });
      return;
    }

    const newUserId = created.user.id;
    const profilePayload: Record<string, unknown> = {
      id: newUserId,
      [schema.nameColumn]: fullName,
      [schema.usernameColumn]: username,
      [schema.emailColumn]: email,
      [schema.roleColumn]: 'installer',
      [schema.contractorIdColumn]: contractorId,
      [schema.areaColumn]: area,
      [schema.phoneColumn]: phone,
      [schema.activeColumn]: active,
    };
    if (quota !== null) profilePayload[schema.quotaColumn] = quota;

    const { error: profileErr } = await upsertProfileWithFallback(profilePayload);
    if (profileErr) {
      await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
      sendJson(res, isUniqueConstraintError(profileErr.message) ? 409 : 500, {
        error: isUniqueConstraintError(profileErr.message)
          ? 'Username atau email sudah digunakan pada database.'
          : `Gagal menyimpan profil installer: ${profileErr.message}`,
      });
      return;
    }

    let recoveryToken = null;
    if (method === 'token') {
      const tokenRes = await buildRecoveryTokenResult(
        req,
        newUserId,
        email,
        username,
        fullName,
        'installer',
      );
      if (tokenRes.error || !tokenRes.data) {
        // Rollback jika token aktivasi gagal dibuat
        try {
          await admin.from(schema.profilesTable).delete().eq('id', newUserId);
        } catch {
          // Abaikan error rollback profil
        }
        await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
        sendJson(res, 500, {
          error: `Gagal membuat token aktivasi: ${tokenRes.error || 'Tidak diketahui'}`,
        });
        return;
      }
      recoveryToken = tokenRes.data;
    }

    await writeAuditLog(caller.userId, 'create_installer', {
      target_user_id: newUserId,
      target_username: username,
      target_email: email,
      contractor_id: contractorId,
      area,
      active,
      method,
      must_change_password: mustChangePassword,
    });

    sendJson(res, 201, {
      ok: true,
      user: {
        id: newUserId,
        fullName,
        username,
        email,
        phone,
        role: 'installer',
        contractorId,
        area,
        active,
        mustChangePassword,
      },
      recoveryToken,
    });
    return;
  }

  // 5) Edit profil akun
  if (action === 'update_user') {
    const userId = asTrimmedString(body.userId);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    const fullName = asTrimmedString(body.fullName);
    const usernameProvided = Object.prototype.hasOwnProperty.call(body, 'username');
    const normalizedNewUsername = usernameProvided
      ? normalizeUsername(asTrimmedString(body.username))
      : '';
    const emailProvided = Object.prototype.hasOwnProperty.call(body, 'email');
    const newEmail = emailProvided ? asTrimmedString(body.email).toLowerCase() : '';
    const altEmailProvided = Object.prototype.hasOwnProperty.call(body, 'altEmail');
    const newAltEmail = altEmailProvided ? asTrimmedString(body.altEmail).toLowerCase() : '';
    const phoneProvided = Object.prototype.hasOwnProperty.call(body, 'phone');
    const newPhone = phoneProvided ? asTrimmedString(body.phone) : '';
    const areaProvided = Object.prototype.hasOwnProperty.call(body, 'area');
    const newArea = areaProvided ? asTrimmedString(body.area) : '';
    const activeProvided = Object.prototype.hasOwnProperty.call(body, 'active');
    const newActive = activeProvided ? Boolean(body.active) : undefined;
    const mustChangeProvided = Object.prototype.hasOwnProperty.call(body, 'mustChangePassword');
    const newMustChange = mustChangeProvided ? Boolean(body.mustChangePassword) : undefined;
    const quotaProvided = Object.prototype.hasOwnProperty.call(body, 'quota');
    const quota = asOptionalQuota(body.quota);

    const requestedRoleRaw = asTrimmedString(body.role).toLowerCase() as AppRole;
    const nextRole: AppRole =
      caller.role === 'leader'
        ? 'installer'
        : requestedRoleRaw && VALID_ROLES.has(requestedRoleRaw)
          ? requestedRoleRaw
          : ctx.targetRole;

    if (caller.role === 'superadmin' && userId === caller.userId && nextRole !== 'superadmin') {
      sendJson(res, 400, {
        error: 'Anda tidak dapat menurunkan peran akun superadmin Anda sendiri.',
      });
      return;
    }
    if (caller.role === 'superadmin' && userId === caller.userId && newActive === false) {
      sendJson(res, 400, {
        error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.',
      });
      return;
    }

    const contractorId = Object.prototype.hasOwnProperty.call(body, 'contractorId')
      ? body.contractorId === '' || body.contractorId === null
        ? null
        : asNullableUuid(body.contractorId)
      : ctx.targetContractorId;

    const effectiveArea = areaProvided ? newArea : (ctx.targetArea ?? '');

    if (caller.role === 'leader') {
      if (!contractorId || !effectiveArea || !isExactScopeMatch(ctx.callerScopes, contractorId, effectiveArea)) {
        sendJson(res, 403, {
          error: 'Perubahan kontraktor/area installer harus berada di dalam leader_scopes Anda.',
        });
        return;
      }
      if (phoneProvided && !newPhone) {
        sendJson(res, 400, { error: 'Nomor WhatsApp installer wajib diisi.' });
        return;
      }
    }

    if (usernameProvided && normalizedNewUsername) {
      if (!USERNAME_RE.test(normalizedNewUsername)) {
        sendJson(res, 400, {
          error: 'Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
        });
        return;
      }
      if (await isUsernameTaken(normalizedNewUsername, userId)) {
        sendJson(res, 409, { error: `Username '${normalizedNewUsername}' sudah digunakan.` });
        return;
      }
    }

    if (emailProvided && newEmail && !EMAIL_RE.test(newEmail)) {
      sendJson(res, 400, { error: 'Format email utama tidak valid.' });
      return;
    }
    if (altEmailProvided && newAltEmail && !EMAIL_RE.test(newAltEmail)) {
      sendJson(res, 400, { error: 'Format email alternatif tidak valid.' });
      return;
    }

    // Jika superadmin mengirim leaderScopes pada edit akun leader, validasi atomik sebelum update apa pun
    const leaderScopesProvided =
      caller.role === 'superadmin' &&
      nextRole === 'leader' &&
      Array.isArray(body.leaderScopes);
    const normalizedEditScopes: Array<{ contractor_id: string; area: string }> = [];
    if (leaderScopesProvided) {
      const seenKeys = new Set<string>();
      for (const item of body.leaderScopes as unknown[]) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const cid = asNullableUuid(obj.contractorId);
        const areaText = asTrimmedString(obj.area);
        if (!cid || !areaText) continue;
        const key = `${cid}::${areaText.toLowerCase()}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        normalizedEditScopes.push({ contractor_id: cid, area: areaText });
      }
      if (normalizedEditScopes.length === 0) {
        sendJson(res, 400, {
          error: 'Minimal satu kombinasi kontraktor dan area wajib dipilih untuk peran leader.',
        });
        return;
      }
      let scopeConflicts: Array<{
        contractorId: string;
        contractorName: string;
        area: string;
        currentLeaderId: string;
        currentLeaderName: string;
      }> = [];
      try {
        scopeConflicts = await findLeaderScopeConflicts(normalizedEditScopes, userId);
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Gagal memeriksa leader_scopes.',
        });
        return;
      }
      if (scopeConflicts.length > 0) {
        const detail = scopeConflicts
          .map((c) => `${c.contractorName} · ${c.area} (dipegang ${c.currentLeaderName})`)
          .join(', ');
        sendJson(res, 409, {
          error: `Seluruh perubahan ditolak karena area sudah dipegang leader lain: ${detail}.`,
          conflictingAreas: scopeConflicts.map((c) => c.area),
          conflicts: scopeConflicts,
        });
        return;
      }
    }

    const effectiveContractorIdForProfile = leaderScopesProvided
      ? normalizedEditScopes[0].contractor_id
      : contractorId;
    const effectiveAreaForProfile = leaderScopesProvided
      ? Array.from(
          new Map(normalizedEditScopes.map((s) => [s.area.toLowerCase(), s.area])).values(),
        ).join(', ')
      : areaProvided
        ? newArea || null
        : undefined;

    // Update profile
    const updatePayload: Record<string, unknown> = {
      [schema.roleColumn]: nextRole,
      [schema.contractorIdColumn]: effectiveContractorIdForProfile,
    };
    if (fullName) updatePayload[schema.nameColumn] = fullName;
    if (usernameProvided && normalizedNewUsername) {
      updatePayload[schema.usernameColumn] = normalizedNewUsername;
    }
    if (emailProvided && newEmail) {
      updatePayload[schema.emailColumn] = newEmail;
    }
    if (effectiveAreaForProfile !== undefined) {
      updatePayload[schema.areaColumn] = effectiveAreaForProfile;
    }
    if (phoneProvided) {
      updatePayload[schema.phoneColumn] = newPhone || null;
    }
    if (activeProvided && newActive !== undefined) {
      updatePayload[schema.activeColumn] = newActive;
    }
    if (quotaProvided) {
      updatePayload[schema.quotaColumn] = quota;
    }

    const { error: updateProfileErr } = await updateProfileWithFallback(userId, updatePayload);
    if (updateProfileErr) {
      sendJson(res, isUniqueConstraintError(updateProfileErr.message) ? 409 : 500, {
        error: isUniqueConstraintError(updateProfileErr.message)
          ? 'Username atau email sudah digunakan pada database.'
          : `Gagal memperbarui data akun: ${updateProfileErr.message}`,
      });
      return;
    }

    if (leaderScopesProvided) {
      const { data: currentScopes, error: readScopesErr } = await admin
        .from(schema.leaderScopesTable)
        .select('leader_id, contractor_id, area')
        .eq('leader_id', userId);
      if (readScopesErr) {
        sendJson(res, 500, { error: `Profil tersimpan, tetapi gagal membaca leader_scopes: ${readScopesErr.message}` });
        return;
      }
      const existingRows = (currentScopes ?? []) as Array<{
        leader_id: string;
        contractor_id: string;
        area: string;
      }>;
      const toDelete = existingRows.filter(
        (row) =>
          !normalizedEditScopes.some(
            (target) =>
              target.contractor_id === row.contractor_id &&
              target.area.trim().toLowerCase() === row.area.trim().toLowerCase(),
          ),
      );
      for (const row of toDelete) {
        const { error: delErr } = await admin
          .from(schema.leaderScopesTable)
          .delete()
          .eq('contractor_id', row.contractor_id)
          .eq('area', row.area)
          .eq('leader_id', userId);
        if (delErr) {
          sendJson(res, 500, { error: `Gagal memperbarui leader_scopes lama: ${delErr.message}` });
          return;
        }
      }
      const upsertRows = normalizedEditScopes.map((s) => ({
        leader_id: userId,
        contractor_id: s.contractor_id,
        area: s.area,
      }));
      const { error: upsertErr } = await admin
        .from(schema.leaderScopesTable)
        .upsert(upsertRows, { onConflict: 'contractor_id,area' });
      if (upsertErr) {
        sendJson(res, isUniqueConstraintError(upsertErr.message) ? 409 : 500, {
          error: isUniqueConstraintError(upsertErr.message)
            ? 'Sebagian area sudah dipegang leader lain.'
            : `Gagal menyimpan leader_scopes: ${upsertErr.message}`,
        });
        return;
      }
    }

    // Update auth.users (email, user_metadata, app_metadata)
    const existingAppMeta =
      ctx.targetAuthUser.app_metadata && typeof ctx.targetAuthUser.app_metadata === 'object'
        ? { ...(ctx.targetAuthUser.app_metadata as Record<string, unknown>) }
        : {};
    const existingUserMeta =
      ctx.targetAuthUser.user_metadata && typeof ctx.targetAuthUser.user_metadata === 'object'
        ? { ...(ctx.targetAuthUser.user_metadata as Record<string, unknown>) }
        : {};

    let authNeedsUpdate = false;
    const authUpdate: {
      email?: string;
      email_confirm?: boolean;
      app_metadata?: Record<string, unknown>;
      user_metadata?: Record<string, unknown>;
    } = {};

    if (emailProvided && newEmail && newEmail !== (ctx.targetAuthUser.email || '').toLowerCase()) {
      authUpdate.email = newEmail;
      authUpdate.email_confirm = true;
      authNeedsUpdate = true;
    }
    if (altEmailProvided && caller.role === 'superadmin') {
      if (newAltEmail) existingAppMeta.email_alternatif = newAltEmail;
      else delete existingAppMeta.email_alternatif;
      authUpdate.app_metadata = existingAppMeta;
      authNeedsUpdate = true;
    }
    if (mustChangeProvided && newMustChange !== undefined) {
      existingAppMeta.must_change_password = newMustChange;
      authUpdate.app_metadata = existingAppMeta;
      authNeedsUpdate = true;
    }
    if (fullName || (usernameProvided && normalizedNewUsername) || phoneProvided) {
      if (fullName) existingUserMeta.full_name = fullName;
      if (usernameProvided && normalizedNewUsername) {
        existingUserMeta.username = normalizedNewUsername;
      }
      if (phoneProvided) existingUserMeta.phone = newPhone || null;
      authUpdate.user_metadata = existingUserMeta;
      authNeedsUpdate = true;
    }

    if (authNeedsUpdate) {
      const { error: authErr } = await admin.auth.admin.updateUserById(userId, authUpdate);
      if (authErr) {
        sendJson(res, 500, { error: `Profil tersimpan, tetapi gagal memperbarui akun auth: ${authErr.message}` });
        return;
      }
    }

    if (activeProvided && newActive === false) {
      await endUserSessionsServer(userId, caller.userId, req).catch(() => undefined);
    }

    await writeAuditLog(caller.userId, 'update_user', {
      target_user_id: userId,
      role: nextRole,
      contractor_id: contractorId,
      area: areaProvided ? newArea : undefined,
      active_updated: activeProvided,
      quota_updated: quotaProvided,
    });

    sendJson(res, 200, { ok: true });
    return;
  }

  // 6) Aktifkan / nonaktifkan akun
  if (action === 'set_active') {
    const userId = asTrimmedString(body.userId);
    const active = Boolean(body.active);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    if (userId === caller.userId && !active) {
      sendJson(res, 400, { error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }

    const { error } = await admin
      .from(schema.profilesTable)
      .update({ [schema.activeColumn]: active })
      .eq('id', userId);

    if (error) {
      sendJson(res, 500, { error: `Gagal mengubah status aktif akun: ${error.message}` });
      return;
    }

    if (!active) {
      await endUserSessionsServer(userId, caller.userId, req).catch(() => undefined);
    }

    await writeAuditLog(caller.userId, active ? 'activate_user' : 'deactivate_user', {
      target_user_id: userId,
      active,
    });

    sendJson(res, 200, { ok: true, active });
    return;
  }

  // 7) Reset password satuan (manual min 8 karakter tanpa spasi, atau acak CSPRNG tampil sekali)
  if (action === 'reset_password') {
    const userId = asTrimmedString(body.userId);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    const manualPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const manualConfirm = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const isManual = manualPassword.length > 0 || manualConfirm.length > 0;

    let finalPassword = '';
    if (isManual) {
      const pwErr = validatePasswordPair(manualPassword, manualConfirm);
      if (pwErr) {
        sendJson(res, 400, { error: pwErr });
        return;
      }
      finalPassword = manualPassword;
    } else {
      finalPassword = generateSecurePassword(16);
    }

    const targetMeta =
      ctx.targetAuthUser.app_metadata && typeof ctx.targetAuthUser.app_metadata === 'object'
        ? (ctx.targetAuthUser.app_metadata as Record<string, unknown>)
        : {};

    const { error: resetError } = await admin.auth.admin.updateUserById(userId, {
      password: finalPassword,
      app_metadata: {
        ...targetMeta,
        must_change_password: true,
      },
    });

    if (resetError) {
      sendJson(res, 500, { error: 'Gagal mereset kata sandi pengguna.' });
      return;
    }

    if (userId !== caller.userId) {
      await endUserSessionsServer(userId, caller.userId, req).catch(() => undefined);
    }

    const fullName =
      typeof ctx.targetProfile?.[schema.nameColumn] === 'string'
        ? String(ctx.targetProfile[schema.nameColumn])
        : null;
    const username =
      typeof ctx.targetProfile?.[schema.usernameColumn] === 'string'
        ? String(ctx.targetProfile[schema.usernameColumn])
        : null;

    await writeAuditLog(caller.userId, 'reset_password', {
      target_user_id: userId,
      mode: isManual ? 'manual' : 'generated',
    });

    sendJson(res, 200, {
      ok: true,
      mode: isManual ? 'manual' : 'generated',
      credential: isManual
        ? null
        : {
            userId,
            email: ctx.targetAuthUser.email ?? '',
            username,
            fullName,
            role: ctx.targetRole,
            temporaryPassword: finalPassword,
          },
    });
    return;
  }

  // 8) Token reset sekali pakai (generateLink recovery)
  if (action === 'generate_reset_token') {
    const userId = asTrimmedString(body.userId);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    const email = ctx.targetAuthUser.email;
    if (!email) {
      sendJson(res, 400, { error: 'Akun ini tidak memiliki email valid untuk generateLink.' });
      return;
    }

    const fullName =
      typeof ctx.targetProfile?.[schema.nameColumn] === 'string'
        ? String(ctx.targetProfile[schema.nameColumn])
        : null;
    const username =
      typeof ctx.targetProfile?.[schema.usernameColumn] === 'string'
        ? String(ctx.targetProfile[schema.usernameColumn])
        : null;

    const existingMeta =
      ctx.targetAuthUser.app_metadata && typeof ctx.targetAuthUser.app_metadata === 'object'
        ? (ctx.targetAuthUser.app_metadata as Record<string, unknown>)
        : {};

    await admin.auth.admin.updateUserById(userId, {
      app_metadata: {
        ...existingMeta,
        must_change_password: true,
      },
    });

    const tokenRes = await buildRecoveryTokenResult(
      req,
      userId,
      email,
      username,
      fullName,
      ctx.targetRole,
    );
    if (tokenRes.error || !tokenRes.data) {
      sendJson(res, 500, {
        error: `Gagal membuat token reset sekali pakai: ${tokenRes.error || 'Tidak diketahui'}`,
      });
      return;
    }

    await writeAuditLog(caller.userId, 'generate_reset_token', {
      target_user_id: userId,
    });

    sendJson(res, 200, {
      ok: true,
      recoveryToken: tokenRes.data,
    });
    return;
  }

  // 9) Akhiri sesi pengguna (end_sessions RPC + force_logout_at)
  if (action === 'end_sessions' || action === 'force_logout_user') {
    const userId = asTrimmedString(body.userId);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    const result = await endUserSessionsServer(userId, caller.userId, req);

    await writeAuditLog(
      caller.userId,
      action === 'force_logout_user' ? 'force_logout' : 'end_sessions',
      {
        target_user_id: userId,
        rpc_called: result.rpcCalled,
        force_logout_at: result.forceLogoutAt,
      },
    );

    sendJson(res, 200, {
      ok: true,
      userId,
      rpcCalled: result.rpcCalled,
      forceLogoutAt: result.forceLogoutAt,
    });
    return;
  }

  // 10) Hapus akun (jika sudah punya riwayat -> hanya nonaktifkan!)
  if (action === 'delete_user') {
    const userId = asTrimmedString(body.userId);
    const ctx = await authorizeTargetAccess(caller, userId, res);
    if (!ctx) return;

    if (userId === caller.userId) {
      sendJson(res, 400, { error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
      return;
    }

    const historyReasons = await checkUserOperationalHistory(userId);
    if (historyReasons.length > 0) {
      await admin
        .from(schema.profilesTable)
        .update({ [schema.activeColumn]: false })
        .eq('id', userId);
      await endUserSessionsServer(userId, caller.userId, req).catch(() => undefined);

      await writeAuditLog(caller.userId, 'deactivate_user', {
        target_user_id: userId,
        reason: 'has_history_instead_of_delete',
        history: historyReasons,
      });

      sendJson(res, 200, {
        ok: true,
        mode: 'deactivated',
        reasons: historyReasons,
        message: `Akun memiliki riwayat operasional (${historyReasons.join(', ')}), sehingga tidak dihapus melainkan dinonaktifkan.`,
      });
      return;
    }

    await admin.from(schema.leaderScopesTable).delete().eq('leader_id', userId);
    await admin.from(schema.profilesTable).delete().eq('id', userId);
    const { error: deleteErr } = await admin.auth.admin.deleteUser(userId);
    if (deleteErr) {
      sendJson(res, 500, { error: `Gagal menghapus akun autentikasi: ${deleteErr.message}` });
      return;
    }

    await writeAuditLog(caller.userId, 'delete_user', {
      target_user_id: userId,
      target_role: ctx.targetRole,
    });

    sendJson(res, 200, {
      ok: true,
      mode: 'deleted',
      message: 'Akun tanpa riwayat berhasil dihapus secara permanen.',
    });
    return;
  }

  // 11) Reset password massal (superadmin ONLY, kecualikan diri sendiri)
  if (action === 'bulk_reset_passwords') {
    if (caller.role !== 'superadmin') {
      sendJson(res, 403, { error: 'Hanya superadmin yang dapat melakukan reset massal.' });
      return;
    }

    const rawIds = Array.isArray(body.userIds) ? body.userIds : [];
    const uniqueIds = Array.from(
      new Set(
        rawIds
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter((id) => UUID_RE.test(id)),
      ),
    );

    const excludedSelf = uniqueIds.includes(caller.userId);
    const targetIds = uniqueIds.filter((id) => id !== caller.userId);

    if (targetIds.length === 0) {
      sendJson(res, 400, {
        error: excludedSelf
          ? 'Reset massal tidak menyertakan akun Anda sendiri. Pilih minimal satu staff lain.'
          : 'Pilih minimal satu akun staff untuk reset password massal.',
      });
      return;
    }
    if (targetIds.length > 500) {
      sendJson(res, 400, { error: 'Maksimal 500 akun per proses reset massal.' });
      return;
    }

    const [authUsers, profilesRes] = await Promise.all([
      listAllAuthUsers(),
      admin
        .from(schema.profilesTable)
        .select(`id, ${schema.nameColumn}, ${schema.usernameColumn}, ${schema.roleColumn}`)
        .in('id', targetIds),
    ]);

    const authMap = new Map<string, User>();
    for (const u of authUsers) authMap.set(u.id, u);
    const profileMap = new Map<string, Record<string, unknown>>();
    for (const row of (profilesRes.data ?? []) as unknown as Array<Record<string, unknown>>) {
      profileMap.set(String(row.id), row);
    }

    const credentials: Array<{
      userId: string;
      email: string;
      username: string | null;
      fullName: string | null;
      role: AppRole;
      temporaryPassword: string;
    }> = [];
    const failed: Array<{ userId: string; email: string; reason: string }> = [];

    for (const userId of targetIds) {
      const authUser = authMap.get(userId);
      if (!authUser) {
        failed.push({ userId, email: '', reason: 'Akun autentikasi tidak ditemukan.' });
        continue;
      }

      const targetMeta =
        authUser.app_metadata && typeof authUser.app_metadata === 'object'
          ? (authUser.app_metadata as Record<string, unknown>)
          : {};

      const temporaryPassword = generateSecurePassword(16);
      const { error: resetError } = await admin.auth.admin.updateUserById(userId, {
        password: temporaryPassword,
        app_metadata: {
          ...targetMeta,
          must_change_password: true,
        },
      });

      if (resetError) {
        failed.push({
          userId,
          email: authUser.email ?? '',
          reason: resetError.message,
        });
        continue;
      }

      await endUserSessionsServer(userId, caller.userId, req).catch(() => undefined);

      const row = profileMap.get(userId);
      const rawRole =
        typeof row?.[schema.roleColumn] === 'string'
          ? (row[schema.roleColumn] as string).toLowerCase()
          : 'installer';
      const role: AppRole = VALID_ROLES.has(rawRole as AppRole)
        ? (rawRole as AppRole)
        : 'installer';

      credentials.push({
        userId,
        email: authUser.email ?? '',
        username:
          typeof row?.[schema.usernameColumn] === 'string'
            ? String(row[schema.usernameColumn])
            : null,
        fullName:
          typeof row?.[schema.nameColumn] === 'string' ? String(row[schema.nameColumn]) : null,
        role,
        temporaryPassword,
      });
    }

    await writeAuditLog(caller.userId, 'bulk_reset_password', {
      total_requested: targetIds.length,
      succeeded: credentials.length,
      failed: failed.length,
      excluded_self: excludedSelf,
    });

    sendJson(res, 200, { ok: true, credentials, failed, excludedSelf });
    return;
  }

  // 12) Simpan leader_scopes (superadmin ONLY, PK: contractor_id, area)
  if (action === 'save_leader_scopes') {
    if (caller.role !== 'superadmin') {
      sendJson(res, 403, { error: 'Hanya superadmin yang dapat mengubah leader_scopes.' });
      return;
    }

    const leaderId = asTrimmedString(body.leaderId);
    const allowReassign = Boolean(body.allowReassign);
    const rawScopes = Array.isArray(body.scopes) ? body.scopes : [];

    if (!UUID_RE.test(leaderId)) {
      sendJson(res, 400, { error: 'ID leader tidak valid.' });
      return;
    }

    const { data: leaderProfile } = await admin
      .from(schema.profilesTable)
      .select(`id, ${schema.roleColumn}`)
      .eq('id', leaderId)
      .maybeSingle();

    const leaderRole = String(
      (leaderProfile as Record<string, unknown> | null)?.[schema.roleColumn] ?? '',
    ).toLowerCase();

    if (!leaderProfile || leaderRole !== 'leader') {
      sendJson(res, 400, { error: 'Pengguna target harus memiliki peran leader.' });
      return;
    }

    const normalizedScopes: Array<{ contractor_id: string; area: string }> = [];
    const seenKeys = new Set<string>();
    for (const item of rawScopes) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const contractorId = asTrimmedString(obj.contractorId);
      const area = asTrimmedString(obj.area);
      if (!UUID_RE.test(contractorId) || !area) continue;
      const key = `${contractorId}::${area.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      normalizedScopes.push({ contractor_id: contractorId, area });
    }

    const { data: existingScopes, error: existingErr } = await admin
      .from(schema.leaderScopesTable)
      .select('leader_id, contractor_id, area');

    if (existingErr) {
      sendJson(res, 500, { error: `Gagal membaca leader_scopes: ${existingErr.message}` });
      return;
    }

    const existingList = (existingScopes ?? []) as Array<{
      leader_id: string;
      contractor_id: string;
      area: string;
    }>;

    const conflicts = normalizedScopes
      .map((target) => {
        const hit = existingList.find(
          (row) =>
            row.contractor_id === target.contractor_id &&
            row.area.trim().toLowerCase() === target.area.trim().toLowerCase() &&
            row.leader_id !== leaderId,
        );
        return hit
          ? {
              contractorId: hit.contractor_id,
              area: hit.area,
              currentLeaderId: hit.leader_id,
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (conflicts.length > 0 && !allowReassign) {
      const conflictLeaderIds = Array.from(new Set(conflicts.map((c) => c.currentLeaderId)));
      const { data: conflictProfiles } = await admin
        .from(schema.profilesTable)
        .select(`id, ${schema.nameColumn}`)
        .in('id', conflictLeaderIds);

      const { data: contractorsData } = await admin
        .from(schema.contractorsTable)
        .select('id, name');

      const leaderNameMap = new Map<string, string>();
      for (const p of (conflictProfiles ?? []) as unknown as Array<Record<string, unknown>>) {
        leaderNameMap.set(String(p.id), String(p[schema.nameColumn] ?? p.id));
      }
      const contractorNameMap = new Map<string, string>();
      for (const c of (contractorsData ?? []) as Array<{ id: string; name: string }>) {
        contractorNameMap.set(c.id, c.name);
      }

      sendJson(res, 409, {
        error: 'Sebagian kombinasi kontraktor dan area sudah ditugaskan ke leader lain.',
        conflicts: conflicts.map((c) => ({
          contractorId: c.contractorId,
          contractorName: contractorNameMap.get(c.contractorId) ?? c.contractorId,
          area: c.area,
          currentLeaderId: c.currentLeaderId,
          currentLeaderName: leaderNameMap.get(c.currentLeaderId) ?? c.currentLeaderId,
        })),
      });
      return;
    }

    const toDelete = existingList.filter(
      (row) =>
        row.leader_id === leaderId &&
        !normalizedScopes.some(
          (target) =>
            target.contractor_id === row.contractor_id &&
            target.area.trim().toLowerCase() === row.area.trim().toLowerCase(),
        ),
    );

    for (const row of toDelete) {
      const { error: delErr } = await admin
        .from(schema.leaderScopesTable)
        .delete()
        .eq('contractor_id', row.contractor_id)
        .eq('area', row.area)
        .eq('leader_id', leaderId);
      if (delErr) {
        sendJson(res, 500, { error: `Gagal menghapus scope lama: ${delErr.message}` });
        return;
      }
    }

    if (normalizedScopes.length > 0) {
      const upsertRows = normalizedScopes.map((s) => ({
        leader_id: leaderId,
        contractor_id: s.contractor_id,
        area: s.area,
      }));
      const { error: upsertErr } = await admin
        .from(schema.leaderScopesTable)
        .upsert(upsertRows, { onConflict: 'contractor_id,area' });

      if (upsertErr) {
        sendJson(res, 500, { error: `Gagal menyimpan leader_scopes: ${upsertErr.message}` });
        return;
      }
    }

    await writeAuditLog(caller.userId, 'update_leader_scopes', {
      leader_id: leaderId,
      scope_count: normalizedScopes.length,
      reassigned_conflicts: conflicts.length,
    });

    sendJson(res, 200, { ok: true, count: normalizedScopes.length });
    return;
  }

  sendJson(res, 400, { error: `Aksi '${action}' tidak dikenali.` });
}
