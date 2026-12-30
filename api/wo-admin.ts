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

const STREET_ALT_MAX_LENGTH = 1000;

export interface LeaderScopeRow {
  contractor_id: string;
  area: string;
}

/**
 * Validasi ketat scope leader berdasarkan data leader_scopes otoritatif dari server.
 * Baik contractor_id maupun area wajib cocok (tidak boleh ada wildcard atau area kosong).
 */
export function isWoInLeaderScopes(
  scopes: LeaderScopeRow[],
  contractorId: string | null | undefined,
  area: string | null | undefined,
): boolean {
  const cleanContractor = typeof contractorId === 'string' ? contractorId.trim() : '';
  const cleanArea = typeof area === 'string' ? area.trim().toLowerCase() : '';
  if (!cleanContractor || !cleanArea || scopes.length === 0) return false;
  return scopes.some(
    (s) =>
      typeof s.contractor_id === 'string' &&
      s.contractor_id.trim() === cleanContractor &&
      typeof s.area === 'string' &&
      s.area.trim().toLowerCase() === cleanArea,
  );
}

function isMissingColumnError(message: string | undefined, column: string): boolean {
  if (!message) return false;
  return new RegExp(`column .*${column}.* does not exist|${column}.*schema cache`, 'i').test(
    message,
  );
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  const caller = await requireAuth(req, res, ['superadmin', 'dispatch', 'leader']);
  if (!caller) return;

  const body = await readJsonBody(req);
  const action = asStr(body.action, 60);

  if (action === 'update_street_alt') {
    const woId = asStr(body.woId, 80);
    if (!woId || !UUID_RE.test(woId)) {
      sendJson(res, 400, { error: 'ID Work Order tidak valid.' });
      return;
    }

    const rawStreetAlt = body.streetAlt;
    if (
      !Object.prototype.hasOwnProperty.call(body, 'streetAlt') ||
      (rawStreetAlt !== null && typeof rawStreetAlt !== 'string')
    ) {
      sendJson(res, 400, { error: 'Format Alternatif Address / Patokan tidak valid.' });
      return;
    }
    const trimmedStreetAlt = typeof rawStreetAlt === 'string' ? rawStreetAlt.trim() : '';
    if (trimmedStreetAlt.length > STREET_ALT_MAX_LENGTH) {
      sendJson(res, 400, {
        error: `Alternatif Address / Patokan maksimal ${STREET_ALT_MAX_LENGTH} karakter.`,
      });
      return;
    }
    const normalizedStreetAlt = trimmedStreetAlt.length > 0 ? trimmedStreetAlt : null;

    const admin = getSupabaseAdmin();
    const schema = getServerSchemaConfig();

    let woRow: Record<string, unknown> | null = null;
    const { data: fetchedWo, error: fetchErr } = await admin
      .from(schema.woTable)
      .select('id, wo_number, contractor_id, area, street_alt, deleted_at')
      .eq('id', woId)
      .maybeSingle();

    if (fetchErr) {
      if (!isMissingColumnError(fetchErr.message, 'deleted_at')) {
        sendJson(res, 500, { error: `Gagal membaca Work Order: ${fetchErr.message}` });
        return;
      }
      const { data: fallbackWo, error: fallbackErr } = await admin
        .from(schema.woTable)
        .select('id, wo_number, contractor_id, area, street_alt')
        .eq('id', woId)
        .maybeSingle();
      if (fallbackErr) {
        sendJson(res, 500, { error: `Gagal membaca Work Order: ${fallbackErr.message}` });
        return;
      }
      woRow = (fallbackWo as Record<string, unknown> | null) ?? null;
    } else {
      woRow = (fetchedWo as Record<string, unknown> | null) ?? null;
    }

    if (!woRow) {
      sendJson(res, 404, { error: 'Work Order tidak ditemukan.' });
      return;
    }

    if (woRow.deleted_at) {
      sendJson(res, 410, { error: 'Work Order sudah dihapus dan tidak dapat diubah.' });
      return;
    }

    if (caller.role === 'leader') {
      const { data: scopeData, error: scopeErr } = await admin
        .from(schema.leaderScopesTable)
        .select('contractor_id, area')
        .eq('leader_id', caller.userId);

      if (scopeErr) {
        sendJson(res, 500, { error: `Gagal memverifikasi cakupan leader: ${scopeErr.message}` });
        return;
      }

      const scopes = (scopeData ?? []) as LeaderScopeRow[];
      if (
        !isWoInLeaderScopes(
          scopes,
          woRow.contractor_id as string | null | undefined,
          woRow.area as string | null | undefined,
        )
      ) {
        sendJson(res, 403, {
          error: 'Work Order ini berada di luar cakupan kontraktor dan area Anda.',
        });
        return;
      }
    }

    // Hanya perbarui kolom street_alt; abaikan seluruh field lain dari client.
    const { data: updatedRow, error: updateErr } = await admin
      .from(schema.woTable)
      .update({ street_alt: normalizedStreetAlt })
      .eq('id', woId)
      .select('*')
      .maybeSingle();

    if (updateErr) {
      sendJson(res, 500, {
        error: `Gagal menyimpan Alternatif Address / Patokan: ${updateErr.message}`,
      });
      return;
    }

    if (!updatedRow) {
      sendJson(res, 404, {
        error: 'Work Order tidak ditemukan atau tidak ada data yang diperbarui.',
      });
      return;
    }

    await writeAuditLog(caller.userId, 'wo_update_street_alt', {
      wo_id: woId,
      wo_number: woRow.wo_number ?? null,
      role: caller.role,
      previous_street_alt: woRow.street_alt ?? null,
      new_street_alt: normalizedStreetAlt,
    });

    const rowObj = updatedRow as Record<string, unknown>;
    const savedStreetAlt =
      typeof rowObj.street_alt === 'string' ? rowObj.street_alt : normalizedStreetAlt ?? '';

    sendJson(res, 200, {
      ok: true,
      row: rowObj,
      streetAlt: savedStreetAlt,
    });
    return;
  }

  if (action !== 'permanent_delete_wo') {
    sendJson(res, 400, { error: `Aksi '${action}' tidak dikenali.` });
    return;
  }

  if (caller.role !== 'superadmin') {
    sendJson(res, 403, { error: 'Hanya superadmin yang dapat menghapus permanen Work Order.' });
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
