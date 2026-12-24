import type { ReactNode } from 'react';
import { AlertCircle, Clock, CloudOff, X } from 'lucide-react';
import { Button, Modal } from '../../ui';

export interface WoStatusModalShellProps {
  open: boolean;
  titleId: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  submitting?: boolean;
  isDirty?: boolean;
  blockDismiss?: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}

export function WoStatusModalShell({
  open,
  titleId,
  title,
  subtitle,
  icon,
  submitting = false,
  isDirty = false,
  blockDismiss = false,
  onClose,
  footer,
  children,
}: WoStatusModalShellProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId={titleId}
      title={title}
      subtitle={subtitle}
      icon={icon}
      size="lg"
      isDirty={isDirty}
      submitting={submitting}
      blockDismiss={blockDismiss}
      footer={footer}
      discardTitle="Buang perubahan status WO?"
      discardDescription="Perubahan yang belum disimpan akan hilang jika Anda menutup formulir ini sekarang."
    >
      <div className="space-y-4">{children}</div>
    </Modal>
  );
}

export interface WoStatusModalFooterProps {
  tone: 'emerald' | 'danger';
  submitting: boolean;
  hasQueuedReport: boolean;
  saveDisabled: boolean;
  saveIcon: ReactNode;
  saveDataTestId?: string;
  onCancel: () => void;
  onSave: () => void;
}

export function WoStatusModalFooter({
  tone,
  submitting,
  hasQueuedReport,
  saveDisabled,
  saveIcon,
  saveDataTestId,
  onCancel,
  onSave,
}: WoStatusModalFooterProps) {
  const variant = tone === 'emerald' ? 'success' : 'danger';

  return (
    <div className="w-full flex items-center gap-2.5">
      <Button
        type="button"
        variant="secondary"
        size="lg"
        disabled={submitting}
        onClick={onCancel}
        className="flex-1"
      >
        Batal
      </Button>
      <Button
        type="button"
        variant={variant}
        size="lg"
        loading={submitting}
        disabled={saveDisabled}
        onClick={onSave}
        data-testid={saveDataTestId}
        leftIcon={hasQueuedReport ? <Clock className="w-4 h-4 shrink-0" /> : saveIcon}
        className="flex-[1.5]"
      >
        {submitting ? 'Menyimpan...' : hasQueuedReport ? 'Menunggu Sinkron' : 'Simpan'}
      </Button>
    </div>
  );
}

export interface WoStatusModalErrorBannerProps {
  message: string;
  dataTestId?: string;
  onDismiss: () => void;
}

export function WoStatusModalErrorBanner({
  message,
  dataTestId,
  onDismiss,
}: WoStatusModalErrorBannerProps) {
  return (
    <div
      role="alert"
      data-testid={dataTestId}
      className="p-2.5 rounded-[12px] bg-status-cancel-bg border border-status-cancel-border text-status-cancel text-xs font-medium flex items-start gap-2"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup pesan error"
        className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function WoStatusModalQueueNotices({
  hasQueuedReport,
  isOnline,
}: {
  hasQueuedReport: boolean;
  isOnline: boolean;
}) {
  return (
    <>
      {hasQueuedReport && (
        <div className="p-2.5 rounded-[12px] bg-secondary border border-lilac-soft text-primary text-xs font-semibold flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-primary" />
          <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
        </div>
      )}

      {!isOnline && !hasQueuedReport && (
        <div className="p-2.5 rounded-[12px] bg-status-pending-bg border border-status-pending-border text-status-pending text-xs flex items-center gap-2">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>
            Sedang offline: laporan akan masuk antrean IndexedDB dan dikirim otomatis saat online.
          </span>
        </div>
      )}
    </>
  );
}
