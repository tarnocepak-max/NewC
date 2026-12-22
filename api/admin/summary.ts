import {
  getServerSchemaConfig,
  getSupabaseAdmin,
} from '../_lib/supabaseAdmin.js';
import {
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/authGuard.js';

/**
 * Contoh endpoint server terlindungi yang memakai service_role.
 * Wajib melewati requireAuth (verifikasi JWT + peran).
 * Akan aktif penuh setelah nama tabel WO dikonfirmasi dari SQL pengguna.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['GET'])) return;

  const caller = await requireAuth(req, res, ['superadmin', 'dispatch', 'leader']);
  if (!caller) return;

  const schema = getServerSchemaConfig();
  if (!schema.woTable) {
    sendJson(res, 503, {
      error:
        'Skema tabel Work Order belum dihubungkan (SUPABASE_WO_TABLE belum diisi). Kirim file SQL terlebih dahulu.',
    });
    return;
  }

  const admin = getSupabaseAdmin();
  const { count, error } = await admin
    .from(schema.woTable)
    .select('*', { count: 'exact', head: true });

  if (error) {
    sendJson(res, 500, {
      error: 'Gagal membaca ringkasan Work Order dari database.',
    });
    return;
  }

  sendJson(res, 200, {
    role: caller.role,
    totalWorkOrders: count ?? 0,
  });
}
