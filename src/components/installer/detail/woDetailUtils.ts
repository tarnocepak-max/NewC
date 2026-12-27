import { isWoCancelled, isWoCompleted, isWoWaitingVerification } from '../../../lib/leaderOps';
import { isRevisionWorkOrder } from '../../../lib/installerOps';
import type {
  CheckinWorkflowStatus,
  EvidenceRecord,
  QueuedUploadItem,
  WorkOrderRow,
} from '../../../types/app';
import { resolveStatusBadge, type NeonBadgeVariant } from '../../ui';

export async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildQuickCopyPayload(order: WorkOrderRow, fullAddress: string): string {
  const lines: string[] = [];
  if (order.ticketCode) lines.push(`WO Number: ${order.ticketCode}`);
  if (order.customerName) lines.push(`Customer Name: ${order.customerName}`);
  if (order.customerId) lines.push(`ID Customer: ${order.customerId}`);
  if (fullAddress) lines.push(`Alamat: ${fullAddress}`);
  return lines.join('\n');
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'TK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatClockTimer(startIso: string | null | undefined, nowMs: number): string {
  if (!startIso) return '00:00:00';
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return '00:00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function isWorkOrderLocked(order: WorkOrderRow): boolean {
  return (
    isWoCompleted(order.status) ||
    isWoCancelled(order.status) ||
    isWoWaitingVerification(order.status)
  );
}

export function getWoStatusMeta(order: WorkOrderRow): {
  label: string;
  variant: NeonBadgeVariant;
  showDot: boolean;
  className: string;
  locked: boolean;
  revision: boolean;
} {
  const revision = isRevisionWorkOrder(order);
  const locked = isWorkOrderLocked(order);
  const rawLabel = (order.status || 'Menunggu').trim();
  const resolved = resolveStatusBadge(rawLabel);

  if (isWoCompleted(order.status)) {
    return {
      label: resolved.label,
      variant: 'neon-success',
      showDot: false,
      className: 'neon-badge neon-badge-default neon-success',
      locked,
      revision,
    };
  }
  if (isWoCancelled(order.status)) {
    return {
      label: resolved.label,
      variant: 'neon-danger',
      showDot: false,
      className: 'neon-badge neon-badge-default neon-danger',
      locked,
      revision,
    };
  }
  if (isWoWaitingVerification(order.status)) {
    return {
      label: resolved.label,
      variant: 'neon-warning',
      showDot: true,
      className: 'neon-badge neon-badge-default neon-warning',
      locked,
      revision,
    };
  }
  if (revision) {
    return {
      label: resolved.label,
      variant: 'neon-revision',
      showDot: true,
      className: 'neon-badge neon-badge-default neon-revision',
      locked,
      revision,
    };
  }
  return {
    label: resolved.label,
    variant: resolved.variant,
    showDot: resolved.showDot,
    className: `neon-badge neon-badge-default ${resolved.variant}`,
    locked,
    revision,
  };
}

export type UnsuccessResultType = 'pending' | 'reschedule' | 'cancel';

export function getUnsuccessResults(_hasCheckin?: boolean): UnsuccessResultType[] {
  return ['pending', 'reschedule', 'cancel'];
}

export function getEntryTimestampMs(entry: {
  source: 'remote' | 'queue';
  record?: { meta?: Record<string, unknown> | null; createdAt?: string | null };
  item?: { meta?: Record<string, unknown> | null; createdAt?: string | null };
}): number {
  const raw = entry.source === 'queue' ? entry.item : entry.record;
  const capturedIso =
    raw?.meta && typeof raw.meta.captured_at_iso === 'string'
      ? raw.meta.captured_at_iso
      : raw?.createdAt;
  if (!capturedIso) return 0;
  const ms = Date.parse(capturedIso);
  return Number.isFinite(ms) ? ms : 0;
}

export function getLatestCheckinEntry<
  T extends {
    source: 'remote' | 'queue';
    record?: { meta?: Record<string, unknown> | null; createdAt?: string | null };
    item?: { meta?: Record<string, unknown> | null; createdAt?: string | null };
  },
