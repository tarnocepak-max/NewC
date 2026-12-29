import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, Loader2 } from 'lucide-react';

export interface LogoutConfirmModalProps {
  open: boolean;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Dialog konfirmasi logout bersama untuk Sidebar dan halaman Profil Saya.
 * Menggunakan bahasa dan gaya visual glass/tactile MoraJaws yang konsisten.
 */
export function LogoutConfirmModal({
  open,
  submitting,
  error,
  onCancel,
  onConfirm,
}: LogoutConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onCancel, submitting]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-deep/45 backdrop-blur-[4px] p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mj-logout-dialog-title"
        aria-describedby="mj-logout-dialog-desc"
        className="w-full max-w-[400px] tactile-menu rounded-[20px] p-5 sm:p-6 space-y-5 shadow-[0_24px_60px_-16px_rgba(32,12,68,0.38)]"
      >
        <div className="flex items-start gap-3.5">
          <div
            className="w-10 h-10 rounded-[12px] bg-status-cancel-bg border border-status-cancel-border flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <LogOut className="w-[18px] h-[18px] text-status-cancel" strokeWidth={2} />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="mj-logout-dialog-title"
              className="font-display text-[16px] font-semibold text-ink leading-snug"
            >
              Keluar dari Akun?
            </h3>
            <p
              id="mj-logout-dialog-desc"
              className="mt-1.5 text-[13px] text-ink-secondary leading-relaxed"
            >
              Apakah Anda yakin ingin keluar dari akun MoraJaws?
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-[12px] bg-status-cancel-bg border border-status-cancel-border text-[12.5px] text-status-cancel leading-snug"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="min-h-[44px] px-4 tactile-control rounded-[12px] text-[13px] font-medium text-ink-secondary hover:text-ink disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="min-h-[44px] px-4 bg-status-cancel hover:opacity-90 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-cancel focus-visible:ring-offset-2"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={2} aria-hidden="true" />
            ) : (
              <LogOut className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{submitting ? 'Memproses...' : 'Ya, Keluar'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
