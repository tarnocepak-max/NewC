export const WO_STATUS_VALUES = [
  'unassigned',
  'assigned',
  'on_progress',
  'waiting_verification',
  'revision',
  'done',
  'pending',
  'cancelled',
  'reschedule',
] as const;

export type WoStatus = (typeof WO_STATUS_VALUES)[number];

export const WO_STATUS_SET: ReadonlySet<string> = new Set<string>(WO_STATUS_VALUES);

export const DISPATCH_OUTCOME_VALUES = [
  'done',
  'pending',
  'cancelled',
  'reschedule',
] as const;

export type DispatchOutcome = (typeof DISPATCH_OUTCOME_VALUES)[number];

export const DISPATCH_OUTCOME_SET: ReadonlySet<string> = new Set<string>(DISPATCH_OUTCOME_VALUES);

export const DISPATCH_OUTCOME_LABELS: Record<DispatchOutcome, string> = {
  done: 'Done',
  pending: 'Pending',
  cancelled: 'Cancelled',
  reschedule: 'Reschedule',
};

export const ACTIVE_REVISION_STATUSES: readonly WoStatus[] = ['revision'];
export const WAITING_VERIFICATION_STATUSES: readonly WoStatus[] = ['waiting_verification'];

/**
 * Status yang tidak dihitung overdue:
 * - done & cancelled: final
 * - waiting_verification: menunggu QC Dispatch
 * - reschedule: TIDAK dikecualikan permanen; dievaluasi terhadap appointment_date baru.
 */
export const NON_OVERDUE_STATUSES: readonly WoStatus[] = [
  'done',
  'cancelled',
  'waiting_verification',
];
export const UNASSIGNED_EXCLUDED_STATUSES: readonly WoStatus[] = ['cancelled'];
export const ASSIGN_EXCLUDED_STATUSES: readonly WoStatus[] = [
  'done',
  'cancelled',
  'waiting_verification',
];
export const INSTALLER_FINISHED_STATUSES: readonly WoStatus[] = [
  'waiting_verification',
  'done',
  'cancelled',
];
export const INSTALLER_TODAY_EXCLUDED_STATUSES: readonly WoStatus[] = [
  'waiting_verification',
  'done',
  'cancelled',
  'revision',
];

export const METRIC_WAITING_STATUSES: readonly WoStatus[] = [
  'unassigned',
  'pending',
  'waiting_verification',
  'revision',
  'reschedule',
];
export const METRIC_IN_PROGRESS_STATUSES: readonly WoStatus[] = ['assigned', 'on_progress'];
export const METRIC_COMPLETED_STATUSES: readonly WoStatus[] = ['done'];

export const WO_STATUS_LABELS: Record<WoStatus, string> = {
  unassigned: 'Unassigned',
  assigned: 'Assigned',
  on_progress: 'Proses',
  waiting_verification: 'Verifikasi',
  revision: 'Revisi',
  done: 'Done',
  pending: 'Pending',
  cancelled: 'Cancelled',
  reschedule: 'Reschedule',
};

export function isWoStatus(value: string | null | undefined): value is WoStatus {
  if (!value) return false;
  return WO_STATUS_SET.has(value);
}

export function isDispatchOutcome(value: string | null | undefined): value is DispatchOutcome {
  if (!value) return false;
  return DISPATCH_OUTCOME_SET.has(value);
}

export function normalizeDispatchOutcome(
  value: string | null | undefined,
): DispatchOutcome | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return isDispatchOutcome(normalized) ? normalized : null;
}

/**
 * Normalisasi nilai filter/data status WO ke 9 status kanonik aplikasi.
 * Nilai legacy database 'approved' dikonversi otomatis menjadi 'done' agar
 * tidak lagi muncul sebagai status aktif maupun label UI.
 */
export function normalizeWoStatusFilter(value: string | null | undefined): WoStatus | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'approved') return 'done';
  return isWoStatus(normalized) ? normalized : null;
}

export function getWoStatusLabel(status: string): string {
  const normalized = normalizeWoStatusFilter(status);
  return normalized ? WO_STATUS_LABELS[normalized] : status;
}

export const RESCHEDULE_BLOCKED_STATUSES: readonly WoStatus[] = [
  'done',
  'cancelled',
  'waiting_verification',
];

const RESCHEDULE_BLOCKED_SET: ReadonlySet<string> = new Set<string>(RESCHEDULE_BLOCKED_STATUSES);

export const RESCHEDULE_REASSIGN_WARNING =
  'Installer akan dilepas dan WO perlu di-assign ulang.';

export function getRescheduleSkipReason(status: string | null | undefined): string | null {
  const normalized = normalizeWoStatusFilter(status) ?? (status ?? '').trim().toLowerCase();
  if (!RESCHEDULE_BLOCKED_SET.has(normalized)) return null;
  if (normalized === 'done') {
    return 'Dilewati: WO berstatus done (sudah final) dan tidak dapat di-reschedule.';
  }
  if (normalized === 'cancelled') {
    return 'Dilewati: WO berstatus cancelled (sudah dibatalkan) dan tidak dapat di-reschedule.';
  }
  return 'Dilewati: WO berstatus waiting_verification (menunggu verifikasi) dan tidak dapat di-reschedule.';
}

export function isRescheduleBlockedStatus(status: string | null | undefined): boolean {
  return getRescheduleSkipReason(status) !== null;
}
