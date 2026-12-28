import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { fetchVerificationsByWoId } from './verificationOps';
import type {
  DetailFetchResult,
  UserProfile,
  VerificationRecord,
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

const EVIDENCE_SLOT_LABELS: Record<string, string> = {
  customer_house: 'Foto Rumah (Check-in)',
  fat_pole: 'FAT Pole',
  fat_attenuation: 'Redaman FAT',
  fat_port: 'Port FAT',
  customer_install: 'Instalasi Pelanggan',
  barcode_sn: 'Barcode / SN ONT',
  opm: 'Pengukuran OPM',
  speedtest: 'Speedtest',
  kendala: 'Foto Kendala',
};

function formatEvidenceCaption(slot: string, kind: string): string {
  const normalizedSlot = slot.trim().toLowerCase();
  if (normalizedSlot && EVIDENCE_SLOT_LABELS[normalizedSlot]) {
    return EVIDENCE_SLOT_LABELS[normalizedSlot];
  }
  if (normalizedSlot) {
    return normalizedSlot.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return kind === 'checkin' ? 'Foto Check-in' : 'Foto Evidence';
}

export async function fetchWoPhotos(woId: string): Promise<DetailFetchResult<WoPhotoRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  // Sumber utama foto progress sesuai alur kerja Installer: tabel `evidence` + bucket `evidence`
  const evidenceTable = SCHEMA_MAPPING.evidenceTable;
  const evRes = await supabase
    .from(evidenceTable)
    .select('id, wo_id, kind, slot, storage_path, meta, created_at')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (!evRes.error) {
    const rawRows = (evRes.data ?? []) as Record<string, unknown>[];
    const { getEvidenceSignedUrl } = await import('./installerOps');

    const items: WoPhotoRecord[] = await Promise.all(
      rawRows.map(async (raw, idx) => {
        const storagePath = pickStr(raw, ['storage_path', 'url', 'photo_url']);
        const url = storagePath ? ((await getEvidenceSignedUrl(storagePath)) ?? '') : '';
        const kind = pickStr(raw, ['kind']) === 'checkin' ? 'checkin' : 'evidence';
        const slot = pickStr(raw, ['slot']);
        const metaObj =
          raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta)
            ? (raw.meta as Record<string, unknown>)
            : null;
        const uploadedBy = metaObj ? pickStr(metaObj, ['installer_name', 'uploaded_by']) : '';
        const capturedAt =
          (metaObj ? pickNullableStr(metaObj, ['captured_at_iso']) : null) ??
          pickNullableStr(raw, ['created_at', 'uploaded_at']);

        return {
          id: pickStr(raw, ['id']) || `evidence-${idx}`,
          url,
          caption: formatEvidenceCaption(slot, kind),
          category: kind === 'checkin' ? 'Check-in' : 'Evidence',
          uploadedBy,
          createdAt: capturedAt,
        };
      }),
    );

    return { items, state: 'ready', message: null };
  }

  if (!isMissingTableError(evRes.error)) {
    return { items: [], state: 'error', message: `Gagal memuat foto: ${evRes.error.message}` };
  }

  // Fallback ke adapter `detailTables.photos` (`wo_photos`) hanya bila tabel `evidence` tidak tersedia
  const table = SCHEMA_MAPPING.detailTables.photos;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('wo_id', woId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return { items: [], state: 'ready', message: null };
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

const UUID_LIKE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface WoHistoryReportBundle {
  reports: WoReportRecord[];
  verifications: VerificationRecord[];
  woStatus: string | null;
  reportsError: string | null;
  verificationsError: string | null;
  woStatusError: string | null;
  verificationsTableMissing: boolean;
}

export async function fetchWoReports(woId: string): Promise<DetailFetchResult<WoReportRecord>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  // Coba tabel utama `reports` lebih dulu, lalu fallback ke adapter `wo_reports`
  const tablesToTry = Array.from(
    new Set([SCHEMA_MAPPING.reportsTable, SCHEMA_MAPPING.detailTables.reports].filter(Boolean)),
  );

  for (const table of tablesToTry) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('wo_id', woId)
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingTableError(error)) {
        continue;
      }
      return { items: [], state: 'error', message: `Gagal memuat laporan: ${error.message}` };
    }

    const rawRows = (data ?? []) as Record<string, unknown>[];
    const authorIdsToLookup = Array.from(
      new Set(
        rawRows
          .filter(
            (raw) =>
              !pickStr(raw, ['author_name', 'submitted_by_name', 'installer_name', 'created_by_name']),
          )
          .map((raw) => pickStr(raw, ['submitted_by', 'created_by', 'installer_id', 'author']))
          .filter((val) => UUID_LIKE_RE.test(val)),
      ),
    );

    const profileNameMap = new Map<string, string>();
    if (authorIdsToLookup.length > 0) {
      try {
        const { data: profiles } = await supabase
          .from(SCHEMA_MAPPING.profilesTable)
          .select('id, full_name, email')
          .in('id', authorIdsToLookup);
        for (const p of (profiles ?? []) as Record<string, unknown>[]) {
          const id = pickStr(p, ['id']);
          const display = pickStr(p, ['full_name', 'email']);
          if (id && display) profileNameMap.set(id, display);
        }
      } catch {
        // Biarkan fallback author memakai field asli bila lookup profiles tidak diizinkan RLS
      }
    }

    const items: WoReportRecord[] = rawRows.map((raw, idx) => {
      const resultLabel = pickStr(raw, ['result', 'status', 'outcome', 'report_result']);
      const explicitAuthorName = pickStr(raw, [
        'author_name',
        'submitted_by_name',
        'installer_name',
        'created_by_name',
      ]);
      const authorRef = pickStr(raw, ['submitted_by', 'created_by', 'installer_id', 'author']);
      const resolvedAuthor =
        explicitAuthorName ||
        (authorRef && profileNameMap.get(authorRef)) ||
        (authorRef && UUID_LIKE_RE.test(authorRef) ? authorRef.slice(0, 8) : authorRef);

      return {
        id: pickStr(raw, ['id']) || `report-${idx}`,
        title:
          pickStr(raw, ['title', 'report_type', 'category', 'subject', 'action_taken']) ||
          (resultLabel ? `Laporan ${resultLabel}` : 'Laporan Lapangan'),
        summary: pickStr(raw, [
          'note',
          'notes',
          'summary',
          'findings',
          'body',
          'content',
          'description',
          'remark',
        ]),
        status: resultLabel,
        author: resolvedAuthor,
        createdAt: pickNullableStr(raw, ['created_at', 'submitted_at', 'updated_at']),
        raw,
      };
    });

    return { items, state: 'ready', message: null };
  }

  // Bila tabel laporan belum tersedia, kembalikan empty state bersih tanpa error "Tabel detail belum tersedia"
  return { items: [], state: 'ready', message: null };
}

