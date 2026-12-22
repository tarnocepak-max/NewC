import {
  getServerSchemaConfig,
  getSupabaseUrl,
  isAdminConfigured,
} from './_lib/supabaseAdmin.js';
import {
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (!requireMethod(req, res, ['GET'])) return;

  const schema = getServerSchemaConfig();
  sendJson(res, 200, {
    ok: true,
    service: 'MoraJaws API',
    timezone: 'Asia/Jakarta',
    supabaseUrlConfigured: Boolean(getSupabaseUrl()),
    serviceRoleConfigured: isAdminConfigured(),
    schemaConfigured: Boolean(schema.profilesTable && schema.woTable),
    resendConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    resendFromConfigured: Boolean((process.env.RESEND_FROM_EMAIL || '').trim()),
    serverTimeIso: new Date().toISOString(),
  });
}
