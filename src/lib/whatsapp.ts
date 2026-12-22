import { formatDateWIB } from './date';
import { normalizePhone62 } from './importWo';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import type {
  InstallerDirectoryItem,
  ManagedWaTemplate,
  UserProfile,
  WaTemplateItem,
  WorkOrderRow,
} from '../types/app';

function formatWoLine(order: WorkOrderRow, idx: number): string {
  const slot = order.slotTime ? `[${order.slotTime}] ` : '';
  const addr = [order.address, order.clusterName, order.area].filter(Boolean).join(', ');
  const phone = order.phone1 || order.phone2 || order.phone3 || '-';
  const network = [
    order.fdtCode ? `FDT ${order.fdtCode}` : '',
    order.fatCode ? `FAT ${order.fatCode}` : '',
  ]
    .filter(Boolean)
    .join(' / ');

  const lines = [
    `${idx + 1}. ${slot}${order.ticketCode} — ${order.customerName || '-'}`,
    `   Status: ${order.status}${order.serviceType ? ` (${order.serviceType})` : ''}`,
  ];
  if (addr) lines.push(`   Alamat: ${addr}`);
  if (phone && phone !== '-') lines.push(`   Telp: ${phone}`);
  if (network) lines.push(`   Jaringan: ${network}`);
  return lines.join('\n');
}

function extractTemplateText(
  templates: Array<string | WaTemplateItem>,
  preferredKey?: string,
): string | null {
  if (!templates.length) return null;
  if (preferredKey) {
    const match = templates.find((item) => {
      if (typeof item === 'string') return false;
      const key = `${item.id ?? ''} ${item.name ?? ''} ${item.label ?? ''}`.toLowerCase();
      return key.includes(preferredKey.toLowerCase());
    });
    if (match && typeof match !== 'string') {
      return match.body || match.template || match.text || null;
    }
  }
  return null;
}

