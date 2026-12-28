import type { ReactNode } from 'react';
import { AlertCircle, Clock, CloudOff, X } from 'lucide-react';
import { Button, LiquidSubmitButton, Modal, type LiquidSubmitState } from '../../ui';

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
  beforeSave?: () => boolean | Promise<boolean>;
  onSave: () => Promise<boolean> | boolean | void;
  onSaveDone?: (ok: boolean) => void;
  onSaveStateChange?: (state: LiquidSubmitState) => void;
  resetRetryKey?: string | number;
}

export function WoStatusModalFooter({
  tone,
  submitting,
  hasQueuedReport,
  saveDisabled,
  saveIcon,
  saveDataTestId,
  onCancel,
  beforeSave,
  onSave,
  onSaveDone,
  onSaveStateChange,
  resetRetryKey,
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
        className="flex-1 h-[56px] rounded-[18px]"
      >
        Batal
      </Button>
      <LiquidSubmitButton
        variant={variant}
        disabled={saveDisabled}
        beforeSubmit={beforeSave}
        onSubmit={async () => Boolean(await onSave())}
        onDone={onSaveDone}
        onStateChange={onSaveStateChange}
        resetRetryKey={resetRetryKey}
        data-testid={saveDataTestId}
        wrapperClassName="flex-[1.5]"
      >
        {hasQueuedReport ? <Clock className="w-4 h-4 shrink-0" /> : saveIcon}
        <span>{hasQueuedReport ? 'Menunggu Sinkron' : 'Simpan'}</span>
      </LiquidSubmitButton>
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
