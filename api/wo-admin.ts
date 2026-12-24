import {
  getServerSchemaConfig,
  getSupabaseAdmin,
} from './_lib/supabaseAdmin.js';
import {
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asStr(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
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

async function writeAuditLog(
  userId: string,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    const schema = getServerSchemaConfig();
    const { error } = await admin.from(schema.auditLogsTable).insert({
      user_id: userId,
      action,
      metadata: details,
    });
    if (error) {
      await admin.from(schema.auditLogsTable).insert({
        user_id: userId,
        action,
      });
    }
  } catch {
    // Jangan blokir respons jika tabel audit_logs berbeda kolom
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  const caller = await requireAuth(req, res, ['superadmin']);
  if (!caller) return;

  const body = await readJsonBody(req);
  const action = asStr(body.action, 60);

  if (action !== 'permanent_delete_wo') {
    sendJson(res, 400, { error: `Aksi '${action}' tidak dikenali.` });
    return;
  }

  const woId = asStr(body.woId, 80);
  const confirmWoNumber = asStr(body.confirmWoNumber, 120);
  if (!woId || !UUID_RE.test(woId)) {
    sendJson(res, 400, { error: 'ID Work Order tidak valid.' });
    return;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  const { data: existingWo, error: fetchErr } = await admin
    .from(schema.woTable)
    .select('id, wo_number, customer_name, contractor_id, area, status, deleted_at')
    .eq('id', woId)
    .maybeSingle();

  if (fetchErr) {
    // Jika kolom deleted_at belum ada, coba baca ulang tanpa deleted_at
    const { data: fallbackWo, error: fallbackErr } = await admin
      .from(schema.woTable)
      .select('id, wo_number, customer_name, contractor_id, area, status')
      .eq('id', woId)
      .maybeSingle();

    if (fallbackErr || !fallbackWo) {
      sendJson(res, 404, { error: 'Work Order tidak ditemukan.' });
      return;
    }

    const fbNumber = asStr((fallbackWo as Record<string, unknown>).wo_number, 120);
    if (!confirmWoNumber || confirmWoNumber !== fbNumber) {
      sendJson(res, 400, {
        error: `Konfirmasi ketik tidak cocok. Ketik persis nomor WO "${fbNumber}".`,
      });
      return;
    }

    const { error: delErr } = await admin.from(schema.woTable).delete().eq('id', woId);
    if (delErr) {
      sendJson(res, 500, { error: `Gagal menghapus permanen WO: ${delErr.message}` });
      return;
    }

    await writeAuditLog(caller.userId, 'wo_permanent_delete', {
      wo_id: woId,
      wo_number: fbNumber,
      customer_name: (fallbackWo as Record<string, unknown>).customer_name ?? null,
    });

    sendJson(res, 200, { ok: true, woId, woNumber: fbNumber });
    return;
  }

  if (!existingWo) {
    sendJson(res, 404, { error: 'Work Order tidak ditemukan.' });
    return;
  }

  const row = existingWo as Record<string, unknown>;
  const woNumber = asStr(row.wo_number, 120);
  if (!confirmWoNumber || confirmWoNumber !== woNumber) {
    sendJson(res, 400, {
      error: `Konfirmasi ketik tidak cocok. Ketik persis nomor WO "${woNumber}".`,
    });
    return;
  }

  // Hapus relasi anak umum secara aman bila FK tidak memakai ON DELETE CASCADE
  const childTables = [
    'evidence',
    'verifications',
    'reports',
    'wo_photos',
    'wo_reports',
    'messages',
    'wo_events',
    'notifications',
  ];
  for (const tbl of childTables) {
    try {
      await admin.from(tbl).delete().eq('wo_id', woId);
    } catch {
      // Abaikan apabila tabel belum ada atau tidak memiliki kolom wo_id
    }
  }

  const { error: deleteErr } = await admin.from(schema.woTable).delete().eq('id', woId);
  if (deleteErr) {
    sendJson(res, 500, { error: `Gagal menghapus permanen WO: ${deleteErr.message}` });
    return;
  }

  await writeAuditLog(caller.userId, 'wo_permanent_delete', {
    wo_id: woId,
    wo_number: woNumber,
    customer_name: row.customer_name ?? null,
    contractor_id: row.contractor_id ?? null,
    area: row.area ?? null,
    previous_status: row.status ?? null,
  });

  sendJson(res, 200, { ok: true, woId, woNumber });
}