export function buildTaskListWhatsAppMessage(params: {
  installer: InstallerDirectoryItem;
  workOrders: WorkOrderRow[];
  targetDate: string;
  templates?: Array<string | WaTemplateItem>;
}): string {
  const name = params.installer.fullName || params.installer.email || 'Installer';
  const dateLabel = formatDateWIB(params.targetDate);
  const sorted = [...params.workOrders].sort((a, b) =>
    (a.slotTime || '99:99').localeCompare(b.slotTime || '99:99'),
  );

  const taskLines =
    sorted.length > 0
      ? sorted.map((wo, idx) => formatWoLine(wo, idx)).join('\n\n')
      : 'Belum ada Work Order aktif pada tanggal ini.';

  const customTemplate = extractTemplateText(params.templates ?? [], 'task');
  if (customTemplate) {
    return customTemplate
      .replace(/\{\{\s*nama\s*\}\}/gi, name)
      .replace(/\{\{\s*tanggal\s*\}\}/gi, dateLabel)
      .replace(/\{\{\s*jumlah\s*\}\}/gi, String(sorted.length))
      .replace(/\{\{\s*daftar_wo\s*\}\}/gi, taskLines);
  }

  const header = [
    `Halo ${name},`,
    `Berikut daftar tugas Work Order MoraJaws tanggal ${dateLabel} (${sorted.length} WO):`,
  ].join('\n');

  const footer = 'Mohon update status & unggah foto pengerjaan tepat waktu. Terima kasih.';

  return [header, '', taskLines, '', footer].join('\n');
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = phone ? normalizePhone62(phone).replace(/\D/g, '') : '';
  const encoded = encodeURIComponent(message);
  if (normalized.length >= 9) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

// ---------- Prompt 5: Managed WA Templates & Audit Logs ----------

export const WA_TEMPLATE_VARIABLES: Array<{ token: string; label: string; example: string }> = [
  { token: '{nama}', label: 'Nama', example: 'Budi Santoso' },
  { token: '{wo}', label: 'Nomor WO', example: 'WO-20261221-001' },
  { token: '{jadwal}', label: 'Jadwal', example: '21 Des 2026 · 09:00-11:00' },
];

function makeTemplateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tpl_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeWaTemplates(rawList: Array<string | WaTemplateItem> | unknown): ManagedWaTemplate[] {
  if (!Array.isArray(rawList)) return [];
  const results: ManagedWaTemplate[] = [];
  rawList.forEach((item, idx) => {
    if (typeof item === 'string') {
      const body = item.trim();
      if (!body) return;
      results.push({
        id: `tpl_legacy_${idx + 1}`,
        name: `Template ${idx + 1}`,
        body,
        active: true,
      });
      return;
    }
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const body = String(obj.body ?? obj.template ?? obj.text ?? '').trim();
    const name = String(obj.name ?? obj.label ?? '').trim() || `Template ${idx + 1}`;
    const id = String(obj.id ?? '').trim() || makeTemplateId();
    const active = obj.active === false ? false : true;
    results.push({ id, name, body, active });
  });
  return results;
}

export function renderWaTemplate(
  templateBody: string,
  variables: {
    nama?: string;
    wo?: string;
    jadwal?: string;
  },
): string {
  const nama = (variables.nama ?? '').trim() || '-';
  const wo = (variables.wo ?? '').trim() || '-';
  const jadwal = (variables.jadwal ?? '').trim() || '-';
  return templateBody
    .replace(/\{\{\s*nama\s*\}\}|\{\s*nama\s*\}/gi, nama)
    .replace(/\{\{\s*wo\s*\}\}|\{\s*wo\s*\}/gi, wo)
    .replace(/\{\{\s*jadwal\s*\}\}|\{\s*jadwal\s*\}/gi, jadwal);
}

export function createManagedWaTemplate(input: {
  name: string;
  body: string;
  active: boolean;
}): ManagedWaTemplate {
  return {
    id: makeTemplateId(),
    name: input.name.trim(),
    body: input.body,
    active: input.active,
  };
}

export async function fetchManagedWaTemplates(): Promise<{
  templates: ManagedWaTemplate[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { templates: [], error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { templates: [], error: 'Klien Supabase belum siap.' };

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .select('key, value')
    .eq('key', 'wa_templates')
    .maybeSingle();

  if (error) {
    return { templates: [], error: error.message };
  }
  return {
    templates: normalizeWaTemplates((data as { value?: unknown } | null)?.value),
    error: null,
  };
}

export async function saveManagedWaTemplates(
  templates: ManagedWaTemplate[],
  actor?: UserProfile | null,
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const cleanPayload = templates.map((t) => ({
    id: t.id.trim() || makeTemplateId(),
    name: t.name.trim(),
    body: t.body,
    active: Boolean(t.active),
  }));

  const { error } = await supabase
    .from(SCHEMA_MAPPING.settingsTable)
    .upsert(
      { key: 'wa_templates', value: cleanPayload },
      { onConflict: 'key' },
    );

  if (error) {
    return { ok: false, error: error.message };
  }

  // Catat perubahan template ke audit_logs (non-blocking)
  void recordAuditLog({
    action: 'wa_templates_updated',
    entity: 'settings',
    entityId: 'wa_templates',
    actor,
    details: {
      count: cleanPayload.length,
      active_count: cleanPayload.filter((t) => t.active).length,
    },
  });

  return { ok: true, error: null };
}

export async function recordAuditLog(params: {
  action: string;
  entity: string;
  entityId?: string | null;
  actor?: UserProfile | null;
  details?: Record<string, unknown>;
}): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Klien Supabase belum siap.' };

  const basePayload: Record<string, unknown> = {
    action: params.action,
    entity: params.entity,
    entity_id: params.entityId ?? null,
    actor_id: params.actor?.id ?? null,
    meta: {
      ...(params.details ?? {}),
      actor_name: params.actor?.fullName || params.actor?.email || null,
      actor_role: params.actor?.role || null,
    },
  };

  let { error } = await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert(basePayload);
  if (error && /column .* does not exist/i.test(error.message)) {
    // Fallback kolom minimal jika skema audit_logs memakai table_name/payload/user_id
    const alt1 = await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
      action: params.action,
      user_id: params.actor?.id ?? null,
      details: basePayload.meta,
    });
    if (!alt1.error) return { ok: true, error: null };
    const alt2 = await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
      action: params.action,
      payload: {
        entity: params.entity,
        entity_id: params.entityId ?? null,
        ...(basePayload.meta as Record<string, unknown>),
      },
    });
    if (!alt2.error) return { ok: true, error: null };
    error = alt2.error;
  }

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}

export async function logWhatsAppOpen(params: {
  actor: UserProfile | null;
  woId: string | null;
  woNumber: string | null;
  recipientLabel: string;
  phone: string;
  templateId: string | null;
  templateName: string | null;
  messagePreview: string;
}): Promise<{ ok: boolean; error: string | null }> {
  const normalizedPhone = normalizePhone62(params.phone).replace(/\D/g, '');
  return recordAuditLog({
    action: 'whatsapp_open',
    entity: 'work_orders',
    entityId: params.woId || params.woNumber || null,
    actor: params.actor,
    details: {
      wo_number: params.woNumber,
      recipient: params.recipientLabel,
      phone: normalizedPhone,
      template_id: params.templateId,
      template_name: params.templateName || 'Pesan Manual',
      message_preview: params.messagePreview.slice(0, 300),
      sent_at: new Date().toISOString(),
    },
  });
}

