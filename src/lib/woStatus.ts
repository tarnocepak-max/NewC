export const WO_STATUS_VALUES = [
  'unassigned',
  'assigned',
  'on_progress',
  'waiting_verification',
  'revision',
  'approved',
  'pending',
  'cancelled',
] as const;

export type WoStatus = (typeof WO_STATUS_VALUES)[number];

export const WO_STATUS_SET: ReadonlySet<string> = new Set<string>(WO_STATUS_VALUES);

export const ACTIVE_REVISION_STATUSES: readonly WoStatus[] = ['revision'];
export const WAITING_VERIFICATION_STATUSES: readonly WoStatus[] = ['waiting_verification'];
export const NON_OVERDUE_STATUSES: readonly WoStatus[] = ['approved', 'cancelled'];
export const UNASSIGNED_EXCLUDED_STATUSES: readonly WoStatus[] = ['cancelled'];
export const ASSIGN_EXCLUDED_STATUSES: readonly WoStatus[] = [
  'approved',
  'cancelled',
  'waiting_verification',
];
export const INSTALLER_FINISHED_STATUSES: readonly WoStatus[] = [
  'waiting_verification',
  'approved',
  'cancelled',
];
export const INSTALLER_TODAY_EXCLUDED_STATUSES: readonly WoStatus[] = [
  'waiting_verification',
  'approved',
  'cancelled',
  'revision',
];

export const METRIC_WAITING_STATUSES: readonly WoStatus[] = [
  'unassigned',
  'pending',
  'waiting_verification',
  'revision',
];
export const METRIC_IN_PROGRESS_STATUSES: readonly WoStatus[] = ['assigned', 'on_progress'];
export const METRIC_COMPLETED_STATUSES: readonly WoStatus[] = ['approved'];

export const WO_STATUS_LABELS: Record<WoStatus, string> = {
  unassigned: 'Unassigned',
  assigned: 'Assigned',
  on_progress: 'Proses',
  waiting_verification: 'Verifikasi',
  revision: 'Revisi',
  approved: 'Approved',
  pending: 'Pending',
  cancelled: 'Cancelled',
};

export function isWoStatus(value: string | null | undefined): value is WoStatus {
  if (!value) return false;
  return WO_STATUS_SET.has(value);
}

export function normalizeWoStatusFilter(value: string | null | undefined): WoStatus | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return isWoStatus(normalized) ? normalized : null;
}

export function getWoStatusLabel(status: string): string {
  const normalized = normalizeWoStatusFilter(status);
  return normalized ? WO_STATUS_LABELS[normalized] : status;
}

export const RESCHEDULE_BLOCKED_STATUSES: readonly WoStatus[] = [
  'approved',
  'cancelled',
  'waiting_verification',
];

const RESCHEDULE_BLOCKED_SET: ReadonlySet<string> = new Set<string>(RESCHEDULE_BLOCKED_STATUSES);

export const RESCHEDULE_REASSIGN_WARNING =
  'Installer akan dilepas dan WO perlu di-assign ulang.';

export function getRescheduleSkipReason(status: string | null | undefined): string | null {
  const normalized = (status ?? '').trim().toLowerCase();
  if (!RESCHEDULE_BLOCKED_SET.has(normalized)) return null;
  if (normalized === 'approved') {
    return 'Dilewati: WO berstatus approved (sudah final) dan tidak dapat di-reschedule.';
  }
  if (normalized === 'cancelled') {
    return 'Dilewati: WO berstatus cancelled (sudah dibatalkan) dan tidak dapat di-reschedule.';
  }
  return 'Dilewati: WO berstatus waiting_verification (menunggu verifikasi) dan tidak dapat di-reschedule.';
}

export function isRescheduleBlockedStatus(status: string | null | undefined): boolean {
  return getRescheduleSkipReason(status) !== null;
}

