import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import type { WorkOrderRow } from '../types/app';

/**
 * Field pada `work_orders` (`order.raw`) yang menandakan adanya aktivitas
 * pekerjaan teknisi aktual (check-in, hasil kerja, laporan, atau verifikasi).
 * Data penugasan (`installer`, `installer_id`, `contractor`) dan jadwal
 * (`appointment_date`, `slot_time`) sengaja TIDAK dimasukkan.
 */
const PROGRESS_TIMESTAMP_KEYS = [
  'checkin_at',
  'check_in_at',
  'checked_in_at',
  'started_at',
  'work_started_at',
  'progress_at',
  'completed_at',
  'finished_at',
  'submitted_at',
  'reported_at',
  'last_report_at',
  'verified_at',
] as const;

const PROGRESS_TEXT_KEYS = [
  'sn_ont',
  'action_taken',
  'materials',
  'signature_path',
  'signature_url',
  'progress_note',
  'report_note',
  'technician_note',
  'last_result',
  'result',
] as const;

const PROGRESS_NUMERIC_KEYS = ['opm_dbm'] as const;

const PROGRESS_COUNT_KEYS = [
  'report_count',
  'reports_count',
  'evidence_count',
  'photo_count',
  'photos_count',
  'checkin_count',
  'revision_count',
] as const;

const PROGRESS_BOOLEAN_KEYS = [
  'has_progress',
  'has_report',
  'has_evidence',
  'has_checkin',
  'is_revision',
  'revision',
] as const;

/**
 * Status workflow yang berpotensi memiliki check-in atau evidence di lapangan
 * meskipun kolom ringkasan belum ikut ter-embed pada row `work_orders`.
 * Status `unassigned`, `assigned`, `pending`, dan `cancelled` sengaja dikecualikan
 * agar WO baru / terjadwal tidak memicu request ke tabel evidence.
 */
const EVIDENCE_PROBE_STATUSES = new Set<string>([
  'on_progress',
  'waiting_verification',
  'revision',
  'approved',
]);

function hasMeaningfulText(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const low = trimmed.toLowerCase();
  return low !== '-' && low !== '—' && low !== 'null' && low !== 'undefined';
}

function hasPositiveCount(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0;
  }
  return false;
}

function hasFiniteNumber(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed);
  }
  return false;
}

/**
 * Evaluasi sinkron (0 request) apakah `WorkOrderRow` sudah membawa indikator
 * aktivitas progress teknisi pada field mentah `order.raw`.
 */
export function hasProgressFieldsOnOrder(order: WorkOrderRow | null | undefined): boolean {
  const raw = order?.raw;
  if (!raw || typeof raw !== 'object') return false;

  for (const key of PROGRESS_BOOLEAN_KEYS) {
    if (raw[key] === true) return true;
  }

  for (const key of PROGRESS_COUNT_KEYS) {
    if (hasPositiveCount(raw[key])) return true;
  }

  for (const key of PROGRESS_TIMESTAMP_KEYS) {
    if (hasMeaningfulText(raw[key])) return true;
  }

  for (const key of PROGRESS_TEXT_KEYS) {
    if (hasMeaningfulText(raw[key])) return true;
  }

  for (const key of PROGRESS_NUMERIC_KEYS) {
    if (hasFiniteNumber(raw[key])) return true;
  }

  return false;
}

/**
 * Menentukan apakah pengecekan ringan ke tabel `evidence` perlu dilakukan
 * ketika `order.raw` dan History Report belum mengonfirmasi adanya progress.
 */
export function shouldProbeEvidenceForProgress(order: WorkOrderRow | null | undefined): boolean {
  if (!order) return false;
  const status = (order.status ?? '').trim().toLowerCase();
  return EVIDENCE_PROBE_STATUSES.has(status);
}

/**
 * Helper terpusat untuk menentukan apakah sebuah WO memiliki progress teknisi.
 * Digunakan secara konsisten di seluruh section Ticket Fullview.
 */
export function hasWorkOrderProgress(params: {
  order: WorkOrderRow | null | undefined;
  reportsCount?: number;
  hasEvidence?: boolean;
}): boolean {
  if (!params.order) return false;
  if (hasProgressFieldsOnOrder(params.order)) return true;
  if (typeof params.reportsCount === 'number' && params.reportsCount > 0) return true;
  if (params.hasEvidence === true) return true;
  return false;
}

/**
 * Pengecekan ringan ke tabel `evidence` (bukan `wo_photos`) hanya mengambil
 * maksimal 1 `id` tanpa membuat signed URL.
 */
export async function checkWoHasEvidence(woId: string): Promise<boolean> {
  if (!woId || !isSupabaseConfigured) return false;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  try {
    const { data, error } = await supabase
      .from(SCHEMA_MAPPING.evidenceTable)
      .select('id')
      .eq('wo_id', woId)
      .limit(1);

    if (error || !Array.isArray(data)) return false;
    return data.length > 0;
  } catch {
    return false;
  }
}
