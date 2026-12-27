import type { HTMLAttributes, ReactNode } from 'react';
import { WO_STATUS_LABELS, normalizeWoStatusFilter } from '../../lib/woStatus';

export type NeonBadgeVariant =
  | 'neon-neutral'
  | 'neon-info'
  | 'neon-progress'
  | 'neon-pending'
  | 'neon-warning'
  | 'neon-revision'
  | 'neon-success'
  | 'neon-reschedule'
  | 'neon-danger';

export type BadgeTone =
  | 'done'
  | 'success'
  | 'pending'
  | 'warning'
  | 'revision'
  | 'progress'
  | 'cancel'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'primary'
  | 'reschedule';

export type BadgeSize = 'compact' | 'default';

export interface ResolvedStatusBadge {
  variant: NeonBadgeVariant;
  label: string;
  showDot: boolean;
}

const TONE_TO_VARIANT: Record<BadgeTone, NeonBadgeVariant> = {
  done: 'neon-success',
  success: 'neon-success',
  pending: 'neon-pending',
  warning: 'neon-warning',
  revision: 'neon-revision',
  progress: 'neon-progress',
  cancel: 'neon-danger',
  danger: 'neon-danger',
  info: 'neon-info',
  neutral: 'neon-neutral',
  primary: 'neon-reschedule',
  reschedule: 'neon-reschedule',
};

const STATUS_BADGE_MAP: Record<string, { variant: NeonBadgeVariant; showDot: boolean }> = {
  // Neutral / Silver Neon
  unassigned: { variant: 'neon-neutral', showDot: false },
  offline: { variant: 'neon-neutral', showDot: false },
  nonaktif: { variant: 'neon-neutral', showDot: false },
  inactive: { variant: 'neon-neutral', showDot: false },
  closed: { variant: 'neon-neutral', showDot: false },
  tertutup: { variant: 'neon-neutral', showDot: false },
  locked: { variant: 'neon-neutral', showDot: false },
  terkunci: { variant: 'neon-neutral', showDot: false },
  'selesai (pulang)': { variant: 'neon-neutral', showDot: false },

  // Info / Blue Neon
  assigned: { variant: 'neon-info', showDot: false },
  ditugaskan: { variant: 'neon-info', showDot: false },
  'dalam batas': { variant: 'neon-info', showDot: false },
  cuti: { variant: 'neon-info', showDot: false },
  izin: { variant: 'neon-info', showDot: false },
  sakit: { variant: 'neon-info', showDot: false },
  provisioning: { variant: 'neon-info', showDot: false },

  // Progress / Cyan Neon (live active work)
  on_progress: { variant: 'neon-progress', showDot: true },
  'on progress': { variant: 'neon-progress', showDot: true },
  proses: { variant: 'neon-progress', showDot: true },
  progress: { variant: 'neon-progress', showDot: true },
  jalan: { variant: 'neon-progress', showDot: true },
  syncing: { variant: 'neon-progress', showDot: true },
  uploading: { variant: 'neon-progress', showDot: true },
  mengirim: { variant: 'neon-progress', showDot: true },
  mengunggah: { variant: 'neon-progress', showDot: true },
  'memeriksa...': { variant: 'neon-progress', showDot: true },

  // Pending / Yellow Neon
  pending: { variant: 'neon-pending', showDot: true },
  menunggu: { variant: 'neon-pending', showDot: true },
  terjadwal: { variant: 'neon-pending', showDot: false },
  open: { variant: 'neon-pending', showDot: false },
  requested: { variant: 'neon-pending', showDot: true },
  missing: { variant: 'neon-pending', showDot: false },
  queued: { variant: 'neon-pending', showDot: true },
  'belum assign': { variant: 'neon-pending', showDot: false },
  'belum absen': { variant: 'neon-pending', showDot: false },
  'belum check-in': { variant: 'neon-pending', showDot: false },
  'wajib ganti': { variant: 'neon-pending', showDot: false },

  // Warning / Amber Neon
  waiting_verification: { variant: 'neon-warning', showDot: true },
  'menunggu verifikasi': { variant: 'neon-warning', showDot: true },
  verifikasi: { variant: 'neon-warning', showDot: true },
  'mendekati batas': { variant: 'neon-warning', showDot: true },

  // Revision / Orange Neon
  revision: { variant: 'neon-revision', showDot: true },
  revisi: { variant: 'neon-revision', showDot: true },
  need_revision: { variant: 'neon-revision', showDot: true },
  returned: { variant: 'neon-revision', showDot: true },

  // Success / Green Neon (dot strictly for live presence states)
  approved: { variant: 'neon-success', showDot: false },
  approve: { variant: 'neon-success', showDot: false },
  disetujui: { variant: 'neon-success', showDot: false },
  verified: { variant: 'neon-success', showDot: false },
  done: { variant: 'neon-success', showDot: false },
  complete: { variant: 'neon-success', showDot: false },
  completed: { variant: 'neon-success', showDot: false },
  selesai: { variant: 'neon-success', showDot: false },
  aktif: { variant: 'neon-success', showDot: false },
  ready: { variant: 'neon-success', showDot: false },
  'tepat waktu': { variant: 'neon-success', showDot: false },
  tepat_waktu: { variant: 'neon-success', showDot: false },
  konfirmasi: { variant: 'neon-success', showDot: false },
  terkirim: { variant: 'neon-success', showDot: false },
  berhasil: { variant: 'neon-success', showDot: false },
  online: { variant: 'neon-success', showDot: true },
  hadir: { variant: 'neon-success', showDot: true },
  terhubung: { variant: 'neon-success', showDot: true },

  // Reschedule / Violet Neon
  rescheduled: { variant: 'neon-reschedule', showDot: false },
  reschedule: { variant: 'neon-reschedule', showDot: false },

  // Danger / Red Neon
  cancelled: { variant: 'neon-danger', showDot: false },
  canceled: { variant: 'neon-danger', showDot: false },
  cancel: { variant: 'neon-danger', showDot: false },
  batal: { variant: 'neon-danger', showDot: false },
  gagal: { variant: 'neon-danger', showDot: false },
  error: { variant: 'neon-danger', showDot: false },
  rejected: { variant: 'neon-danger', showDot: false },
  ditolak: { variant: 'neon-danger', showDot: false },
  overdue: { variant: 'neon-danger', showDot: false },
  terlambat: { variant: 'neon-danger', showDot: false },
  timeout: { variant: 'neon-danger', showDot: false },
  'gangguan channel': { variant: 'neon-danger', showDot: false },
  kendala: { variant: 'neon-danger', showDot: false },
};

