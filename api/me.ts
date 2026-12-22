import { getServerSchemaConfig, getSupabaseAdmin } from './_lib/supabaseAdmin.js';
import {
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['GET'])) return;

  const caller = await requireAuth(
    req,
    res,
    ['superadmin', 'dispatch', 'leader', 'installer'],
    { allowInactive: true, allowMustChangePassword: true },
  );
  if (!caller) return;

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  let contractorName: string | null = null;
  if (caller.contractorId) {
    const { data: contractorRow } = await admin
      .from(schema.contractorsTable)
      .select('id, name')
      .eq('id', caller.contractorId)
      .maybeSingle();
    if (contractorRow && typeof (contractorRow as { name?: unknown }).name === 'string') {
      contractorName = (contractorRow as { name: string }).name;
    }
  }

  let leaderScopes: Array<{
    leaderId: string;
    contractorId: string;
    contractorName?: string;
    area: string;
  }> = [];

  if (caller.active && caller.role === 'leader') {
    const { data: scopeRows } = await admin
      .from(schema.leaderScopesTable)
      .select('leader_id, contractor_id, area')
      .eq('leader_id', caller.userId);

    const { data: contractorRows } = await admin
      .from(schema.contractorsTable)
      .select('id, name');

    const nameMap = new Map<string, string>();
    for (const c of (contractorRows ?? []) as Array<{ id: string; name: string }>) {
      nameMap.set(c.id, c.name);
    }

    leaderScopes = ((scopeRows ?? []) as Array<{
      leader_id: string;
      contractor_id: string;
      area: string;
    }>).map((s) => ({
      leaderId: s.leader_id,
      contractorId: s.contractor_id,
      contractorName: nameMap.get(s.contractor_id) ?? s.contractor_id,
      area: s.area,
    }));
  }

  sendJson(res, 200, {
    userId: caller.userId,
    email: caller.email,
    username: caller.username,
    fullName: caller.fullName,
    role: caller.role,
    active: caller.active,
    mustChangePassword: caller.mustChangePassword,
    contractorId: caller.contractorId,
    contractorName,
    area: caller.area,
    phone: caller.phone,
    altEmail: caller.altEmail,
    quota: caller.quota,
    leaderScopes,
  });
}
