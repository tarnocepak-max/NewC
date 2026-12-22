interface StatusTextProps {
  status: string;
}

const STATUS_STYLES: Record<string, string> = {
  // Done / Sukses
  selesai: 'bg-status-done-bg text-status-done border-status-done-border',
  aktif: 'bg-status-done-bg text-status-done border-status-done-border',
  verified: 'bg-status-done-bg text-status-done border-status-done-border',
  approved: 'bg-status-done-bg text-status-done border-status-done-border',
  approve: 'bg-status-done-bg text-status-done border-status-done-border',
  done: 'bg-status-done-bg text-status-done border-status-done-border',
  'tepat waktu': 'bg-status-done-bg text-status-done border-status-done-border',
  tepat_waktu: 'bg-status-done-bg text-status-done border-status-done-border',
  online: 'bg-status-done-bg text-status-done border-status-done-border',

  // Reschedule / Info
  proses: 'bg-status-info-bg text-status-info border-status-info-border',
  progress: 'bg-status-info-bg text-status-info border-status-info-border',
  'on progress': 'bg-status-info-bg text-status-info border-status-info-border',
  on_progress: 'bg-status-info-bg text-status-info border-status-info-border',
  assigned: 'bg-status-info-bg text-status-info border-status-info-border',
  ditugaskan: 'bg-status-info-bg text-status-info border-status-info-border',
  jalan: 'bg-status-info-bg text-status-info border-status-info-border',
  rescheduled: 'bg-status-info-bg text-status-info border-status-info-border',
  reschedule: 'bg-status-info-bg text-status-info border-status-info-border',
  'dalam batas': 'bg-status-info-bg text-status-info border-status-info-border',

  // Pending / Peringatan
  menunggu: 'bg-status-pending-bg text-status-pending border-status-pending-border',
  terjadwal: 'bg-status-pending-bg text-status-pending border-status-pending-border',
  pending: 'bg-status-pending-bg text-status-pending border-status-pending-border',
  open: 'bg-status-pending-bg text-status-pending border-status-pending-border',
  waiting_verification: 'bg-status-pending-bg text-status-pending border-status-pending-border',
  'menunggu verifikasi': 'bg-status-pending-bg text-status-pending border-status-pending-border',
  'mendekati batas': 'bg-status-pending-bg text-status-pending border-status-pending-border',
  'belum assign': 'bg-status-pending-bg text-status-pending border-status-pending-border',
  'belum check-in': 'bg-status-pending-bg text-status-pending border-status-pending-border',

  // Cancel / Bahaya
  overdue: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  terlambat: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  batal: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  cancelled: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  canceled: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  cancel: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  gagal: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  rejected: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  revision: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  revisi: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
  need_revision: 'bg-status-cancel-bg text-status-cancel border-status-cancel-border',
};

const DISPLAY_LABELS: Record<string, string> = {
  waiting_verification: 'Verifikasi',
  'menunggu verifikasi': 'Verifikasi',
  need_revision: 'Revisi',
  revision: 'Revisi',
  approve: 'Approve',
  approved: 'Approved',
  on_progress: 'Proses',
  'on progress': 'Proses',
};

export function StatusText({ status }: StatusTextProps) {
  const normalized = (status || '').trim().toLowerCase();
  const tone =
    STATUS_STYLES[normalized] ??
    'bg-status-neutral-bg text-status-neutral border-status-neutral-border';
  const label = DISPLAY_LABELS[normalized] ?? (status || '—');

  return (
    <span
      className={`status-badge-tactile inline-flex items-center justify-center rounded-lg border px-2.5 font-display font-semibold tracking-[0.01em] whitespace-nowrap shrink-0 ${tone}`}
    >
      {label}
    </span>
  );
}
