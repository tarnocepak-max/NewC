import {
  getServerSchemaConfig,
  getSupabaseAdmin,
  isAdminConfigured,
} from './_lib/supabaseAdmin.js';
import {
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type NotifyEventType = 'assign' | 'revision' | 'test';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function asStr(value: unknown, maxLen = 500): string {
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
  if (!isAdminConfigured()) return;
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
    // Jangan gagalkan respons notifikasi apabila audit_logs sementara tidak dapat ditulis
  }
}

async function readEmailNotifySettings(): Promise<{
  enabled: boolean;
  onAssign: boolean;
  onRevision: boolean;
  replyTo: string;
}> {
  const defaults = {
    enabled: false,
    onAssign: true,
    onRevision: true,
    replyTo: '',
  };
  if (!isAdminConfigured()) return defaults;
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('settings')
      .select('value')
      .eq('key', 'email_notify')
      .maybeSingle();
    if (error || !data || !data.value || typeof data.value !== 'object') {
      return defaults;
    }
    const obj = data.value as Record<string, unknown>;
    return {
      enabled: obj.enabled === true,
      onAssign: obj.onAssign !== false,
      onRevision: obj.onRevision !== false,
      replyTo: asStr(obj.replyTo, 200),
    };
  } catch {
    return defaults;
  }
}

