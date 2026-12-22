import { randomInt } from 'node:crypto';
import type { User } from '@supabase/supabase-js';
import {
  getServerSchemaConfig,
  getSupabaseAdmin,
  type AppRole,
} from './_lib/supabaseAdmin.js';
import {
  readQuotaFromRow,
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*_-+=';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function generateTemporaryPassword(length = 14): string {
  const targetLen = Math.max(12, length);
  const chars: string[] = [
    UPPER[randomInt(UPPER.length)],
    LOWER[randomInt(LOWER.length)],
    DIGITS[randomInt(DIGITS.length)],
    SYMBOLS[randomInt(SYMBOLS.length)],
  ];
  for (let i = chars.length; i < targetLen; i += 1) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }
  // Fisher-Yates shuffle dengan CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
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
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(text) as unknown;
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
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
  try {
    const admin = getSupabaseAdmin();
    const schema = getServerSchemaConfig();
    await admin.from(schema.auditLogsTable).insert({
      user_id: userId,
      action,
      metadata: details,
    });
  } catch {
    // Fallback jika tabel audit_logs memakai kolom berbeda tanpa metadata jsonb
    try {
      const admin = getSupabaseAdmin();
      const schema = getServerSchemaConfig();
      await admin.from(schema.auditLogsTable).insert({
        user_id: userId,
        action,
      });
    } catch {
      // Jangan menggagalkan operasi utama jika pencatatan log mengalami kendala skema
    }
  }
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
  return lower.includes('column') && (lower.includes('does not exist') || lower.includes('could not find'));
}

