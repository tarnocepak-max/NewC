import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Clock, CloudOff, Loader2, X } from 'lucide-react';

export interface WoStatusModalShellProps {
  open: boolean;
  titleId: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  submitting?: boolean;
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
  blockDismiss = false,
  onClose,
  footer,
  children,
}: WoStatusModalShellProps) {
  useEffect(() => {
    if (!open || blockDismiss) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [blockDismiss, onClose, open, submitting]);

  if (!open) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-[#21152F]/35 backdrop-blur-[4px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !blockDismiss) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-xl max-h-[92dvh] rounded-t-[22px] sm:rounded-[20px] border border-[#E7DDF2] bg-white/95 text-[#21152F] shadow-[0_24px_56px_-12px_rgba(33,21,47,0.22)] flex flex-col overflow-hidden"
      >
        {/* Mobile Sheet Handle */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-[#D4C2F8]" />
        </div>

        {/* Header */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-[#E7DDF2] bg-gradient-to-r from-[#F5EEFF] via-[#F8F6FC] to-[#F5EEFF] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-[12px] bg-white border border-[#D4C2F8] flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div className="min-w-0 flex-1">
              <h2
                id={titleId}
                className="font-display font-extrabold text-sm sm:text-base leading-snug break-normal [overflow-wrap:anywhere] text-[#21152F]"
              >
                {title}
              </h2>
              <p className="text-[11px] leading-snug break-normal [overflow-wrap:anywhere] mt-0.5 text-[#655B72]">
                {subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup dialog"
            className="min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] rounded-[12px] border border-[#D4C2F8] bg-white hover:bg-[#F5EEFF] text-[#35105E] shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_2px_4px_rgba(33,21,47,0.06)] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="space-y-4">{children}</div>
        </div>

        {/* Footer */}
        <footer className="px-4 sm:px-5 py-3 border-t border-[#E7DDF2] bg-[#FAF5FF] flex items-center justify-end gap-2 shrink-0 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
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

const SAVE_TONE_CLASSES: Record<'emerald' | 'danger', string> = {
  emerald:
    'border-[#1B6B4D]/40 bg-gradient-to-b from-[#27A074] to-[#218A63] hover:from-[#218A63] hover:to-[#1B6B4D] text-white shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_4px_12px_-2px_rgba(33,138,99,0.35)]',
  danger:
    'border-[#991B1B]/40 bg-gradient-to-b from-[#DC2626] to-[#BA1A1A] hover:from-[#BA1A1A] hover:to-[#991B1B] text-white shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_4px_12px_-2px_rgba(186,26,26,0.35)]',
};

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
  return (
    <div className="w-full flex items-center gap-2.5">
      <button
        type="button"
        disabled={submitting}
        onClick={onCancel}
        className="min-h-[48px] flex-1 py-2.5 px-4 rounded-xl border border-[#D4C2F8] bg-white hover:bg-[#F5EEFF] text-[#35105E] shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_1px_3px_rgba(33,21,47,0.06)] text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
      >
        Batal
      </button>
      <button
        type="button"
        disabled={saveDisabled}
        onClick={onSave}
        data-testid={saveDataTestId}
        className={`min-h-[48px] flex-[1.5] py-2.5 px-4 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${SAVE_TONE_CLASSES[tone]}`}
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Menyimpan...</span>
          </>
        ) : hasQueuedReport ? (
          <>
            <Clock className="w-4 h-4" />
            <span>Menunggu Sinkron</span>
          </>
        ) : (
          <>
            {saveIcon}
            <span>Simpan</span>
          </>
        )}
      </button>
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
      className="p-2.5 rounded-xl bg-[#FCE9EB] border border-[#F3C5CA] text-[#9B2C37] text-xs font-medium flex items-start gap-2"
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
        <div className="p-2.5 rounded-xl bg-[#F5EEFF] border border-[#D4C2F8] text-[#35105E] text-xs font-semibold flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-[#7135B5]" />
          <span>Laporan sudah berada di antrean sinkronisasi offline.</span>
        </div>
      )}

      {!isOnline && !hasQueuedReport && (
        <div className="p-2.5 rounded-xl bg-[#FFF2D9] border border-[#F2CF95] text-[#9D661F] text-xs flex items-center gap-2">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>
            Sedang offline: laporan akan masuk antrean IndexedDB dan dikirim otomatis saat online.
          </span>
        </div>
      )}
    </>
  );
}
