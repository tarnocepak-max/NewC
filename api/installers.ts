import type { User } from '@supabase/supabase-js';
import { getServerSchemaConfig, getSupabaseAdmin } from './_lib/supabaseAdmin.js';
import {
  readQuotaFromRow,
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

async function listAllAuthUsers(): Promise<User[]> {
  const admin = getSupabaseAdmin();
  const users: User[] = [];
  let page = 1;
  const perPage = 200;

  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    users.push(...data.users);
    if (data.users.length < perPage) break;
    page += 1;
  }

  return users;
}

function readPhoneFromRow(row: Record<string, unknown>): string | null {
  const candidates = ['phone', 'wa_number', 'phone_number', 'whatsapp', 'no_hp', 'telepon'];
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

/**
 * Mengembalikan daftar installer (beserta email auth.users untuk pencocokan Excel assign_wo).
 * Hanya dapat diakses oleh leader (terbatas pada contractor_id di leader_scopes) dan superadmin.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['GET'])) return;

  const caller = await requireAuth(req, res, ['leader', 'superadmin']);
  if (!caller) return;

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const [profilesRes, contractorsRes, authUsers, scopeRes] = await Promise.all([
    admin
      .from(schema.profilesTable)
      .select('*')
      .eq(schema.roleColumn, 'installer'),
    admin.from(schema.contractorsTable).select('id, name').order('name'),
    listAllAuthUsers(),
    caller.role === 'leader'
      ? admin
          .from(schema.leaderScopesTable)
          .select('contractor_id, area')
          .eq('leader_id', caller.userId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesRes.error) {
    sendJson(res, 500, {
      error: `Gagal membaca daftar installer: ${profilesRes.error.message}`,
    });
    return;
  }

  const contractorNameMap = new Map<string, string>();
  for (const c of (contractorsRes.data ?? []) as Array<{ id: string; name: string }>) {
    contractorNameMap.set(c.id, c.name);
  }

  const authMap = new Map<string, User>();
  for (const u of authUsers) authMap.set(u.id, u);

  const allowedContractorIds = new Set<string>();
  const leaderScopes = ((scopeRes.data ?? []) as Array<{
    contractor_id: string;
    area: string;
  }>).map((s) => {
    if (s.contractor_id) allowedContractorIds.add(s.contractor_id);
    return {
      contractorId: s.contractor_id,
      contractorName: contractorNameMap.get(s.contractor_id) ?? s.contractor_id,
      area: s.area,
    };
  });

  const rows = (profilesRes.data ?? []) as Array<Record<string, unknown>>;
  const installers = rows
    .map((row) => {
      const id = String(row.id ?? '');
      const authUser = authMap.get(id);
      const rawContractorId = row[schema.contractorIdColumn];
      const contractorId =
        typeof rawContractorId === 'string' && rawContractorId.trim()
          ? rawContractorId.trim()
          : null;
      const rawName = row[schema.nameColumn];
      const metaPhone =
        typeof authUser?.user_metadata?.phone === 'string' && authUser.user_metadata.phone.trim()
          ? authUser.user_metadata.phone.trim()
          : null;

      return {
        id,
        email: authUser?.email ?? (typeof row.email === 'string' ? row.email : ''),
        fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
        phone: readPhoneFromRow(row) ?? metaPhone ?? authUser?.phone ?? null,
        active: row[schema.activeColumn] === true,
        contractorId,
        contractorName: contractorId ? (contractorNameMap.get(contractorId) ?? null) : null,
        dailyQuota: readQuotaFromRow(row, schema.quotaColumn),
      };
    })
    .filter((item) => {
      if (caller.role === 'superadmin') return true;
      if (allowedContractorIds.size === 0) return false;
      return Boolean(item.contractorId && allowedContractorIds.has(item.contractorId));
    })
    .sort((a, b) => {
      const nameA = (a.fullName || a.email || '').toLowerCase();
      const nameB = (b.fullName || b.email || '').toLowerCase();
      return nameA.localeCompare(nameB, 'id');
    });

  sendJson(res, 200, {
    installers,
    leaderScopes,
  });
}