>(entries: T[]): T | null {
  if (entries.length === 0) return null;
  let latest = entries[0];
  let latestMs = getEntryTimestampMs(latest);
  for (let i = 1; i < entries.length; i += 1) {
    const candidate = entries[i];
    const candidateMs = getEntryTimestampMs(candidate);
    if (
      candidateMs > latestMs ||
      (candidateMs === latestMs && candidate.source === 'queue' && latest.source !== 'queue')
    ) {
      latest = candidate;
      latestMs = candidateMs;
    }
  }
  return latest;
}

export function getMissingMandatoryPhotos(params: {
  hasCheckin: boolean;
  hasFatPole: boolean;
  hasFatAttenuation: boolean;
}): string[] {
  const missing: string[] = [];
  if (!params.hasCheckin) missing.push('Foto Rumah');
  if (!params.hasFatPole) missing.push('FAT Pole');
  if (!params.hasFatAttenuation) missing.push('Redaman FAT');
  return missing;
}

export function validateReportSubmission(params: {
  result: '' | 'done' | 'pending' | 'reschedule' | 'cancel';
  hasCheckin: boolean;
  hasFatPole: boolean;
  hasFatAttenuation: boolean;
  rescheduleDate: string;
  note: string;
}): string[] {
  const errs: string[] = [];
  if (!params.result) {
    return ['Pilih hasil laporan (Complete / Pending / Reschedule / Cancel).'];
  }
  if (!params.hasCheckin) errs.push('Check-in (foto rumah)');
  if (!params.hasFatPole) errs.push('FAT Pole');
  if (!params.hasFatAttenuation) errs.push('Redaman FAT');
  if (params.result === 'reschedule' && !params.rescheduleDate.trim()) {
    errs.push('Tanggal jadwal ulang wajib diisi untuk hasil Reschedule.');
  }
  if (!params.note.trim()) {
    errs.push('Catatan laporan wajib diisi.');
  }
  return errs;
}

export interface CheckinWorkflowSummary {
  status: CheckinWorkflowStatus;
  confirmed: boolean;
  pending: boolean;
  failed: boolean;
  latestError: string | null;
}

/**
 * Resolves the authoritative four-state Check-in workflow for a single Work Order.
 * Only persisted backend evidence (`kind === 'checkin'`) scoped to `woId` yields CHECKIN_CONFIRMED.
 * Locally queued offline photos never count as confirmed Check-in.
 */
export function resolveCheckinWorkflowStatus(params: {
  woId: string;
  remoteEvidence: EvidenceRecord[];
  queuedUploads: QueuedUploadItem[];
  reconciling?: boolean;
}): CheckinWorkflowSummary {
  const { woId, remoteEvidence, queuedUploads, reconciling = false } = params;
  const hasRemoteCheckin = remoteEvidence.some(
    (r) => r.woId === woId && r.kind === 'checkin',
  );
  if (hasRemoteCheckin) {
    return {
      status: 'CHECKIN_CONFIRMED',
      confirmed: true,
      pending: false,
      failed: false,
      latestError: null,
    };
  }

  const queuedCheckins = queuedUploads.filter(
    (u) => u.woId === woId && u.itemType === 'evidence' && u.kind === 'checkin',
  );
  const hasActiveQueue = queuedCheckins.some(
    (u) => u.status === 'pending' || u.status === 'uploading',
  );
  if (reconciling || hasActiveQueue) {
    return {
      status: 'CHECKIN_PENDING',
      confirmed: false,
      pending: true,
      failed: false,
      latestError: null,
    };
  }

  const failedCheckin = queuedCheckins
    .filter((u) => u.status === 'error')
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))[0];
  if (failedCheckin) {
    return {
      status: 'CHECKIN_FAILED',
      confirmed: false,
      pending: false,
      failed: true,
      latestError: failedCheckin.lastError || 'Check-in gagal dikonfirmasi server.',
    };
  }

  return {
    status: 'NOT_CHECKED_IN',
    confirmed: false,
    pending: false,
    failed: false,
    latestError: null,
  };
}