async function fetchWoAuthoritativeStatus(woId: string): Promise<{
  status: string | null;
  error: string | null;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { status: null, error: 'Klien Supabase belum siap.' };
  }
  const statusCol = SCHEMA_MAPPING.woColumns.status;
  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.workOrdersTable)
    .select(statusCol)
    .eq(SCHEMA_MAPPING.woColumns.id, woId)
    .maybeSingle();

  if (error) {
    return { status: null, error: error.message };
  }
  if (!data || typeof data !== 'object') {
    return { status: null, error: null };
  }
  const rawStatus = (data as Record<string, unknown>)[statusCol];
  return {
    status: rawStatus === null || rawStatus === undefined ? null : String(rawStatus).trim() || null,
    error: null,
  };
}

/**
 * Memuat gabungan Report Installer, Report Dispatch, dan status WO otoritatif
 * dari `public.work_orders.status` secara paralel tanpa mengubah schema, API,
 * atau hak akses RLS existing.
 * Bila salah satu sumber gagal atau tabel verifications belum tersedia,
 * data dari sumber lainnya tetap dikembalikan agar tidak hilang.
 */
export async function fetchWoHistoryReportBundle(
  woId: string,
): Promise<DetailFetchResult<WoHistoryReportBundle>> {
  if (!isSupabaseConfigured) {
    return { items: [], state: 'unconfigured', message: 'Supabase belum dikonfigurasi.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { items: [], state: 'unconfigured', message: 'Klien Supabase belum siap.' };
  }

  const [reportsRes, verRes, statusRes] = await Promise.all([
    fetchWoReports(woId),
    fetchVerificationsByWoId(woId),
    fetchWoAuthoritativeStatus(woId),
  ]);

  const reportsFailed = reportsRes.state === 'error' || reportsRes.state === 'unconfigured';
  const verificationsFailed = Boolean(verRes.error) && !verRes.tableMissing;

  if (reportsFailed && verificationsFailed) {
    return {
      items: [],
      state: reportsRes.state === 'unconfigured' ? 'unconfigured' : 'error',
      message: [reportsRes.message, verRes.error ? `Gagal memuat verifikasi: ${verRes.error}` : '']
        .filter(Boolean)
        .join(' · '),
    };
  }

  return {
    items: [
      {
        reports: reportsRes.state === 'ready' ? reportsRes.items : [],
        verifications: !verRes.error && !verRes.tableMissing ? verRes.items : [],
        woStatus: statusRes.status,
        reportsError: reportsFailed ? reportsRes.message || 'Gagal memuat laporan Installer.' : null,
        verificationsError: verificationsFailed
          ? `Gagal memuat verifikasi Dispatch: ${verRes.error}`
          : null,
        woStatusError: statusRes.error ? `Gagal memuat status WO: ${statusRes.error}` : null,
        verificationsTableMissing: verRes.tableMissing,
      },
    ],
    state: 'ready',
    message: null,
  };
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
    .select('id, wo_id, sender_id, body, created_at')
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

  const rawMessages = (data ?? []) as Record<string, unknown>[];
  const senderIds = rawMessages.map((raw) => pickNullableStr(raw, ['sender_id']));
  const { fetchSenderProfilesMap, UNKNOWN_SENDER_LABEL } = await import('./chatOps');
  const profilesMap = await fetchSenderProfilesMap(senderIds);

  const items: WoMessageRecord[] = rawMessages.map((raw, idx) => {
    const senderId = pickNullableStr(raw, ['sender_id']);
    const profile = senderId ? profilesMap.get(senderId) : undefined;
    return {
      id: pickStr(raw, ['id']) || `msg-${idx}`,
      senderName: profile?.fullName || UNKNOWN_SENDER_LABEL,
      senderRole: profile?.role || '',
      senderId,
      body: pickStr(raw, ['body']),
      createdAt: pickNullableStr(raw, ['created_at']),
    };
  });

  return { items, state: 'ready', message: null };
}

export async function sendWoMessage(
  woId: string,
  body: string,
  user: UserProfile | null,
): Promise<{ ok: boolean; error: string | null }> {
  const { sendWoChatMessage } = await import('./chatOps');
  const res = await sendWoChatMessage(woId, body, user);
  return { ok: res.ok, error: res.error };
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
