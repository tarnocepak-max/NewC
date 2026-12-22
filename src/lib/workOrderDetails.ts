import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import type {
  DetailFetchResult,
  UserProfile,
  WoEventRecord,
  WoMessageRecord,
  WoPhotoRecord,
  WoReportRecord,
} from '../types/app';

function isMissingTableError(error: { code?: string; message?: string }): boolean {
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function pickStr(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = raw[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickNullableStr(raw: Record<string, unknown>, keys: string[]): string | null {
  const val = pickStr(raw, keys);
  return val || null;
}

export async function fetchWoPhotos(woId: string): Promise<DetailFetchResult<WoPhotoRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const table = SCHEMA_MAPPING.detailTables.photos;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel default "${table}" belum tersedia di Supabase. Sesuaikan nama tabel pada adapter skema bila berbeda.`,
      };
    }
    return { items: [], state: 'error', message: `Gagal memuat foto: ${error.message}` };
  }

  const items: WoPhotoRecord[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => ({
    id: pickStr(raw, ['id']) || `photo-${idx}`,
    url: pickStr(raw, ['url', 'photo_url', 'image_url', 'public_url', 'storage_path']),
    caption: pickStr(raw, ['caption', 'label', 'title', 'description', 'note']),
    category: pickStr(raw, ['category', 'type', 'tag', 'photo_type']),
    uploadedBy: pickStr(raw, ['uploaded_by_name', 'uploaded_by', 'created_by_name', 'created_by']),
    createdAt: pickNullableStr(raw, ['created_at', 'uploaded_at']),
  }));

  return { items, state: 'ready', message: null };
}

export async function fetchWoReports(woId: string): Promise<DetailFetchResult<WoReportRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const table = SCHEMA_MAPPING.detailTables.reports;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel default "${table}" belum tersedia di Supabase. Sesuaikan nama tabel pada adapter skema bila berbeda.`,
      };
    }
    return { items: [], state: 'error', message: `Gagal memuat laporan: ${error.message}` };
  }

  const items: WoReportRecord[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => ({
    id: pickStr(raw, ['id']) || `report-${idx}`,
    title: pickStr(raw, ['title', 'report_type', 'category', 'subject']) || 'Laporan Lapangan',
    summary: pickStr(raw, ['summary', 'notes', 'note', 'findings', 'body', 'content', 'description']),
    status: pickStr(raw, ['status', 'result', 'outcome']),
    author: pickStr(raw, ['author_name', 'submitted_by_name', 'created_by_name', 'created_by', 'author']),
    createdAt: pickNullableStr(raw, ['created_at', 'submitted_at', 'updated_at']),
    raw,
  }));

  return { items, state: 'ready', message: null };
}

export async function fetchWoMessages(woId: string): Promise<DetailFetchResult<WoMessageRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const table = SCHEMA_MAPPING.detailTables.messages;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel default "${table}" belum tersedia di Supabase. Sesuaikan nama tabel pada adapter skema bila berbeda.`,
      };
    }
    return { items: [], state: 'error', message: `Gagal memuat chat: ${error.message}` };
  }

  const items: WoMessageRecord[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => ({
    id: pickStr(raw, ['id']) || `msg-${idx}`,
    senderName: pickStr(raw, ['sender_name', 'author_name', 'user_name', 'created_by_name']) || 'Pengguna',
    senderRole: pickStr(raw, ['sender_role', 'role', 'author_role']),
    senderId: pickNullableStr(raw, ['sender_id', 'user_id', 'created_by']),
    body: pickStr(raw, ['body', 'message', 'content', 'text']),
    createdAt: pickNullableStr(raw, ['created_at', 'sent_at']),
  }));

  return { items, state: 'ready', message: null };
}

export async function sendWoMessage(
  woId: string,
  body: string,
  user: UserProfile | null,
): Promise<{ ok: boolean; error: string | null }> {
  const trimmed = body.trim();
  if (!trimmed) {
    return { ok: false, error: 'Pesan tidak boleh kosong.' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Klien Supabase belum siap.' };
  }

  const table = SCHEMA_MAPPING.detailTables.messages;
  const payload: Record<string, unknown> = {
    wo_id: woId,
    body: trimmed,
  };
  if (user?.id) payload.sender_id = user.id;
  if (user?.fullName || user?.email) payload.sender_name = user.fullName || user.email;
  if (user?.role) payload.sender_role = user.role;

  const { error } = await supabase.from(table).insert(payload);

  if (error) {
    // Fallback kolom minimal jika skema wo_messages hanya punya wo_id + message
    if (/column .* does not exist/i.test(error.message)) {
      const retry = await supabase.from(table).insert({ wo_id: woId, message: trimmed });
      if (!retry.error) {
        return { ok: true, error: null };
      }
      return { ok: false, error: `Gagal mengirim pesan: ${retry.error.message}` };
    }
    return { ok: false, error: `Gagal mengirim pesan: ${error.message}` };
  }

  return { ok: true, error: null };
}

export async function fetchWoEvents(woId: string): Promise<DetailFetchResult<WoEventRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const table = SCHEMA_MAPPING.detailTables.events;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        items: [],
        state: 'table_missing',
        message: `Tabel default "${table}" belum tersedia di Supabase. Sesuaikan nama tabel pada adapter skema bila berbeda.`,
      };
    }
    return { items: [], state: 'error', message: `Gagal memuat riwayat event: ${error.message}` };
  }

  const items: WoEventRecord[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => {
    const metaCandidate = raw.metadata ?? raw.payload ?? raw.data ?? null;
    const metadata =
      metaCandidate && typeof metaCandidate === 'object' && !Array.isArray(metaCandidate)
        ? (metaCandidate as Record<string, unknown>)
        : null;

    return {
      id: pickStr(raw, ['id']) || `event-${idx}`,
      eventType: pickStr(raw, ['event_type', 'action', 'type', 'event']) || 'Aktivitas',
      actorName: pickStr(raw, ['actor_name', 'user_name', 'created_by_name', 'actor', 'created_by']),
      actorRole: pickStr(raw, ['actor_role', 'role']),
      description: pickStr(raw, ['description', 'message', 'note', 'reason', 'summary']),
      metadata,
      createdAt: pickNullableStr(raw, ['created_at', 'occurred_at']),
    };
  });

  return { items, state: 'ready', message: null };
}