const DISPLAY_LABELS: Record<string, string> = {
  ...WO_STATUS_LABELS,
  'menunggu verifikasi': 'Verifikasi',
  need_revision: 'Revisi',
  returned: 'Revisi',
  revisi: 'Revisi',
  approve: 'Approve',
  'on progress': 'Proses',
  canceled: 'Cancelled',
  cancel: 'Cancel',
  reschedule: 'Reschedule',
  rescheduled: 'Rescheduled',
  pending: 'Menunggu',
  uploading: 'Mengirim',
  error: 'Gagal',
};

export function resolveStatusBadge(status: string | null | undefined): ResolvedStatusBadge {
  const raw = (status || '').trim();
  if (!raw || raw === '—' || raw === '-') {
    return { variant: 'neon-neutral', label: raw || '—', showDot: false };
  }

  const normalized = raw.toLowerCase();
  const woEnum = normalizeWoStatusFilter(normalized);
  if (woEnum) {
    const entry = STATUS_BADGE_MAP[woEnum];
    return {
      variant: entry?.variant ?? 'neon-neutral',
      label: WO_STATUS_LABELS[woEnum],
      showDot: entry?.showDot ?? false,
    };
  }

  const exact = STATUS_BADGE_MAP[normalized];
  if (exact) {
    return {
      variant: exact.variant,
      label: DISPLAY_LABELS[normalized] ?? raw,
      showDot: exact.showDot,
    };
  }

  if (normalized.startsWith('cuti') || normalized.startsWith('izin') || normalized.startsWith('sakit')) {
    return { variant: 'neon-info', label: raw, showDot: false };
  }
  if (normalized.includes('revis') || normalized.includes('return')) {
    return { variant: 'neon-revision', label: raw, showDot: true };
  }
  if (normalized.includes('verif')) {
    return { variant: 'neon-warning', label: raw, showDot: true };
  }
  if (normalized.includes('resched')) {
    return { variant: 'neon-reschedule', label: raw, showDot: false };
  }
  if (normalized.includes('proses') || normalized.includes('progress') || normalized.includes('jalan') || normalized.includes('sync')) {
    return { variant: 'neon-progress', label: raw, showDot: true };
  }
  if (normalized.includes('cancel') || normalized.includes('batal') || normalized.includes('overdue') || normalized.includes('gagal') || normalized.includes('error')) {
    return { variant: 'neon-danger', label: raw, showDot: false };
  }
  if (normalized.includes('pending') || normalized.includes('menunggu')) {
    return { variant: 'neon-pending', label: raw, showDot: true };
  }
  if (normalized.includes('approv') || normalized.includes('done') || normalized.includes('complete')) {
    return { variant: 'neon-success', label: raw, showDot: false };
  }

  return {
    variant: 'neon-neutral',
    label: DISPLAY_LABELS[normalized] ?? raw,
    showDot: false,
  };
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: NeonBadgeVariant;
  tone?: BadgeTone;
  size?: BadgeSize;
  dot?: boolean;
  wrap?: boolean;
  onDark?: boolean;
  glossy?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

export function Badge({
  variant,
  tone = 'neutral',
  size = 'default',
  dot = false,
  wrap = false,
  onDark = false,
  glossy = false,
  icon,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  const resolvedVariant = variant ?? TONE_TO_VARIANT[tone] ?? 'neon-neutral';
  const sizeClass = size === 'compact' ? 'neon-badge-compact' : 'neon-badge-default';

  return (
    <span
      className={`neon-badge ${sizeClass} ${resolvedVariant} ${
        glossy ? 'wo-status-glass-pill' : ''
      } ${wrap ? 'neon-badge-wrap' : ''} ${
        onDark ? 'neon-badge-on-dark' : ''
      } tabular-nums ${className}`}
      {...rest}
    >
      {dot && <span className="neon-dot" aria-hidden="true" />}
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      <span className={wrap ? 'min-w-0' : 'truncate'}>{children}</span>
    </span>
  );
}

export interface CounterBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  count: number;
  max?: number;
  variant?: NeonBadgeVariant;
  solidSurface?: boolean;
}

export function CounterBadge({
  count,
  max,
  variant = 'neon-danger',
  solidSurface = false,
  className = '',
  ...rest
}: CounterBadgeProps) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const text =
    typeof max === 'number' && Number.isFinite(max) && safeCount > max
      ? `${max}+`
      : String(safeCount);

  return (
    <span
      className={`neon-counter ${variant} ${
        solidSurface ? 'neon-counter-solid-surface' : ''
      } ${className}`}
      {...rest}
    >
      {text}
    </span>
  );
}