function buildEmailContent(params: {
  event: NotifyEventType;
  woNumber: string;
  customerName: string;
  contractor: string;
  area: string;
  appointmentDate: string;
  note: string;
  actorName: string;
  recipientName: string;
}): { subject: string; text: string; html: string } {
  const greeting = params.recipientName ? `Halo ${params.recipientName},` : 'Halo,';

  if (params.event === 'test') {
    const subject = '[MoraJaws] Uji Notifikasi Email Resend';
    const text = [
      greeting,
      '',
      'Ini adalah email pengujian dari pengaturan notifikasi MoraJaws.',
      `Dikirim oleh: ${params.actorName || 'Superadmin'}`,
      'Status integrasi: aktif dan siap mengirim notifikasi assign serta revisi.',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;color:#1f1638;line-height:1.5;max-width:560px">
        <h2 style="color:#58149c;margin:0 0 12px 0;font-size:18px">Uji Notifikasi MoraJaws</h2>
        <p style="margin:0 0 10px 0">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 10px 0">Integrasi email melalui Resend berhasil terhubung dan siap digunakan untuk notifikasi assign serta revisi Work Order.</p>
        <p style="margin:0;color:#4b4452;font-size:13px">Dikirim oleh: ${escapeHtml(params.actorName || 'Superadmin')}</p>
      </div>
    `;
    return { subject, text, html };
  }

  const isAssign = params.event === 'assign';
  const headline = isAssign ? 'Penugasan Work Order Baru' : 'Permintaan Revisi Laporan WO';
  const subject = `[MoraJaws] ${isAssign ? 'Assign' : 'Revisi'} WO ${params.woNumber || '-'}`;

  const detailRows: Array<[string, string]> = [
    ['Nomor WO', params.woNumber || '-'],
    ['Pelanggan', params.customerName || '-'],
    ['Kontraktor', params.contractor || '-'],
    ['Area', params.area || '-'],
    ['Jadwal', params.appointmentDate || '-'],
    ['Oleh', params.actorName || 'Sistem MoraJaws'],
  ];
  if (params.note) {
    detailRows.push([isAssign ? 'Catatan Penugasan' : 'Catatan Revisi', params.note]);
  }

  const text = [
    greeting,
    '',
    isAssign
      ? `Anda menerima penugasan Work Order ${params.woNumber || '-'}.`
      : `Laporan untuk Work Order ${params.woNumber || '-'} memerlukan revisi.`,
    '',
    ...detailRows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Silakan buka aplikasi MoraJaws untuk menindaklanjuti pekerjaan.',
  ].join('\n');

  const rowsHtml = detailRows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #ece6f2;color:#4b4452;font-size:13px;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 10px;border-bottom:1px solid #ece6f2;color:#1f1638;font-size:13px;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join('');

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#1f1638;line-height:1.5;max-width:580px">
      <h2 style="color:#58149c;margin:0 0 10px 0;font-size:18px">${escapeHtml(headline)}</h2>
      <p style="margin:0 0 12px 0">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 14px 0">${
        isAssign
          ? `Anda menerima penugasan Work Order <strong>${escapeHtml(params.woNumber || '-')}</strong>.`
          : `Laporan lapangan untuk Work Order <strong>${escapeHtml(params.woNumber || '-')}</strong> dikembalikan untuk revisi.`
      }</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #cec3d4;margin:0 0 16px 0">
        ${rowsHtml}
      </table>
      <p style="margin:0;color:#4b4452;font-size:13px">Silakan buka aplikasi MoraJaws untuk menindaklanjuti pekerjaan ini.</p>
    </div>
  `;

  return { subject, text, html };
}

function isInLeaderScopes(
  scopes: Array<{ contractor_id: string; area: string }>,
  contractorId: string | null,
  area: string | null,
): boolean {
  if (!contractorId || scopes.length === 0) return false;
  const normalizedArea = (area ?? '').trim().toLowerCase();
  if (!normalizedArea) {
    return scopes.some((s) => s.contractor_id === contractorId);
  }
  return scopes.some(
    (s) => s.contractor_id === contractorId && (s.area ?? '').trim().toLowerCase() === normalizedArea,
  );
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['POST'])) return;

  const caller = await requireAuth(req, res, ['superadmin', 'dispatch', 'leader']);
  if (!caller) return;

  const body = await readJsonBody(req);
  const rawEvent = asStr(body.event, 20).toLowerCase();
  if (rawEvent !== 'assign' && rawEvent !== 'revision' && rawEvent !== 'test') {
    sendJson(res, 400, { error: 'Event notifikasi harus berupa assign, revision, atau test.' });
    return;
  }
  const event = rawEvent as NotifyEventType;

  if (event === 'test' && caller.role !== 'superadmin') {
    sendJson(res, 403, { error: 'Hanya superadmin yang dapat mengirim email uji.' });
    return;
  }

  const admin = getSupabaseAdmin();
  const schema = getServerSchemaConfig();

  let recipientEmail = '';
  let recipientName = '';
  let woId = '';
  let woNumber = '';
  let customerName = '';
  let contractor = '';
  let area = '';
  let appointmentDate = '';
  const note = event === 'test' ? '' : asStr(body.note, 1000);
  const actorName = caller.fullName || caller.email || 'MoraJaws';

  if (event === 'test') {
    recipientEmail = asStr(body.recipientEmail, 200).toLowerCase() || (caller.email || '').trim().toLowerCase();
    recipientName = asStr(body.recipientName, 160) || caller.fullName || '';
  } else {
    woId = asStr(body.woId, 80);
    const recipientUserId = asStr(body.recipientUserId, 80);
    if (!UUID_RE.test(woId) || !UUID_RE.test(recipientUserId)) {
      sendJson(res, 400, { error: 'woId dan recipientUserId wajib berupa UUID yang valid.' });
      return;
    }

    const [woRes, profileRes, userRes] = await Promise.all([
      admin
        .from(schema.woTable)
        .select('id, wo_number, customer_name, contractor_id, area, appointment_date, deleted_at')
        .eq('id', woId)
        .maybeSingle(),
      admin
        .from(schema.profilesTable)
        .select(`id, ${schema.nameColumn}, ${schema.contractorIdColumn}, ${schema.areaColumn}`)
        .eq('id', recipientUserId)
        .maybeSingle(),
      admin.auth.admin.getUserById(recipientUserId),
    ]);

    if (woRes.error || profileRes.error || userRes.error) {
      sendJson(res, 500, { error: 'Gagal memverifikasi data Work Order atau penerima dari database.' });
      return;
    }

    const woRow = woRes.data as unknown as Record<string, unknown> | null;
    if (!woRow || woRow.deleted_at) {
      sendJson(res, 404, { error: 'Work Order tidak ditemukan.' });
      return;
    }

    const profileRow = profileRes.data as unknown as Record<string, unknown> | null;
    if (!profileRow || !userRes.data?.user) {
      sendJson(res, 404, { error: 'Penerima notifikasi tidak ditemukan.' });
      return;
    }

    const woContractorId = typeof woRow.contractor_id === 'string' && woRow.contractor_id.trim()
      ? woRow.contractor_id.trim()
      : null;
    const woArea = typeof woRow.area === 'string' && woRow.area.trim() ? woRow.area.trim() : null;
    const recContractorRaw = profileRow[schema.contractorIdColumn];
    const recContractorId = typeof recContractorRaw === 'string' && recContractorRaw.trim()
      ? recContractorRaw.trim()
      : null;
    const recAreaRaw = profileRow[schema.areaColumn];
    const recArea = typeof recAreaRaw === 'string' && recAreaRaw.trim() ? recAreaRaw.trim() : null;

    if (caller.role === 'leader') {
      const { data: scopesData, error: scopesError } = await admin
        .from(schema.leaderScopesTable)
        .select('contractor_id, area')
        .eq('leader_id', caller.userId);
      if (scopesError) {
        sendJson(res, 500, { error: 'Gagal memverifikasi cakupan leader_scopes.' });
        return;
      }
      const scopes = (scopesData ?? []) as Array<{ contractor_id: string; area: string }>;
      if (
        !isInLeaderScopes(scopes, woContractorId, woArea) ||
        !isInLeaderScopes(scopes, recContractorId, recArea)
      ) {
        sendJson(res, 403, { error: 'Work Order atau penerima berada di luar cakupan leader_scopes Anda.' });
        return;
      }
    }

    const foundEmail = typeof userRes.data.user.email === 'string'
      ? userRes.data.user.email.trim().toLowerCase()
      : '';
    if (!foundEmail || !EMAIL_RE.test(foundEmail)) {
      sendJson(res, 400, { error: 'Email penerima di database tidak tersedia atau tidak valid.' });
      return;
    }

    if (woContractorId) {
      const { data: ctRow, error: ctError } = await admin
        .from(schema.contractorsTable)
        .select('name')
        .eq('id', woContractorId)
        .maybeSingle();
      if (ctError) {
        sendJson(res, 500, { error: 'Gagal memuat nama kontraktor dari database.' });
        return;
      }
      const ctName = (ctRow as unknown as Record<string, unknown> | null)?.name;
      if (typeof ctName === 'string' && ctName.trim()) {
        contractor = ctName.trim();
      }
    }

    recipientEmail = foundEmail;
    const foundName = profileRow[schema.nameColumn];
    recipientName = typeof foundName === 'string' ? foundName.trim() : '';
    woNumber = typeof woRow.wo_number === 'string' ? woRow.wo_number.trim() : '';
    customerName = typeof woRow.customer_name === 'string' ? woRow.customer_name.trim() : '';
    area = woArea ?? '';
    appointmentDate = typeof woRow.appointment_date === 'string' ? woRow.appointment_date.trim() : '';
  }

  const settings = await readEmailNotifySettings();
  if (event !== 'test') {
    if (!settings.enabled || (event === 'assign' && !settings.onAssign) || (event === 'revision' && !settings.onRevision)) {
      sendJson(res, 200, {
        ok: true,
        skipped: true,
        reason: 'Notifikasi email untuk event ini sedang nonaktif di Pengaturan.',
      });
      return;
    }
  }

  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || 'MoraJaws <onboarding@resend.dev>').trim();

  if (!apiKey) {
    await writeAuditLog(caller.userId, 'email_notify_skipped', {
      event,
      wo_id: woId || null,
      wo_number: woNumber || null,
      reason: 'RESEND_API_KEY belum dikonfigurasi di server.',
    });
    sendJson(res, 200, {
      ok: false,
      skipped: true,
      reason: 'RESEND_API_KEY belum dikonfigurasi di environment server.',
    });
    return;
  }

  if (!recipientEmail || !EMAIL_RE.test(recipientEmail)) {
    await writeAuditLog(caller.userId, 'email_notify_skipped', {
      event,
      wo_id: woId || null,
      wo_number: woNumber || null,
      reason: 'Email penerima tidak tersedia atau tidak valid.',
    });
    sendJson(res, 200, {
      ok: false,
      skipped: true,
      reason: 'Email penerima tidak tersedia atau tidak valid.',
    });
    return;
  }

  const content = buildEmailContent({
    event,
    woNumber,
    customerName,
    contractor,
    area,
    appointmentDate,
    note,
    actorName,
    recipientName,
  });

  const resendPayload: Record<string, unknown> = {
    from: fromEmail,
    to: [recipientEmail],
    subject: content.subject,
    text: content.text,
    html: content.html,
  };
  if (settings.replyTo && EMAIL_RE.test(settings.replyTo)) {
    resendPayload.reply_to = settings.replyTo;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resendPayload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!response.ok) {
      const reason = data.message || `Resend mengembalikan status ${response.status}.`;
      await writeAuditLog(caller.userId, 'email_notify_failed', {
        event,
        wo_id: woId || null,
        wo_number: woNumber || null,
        to: recipientEmail,
        reason,
      });
      sendJson(res, 200, {
        ok: false,
        skipped: true,
        reason,
      });
      return;
    }

    await writeAuditLog(caller.userId, 'email_notify_sent', {
      event,
      wo_id: woId || null,
      wo_number: woNumber || null,
      to: recipientEmail,
      provider_id: data.id || null,
    });

    sendJson(res, 200, {
      ok: true,
      skipped: false,
      id: data.id || null,
      to: recipientEmail,
    });
  } catch (err) {
    clearTimeout(timer);
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Pengiriman email melewati batas waktu (timeout).'
        : 'Gagal menghubungi layanan email Resend.';
    await writeAuditLog(caller.userId, 'email_notify_failed', {
      event,
      wo_id: woId || null,
      wo_number: woNumber || null,
      to: recipientEmail,
      reason,
    });
    sendJson(res, 200, {
      ok: false,
      skipped: true,
      reason,
    });
  }
}