async function handleList(req: ApiRequest, res: ApiResponse): Promise<void> {
  const caller = await requireAuth(req, res, ['superadmin']);
  if (!caller) return;

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const [authUsers, profilesRes, contractorsRes, scopesRes] = await Promise.all([
    listAllAuthUsers(),
    admin.from(schema.profilesTable).select('*'),
    admin.from(schema.contractorsTable).select('id, name').order('name', { ascending: true }),
    admin.from(schema.leaderScopesTable).select('leader_id, contractor_id, area'),
  ]);

  if (profilesRes.error) {
    sendJson(res, 500, { error: `Gagal memuat tabel profil: ${profilesRes.error.message}` });
    return;
  }

  const contractors = ((contractorsRes.data ?? []) as Array<{ id: string; name: string }>).map(
    (c) => ({ id: c.id, name: c.name }),
  );
  const contractorNameMap = new Map<string, string>();
  for (const c of contractors) contractorNameMap.set(c.id, c.name);

  const authMap = new Map<string, User>();
  for (const u of authUsers) authMap.set(u.id, u);

  const scopeMap = new Map<
    string,
    Array<{ leaderId: string; contractorId: string; contractorName?: string; area: string }>
  >();
  for (const raw of (scopesRes.data ?? []) as Array<{
    leader_id: string;
    contractor_id: string;
    area: string;
  }>) {
    const arr = scopeMap.get(raw.leader_id) ?? [];
    arr.push({
      leaderId: raw.leader_id,
      contractorId: raw.contractor_id,
      contractorName: contractorNameMap.get(raw.contractor_id) ?? raw.contractor_id,
      area: raw.area,
    });
    scopeMap.set(raw.leader_id, arr);
  }

  const profileRows = (profilesRes.data ?? []) as Array<Record<string, unknown>>;
  const seenIds = new Set<string>();

  const users = profileRows.map((row) => {
    const id = String(row.id ?? '');
    seenIds.add(id);
    const authUser = authMap.get(id);
    const rawRole = typeof row[schema.roleColumn] === 'string'
      ? (row[schema.roleColumn] as string).trim().toLowerCase()
      : 'installer';
    const role: AppRole = VALID_ROLES.has(rawRole as AppRole) ? (rawRole as AppRole) : 'installer';
    const rawName = row[schema.nameColumn];
    const contractorId =
      typeof row[schema.contractorIdColumn] === 'string' && row[schema.contractorIdColumn]
        ? String(row[schema.contractorIdColumn])
        : null;
    const appMeta =
      authUser?.app_metadata && typeof authUser.app_metadata === 'object'
        ? (authUser.app_metadata as Record<string, unknown>)
        : {};

    return {
      id,
      email: authUser?.email ?? (typeof row.email === 'string' ? row.email : ''),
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
  });

  // Sertakan pengguna auth yang mungkin belum memiliki baris profil (status nonaktif)
  for (const authUser of authUsers) {
    if (seenIds.has(authUser.id)) continue;
    const appMeta =
      authUser.app_metadata && typeof authUser.app_metadata === 'object'
        ? (authUser.app_metadata as Record<string, unknown>)
        : {};
    users.push({
      id: authUser.id,
      email: authUser.email ?? '',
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

  users.sort((a, b) => {
    const nameA = (a.fullName || a.email || '').toLowerCase();
    const nameB = (b.fullName || b.email || '').toLowerCase();
    return nameA.localeCompare(nameB, 'id');
  });

  const leaderScopes = ((scopesRes.data ?? []) as Array<{
    leader_id: string;
    contractor_id: string;
    area: string;
  }>).map((s) => ({
    leaderId: s.leader_id,
    contractorId: s.contractor_id,
    contractorName: contractorNameMap.get(s.contractor_id) ?? s.contractor_id,
    area: s.area,
  }));

  sendJson(res, 200, {
    users,
    contractors,
    leaderScopes,
    currentUserId: caller.userId,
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

  // 1) Aksi ganti password sendiri (terbuka untuk semua pengguna aktif, termasuk saat must_change_password = true)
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

    if (newPassword.length < 8) {
      sendJson(res, 400, { error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }
    if (newPassword.length > 128) {
      sendJson(res, 400, { error: 'Kata sandi baru terlalu panjang.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      sendJson(res, 400, { error: 'Konfirmasi kata sandi tidak cocok.' });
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

  // Semua aksi manajemen berikut hanya untuk superadmin aktif yang sudah menyelesaikan ganti password wajib
  const caller = await requireAuth(req, res, ['superadmin']);
  if (!caller) return;

  // 2) Buat akun baru
  if (action === 'create_user') {
    const email = asTrimmedString(body.email).toLowerCase();
    const fullName = asTrimmedString(body.fullName);
    const roleRaw = asTrimmedString(body.role).toLowerCase() as AppRole;
    const contractorId = asNullableUuid(body.contractorId);
    const quota = asOptionalQuota(body.quota);

    if (!EMAIL_RE.test(email)) {
      sendJson(res, 400, { error: 'Format email tidak valid.' });
      return;
    }
    if (!fullName) {
      sendJson(res, 400, { error: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!VALID_ROLES.has(roleRaw)) {
      sendJson(res, 400, { error: 'Peran tidak valid.' });
      return;
    }

    const temporaryPassword = generateTemporaryPassword(14);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      app_metadata: {
        must_change_password: true,
      },
      user_metadata: {
        full_name: fullName,
      },
    });

    if (createError || !created?.user) {
      sendJson(res, 400, {
        error: createError?.message || 'Gagal membuat akun baru.',
      });
      return;
    }

    const newUserId = created.user.id;
    const profilePayload: Record<string, unknown> = {
      id: newUserId,
      [schema.nameColumn]: fullName,
      [schema.roleColumn]: roleRaw,
      [schema.contractorIdColumn]: contractorId,
      [schema.activeColumn]: true,
    };

    if (quota !== null) {
      profilePayload[schema.quotaColumn] = quota;
    }

    let profileErr = (
      await admin.from(schema.profilesTable).upsert(profilePayload, { onConflict: 'id' })
    ).error;

    if (profileErr && quota !== null && isMissingColumnError(profileErr.message)) {
      delete profilePayload[schema.quotaColumn];
      profileErr = (
        await admin.from(schema.profilesTable).upsert(profilePayload, { onConflict: 'id' })
      ).error;
    }

    if (profileErr) {
      // Hapus user auth yang baru dibuat agar tidak meninggalkan akun yatim tanpa profil
      await admin.auth.admin.deleteUser(newUserId);
      sendJson(res, 500, {
        error: `Gagal menyimpan profil pengguna baru: ${profileErr.message}`,
      });
      return;
    }

    await writeAuditLog(caller.userId, 'create_user', {
      target_user_id: newUserId,
      target_email: email,
      role: roleRaw,
      contractor_id: contractorId,
      active: true,
    });

    sendJson(res, 201, {
      ok: true,
      credential: {
        userId: newUserId,
        email,
        fullName,
        role: roleRaw,
        temporaryPassword,
      },
    });
    return;
  }

  // 3) Ubah profil / peran / kontraktor / kuota
  if (action === 'update_user') {
    const userId = asTrimmedString(body.userId);
    const fullName = asTrimmedString(body.fullName);
    const roleRaw = asTrimmedString(body.role).toLowerCase() as AppRole;
    const contractorId = body.contractorId === '' || body.contractorId === null
      ? null
      : asNullableUuid(body.contractorId);
    const quotaProvided = Object.prototype.hasOwnProperty.call(body, 'quota');
    const quota = asOptionalQuota(body.quota);

    if (!UUID_RE.test(userId)) {
      sendJson(res, 400, { error: 'ID pengguna tidak valid.' });
      return;
    }
    if (!VALID_ROLES.has(roleRaw)) {
      sendJson(res, 400, { error: 'Peran tidak valid.' });
      return;
    }
    if (userId === caller.userId && roleRaw !== 'superadmin') {
      sendJson(res, 400, {
        error: 'Anda tidak dapat menurunkan peran akun superadmin Anda sendiri.',
      });
      return;
    }

    const updatePayload: Record<string, unknown> = {
      [schema.roleColumn]: roleRaw,
      [schema.contractorIdColumn]: contractorId,
    };
    if (fullName) {
      updatePayload[schema.nameColumn] = fullName;
    }
    if (quotaProvided) {
      updatePayload[schema.quotaColumn] = quota;
    }

    let updateRes = await admin
      .from(schema.profilesTable)
      .update(updatePayload)
      .eq('id', userId);

    if (updateRes.error && quotaProvided && isMissingColumnError(updateRes.error.message)) {
      delete updatePayload[schema.quotaColumn];
      updateRes = await admin
        .from(schema.profilesTable)
        .update(updatePayload)
        .eq('id', userId);
    }

    if (updateRes.error) {
      sendJson(res, 500, {
        error: `Gagal memperbarui data staff: ${updateRes.error.message}`,
      });
      return;
    }

    await writeAuditLog(caller.userId, 'update_user', {
      target_user_id: userId,
      role: roleRaw,
      contractor_id: contractorId,
      quota_updated: quotaProvided,
    });

    sendJson(res, 200, { ok: true });
    return;
  }

  // 4) Aktifkan / nonaktifkan akun
  if (action === 'set_active') {
    const userId = asTrimmedString(body.userId);
    const active = Boolean(body.active);

    if (!UUID_RE.test(userId)) {
      sendJson(res, 400, { error: 'ID pengguna tidak valid.' });
      return;
    }
    if (userId === caller.userId && !active) {
      sendJson(res, 400, {
        error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.',
      });
      return;
    }

    const { error } = await admin
      .from(schema.profilesTable)
      .update({ [schema.activeColumn]: active })
      .eq('id', userId);

    if (error) {
      sendJson(res, 500, {
        error: `Gagal mengubah status aktif akun: ${error.message}`,
      });
      return;
    }

    await writeAuditLog(caller.userId, active ? 'activate_user' : 'deactivate_user', {
      target_user_id: userId,
      active,
    });

    sendJson(res, 200, { ok: true, active });
    return;
  }

  // 5) Reset password satuan
  if (action === 'reset_password') {
    const userId = asTrimmedString(body.userId);
    if (!UUID_RE.test(userId)) {
      sendJson(res, 400, { error: 'ID pengguna tidak valid.' });
      return;
    }

    const { data: userLookup, error: lookupError } = await admin.auth.admin.getUserById(userId);
    if (lookupError || !userLookup?.user) {
      sendJson(res, 404, { error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const { data: profileRow } = await admin
      .from(schema.profilesTable)
      .select(`${schema.nameColumn}, ${schema.roleColumn}`)
      .eq('id', userId)
      .maybeSingle();

    const targetMeta =
      userLookup.user.app_metadata && typeof userLookup.user.app_metadata === 'object'
        ? (userLookup.user.app_metadata as Record<string, unknown>)
        : {};

    const temporaryPassword = generateTemporaryPassword(14);
    const { error: resetError } = await admin.auth.admin.updateUserById(userId, {
      password: temporaryPassword,
      app_metadata: {
        ...targetMeta,
        must_change_password: true,
      },
    });

    if (resetError) {
      sendJson(res, 500, { error: 'Gagal mereset kata sandi pengguna.' });
      return;
    }

    const row = profileRow as Record<string, unknown> | null;
    const rawRole = typeof row?.[schema.roleColumn] === 'string'
      ? (row[schema.roleColumn] as string).toLowerCase()
      : 'installer';
    const role: AppRole = VALID_ROLES.has(rawRole as AppRole) ? (rawRole as AppRole) : 'installer';
    const fullName =
      typeof row?.[schema.nameColumn] === 'string' ? (row[schema.nameColumn] as string) : null;

    await writeAuditLog(caller.userId, 'reset_password', {
      target_user_id: userId,
    });

    sendJson(res, 200, {
      ok: true,
      credential: {
        userId,
        email: userLookup.user.email ?? '',
        fullName,
        role,
        temporaryPassword,
      },
    });
    return;
  }

  // 6) Reset password massal (kecualikan akun superadmin pemanggil sendiri)
  if (action === 'bulk_reset_passwords') {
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
        .select(`id, ${schema.nameColumn}, ${schema.roleColumn}`)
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

      const temporaryPassword = generateTemporaryPassword(14);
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

      const row = profileMap.get(userId);
      const rawRole = typeof row?.[schema.roleColumn] === 'string'
        ? (row[schema.roleColumn] as string).toLowerCase()
        : 'installer';
      const role: AppRole = VALID_ROLES.has(rawRole as AppRole)
        ? (rawRole as AppRole)
        : 'installer';
      const fullName =
        typeof row?.[schema.nameColumn] === 'string' ? (row[schema.nameColumn] as string) : null;

      credentials.push({
        userId,
        email: authUser.email ?? '',
        fullName,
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

    sendJson(res, 200, {
      ok: true,
      credentials,
      failed,
      excludedSelf,
    });
    return;
  }

  // 7) Simpan cakupan leader_scopes (PK: contractor_id, area)
  if (action === 'save_leader_scopes') {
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

    // Cek konflik PK (contractor_id, area) yang sedang dipegang leader lain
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

    // Hapus scope milik leader ini yang tidak ada dalam daftar baru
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

    // Upsert scope baru berdasarkan PK (contractor_id, area)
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

  if (action === 'force_logout_user') {
    const targetUserId = asTrimmedString(body.userId);
    if (!targetUserId || !UUID_RE.test(targetUserId)) {
      sendJson(res, 400, { error: 'ID pengguna tidak valid.' });
      return;
    }

    const admin = getSupabaseAdmin();
    const { data: userLookup, error: lookupErr } = await admin.auth.admin.getUserById(targetUserId);
    if (lookupErr || !userLookup?.user) {
      sendJson(res, 404, { error: 'Akun pengguna tidak ditemukan.' });
      return;
    }

    const existingMeta =
      userLookup.user.app_metadata && typeof userLookup.user.app_metadata === 'object'
        ? (userLookup.user.app_metadata as Record<string, unknown>)
        : {};
    const forceLogoutAt = new Date().toISOString();

    const { error: updateErr } = await admin.auth.admin.updateUserById(targetUserId, {
      app_metadata: {
        ...existingMeta,
        force_logout_at: forceLogoutAt,
      },
    });
    if (updateErr) {
      sendJson(res, 500, { error: `Gagal mengakhiri sesi pengguna: ${updateErr.message}` });
      return;
    }

    // Jika superadmin memilih dirinya sendiri, cabut juga refresh token JWT aktif saat ini
    if (targetUserId === caller.userId) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
        const jwt = authHeader.slice(7).trim();
        if (jwt) {
          await admin.auth.admin.signOut(jwt, 'global').catch(() => undefined);
        }
      }
    }

    await writeAuditLog(caller.userId, 'force_logout', {
      target_user_id: targetUserId,
      target_email: userLookup.user.email ?? null,
      force_logout_at: forceLogoutAt,
    });

    sendJson(res, 200, {
      ok: true,
      userId: targetUserId,
      email: userLookup.user.email ?? null,
      forceLogoutAt,
    });
    return;
  }

  sendJson(res, 400, { error: `Aksi '${action}' tidak dikenali.` });
}
