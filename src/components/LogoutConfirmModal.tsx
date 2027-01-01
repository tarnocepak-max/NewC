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

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.getAttribute('aria-disabled') !== 'true' &&
      (el.offsetParent !== null || el.getClientRects().length > 0),
  );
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
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCancelRef = useRef(onCancel);
  const submittingRef = useRef(submitting);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Nonaktifkan interaksi keyboard & assistive tech di belakang modal selama terbuka.
    const savedInert: Array<{ el: HTMLElement; prevInert: boolean }> = [];
    for (const child of Array.from(document.body.children)) {
      if (
        !(child instanceof HTMLElement) ||
        child === overlayRef.current ||
        child.tagName === 'SCRIPT' ||
        child.tagName === 'STYLE' ||
        child.tagName === 'LINK' ||
        child.tagName === 'TEMPLATE'
      ) {
        continue;
      }
      savedInert.push({ el: child, prevInert: child.inert });
      child.inert = true;
    }

    const initialTarget = cancelBtnRef.current && !cancelBtnRef.current.disabled
      ? cancelBtnRef.current
      : dialogRef.current;
    initialTarget?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!submittingRef.current) {
          onCancelRef.current();
        }
        return;
      }

      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusables = getFocusableElements(dialog);
      if (focusables.length === 0) {
        e.preventDefault();
        e.stopPropagation();
        dialog.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active ? dialog.contains(active) : false;

      if (e.shiftKey) {
        if (!inside || active === dialog || active === first) {
          e.preventDefault();
          e.stopPropagation();
          last.focus({ preventScroll: true });
        }
      } else if (!inside || active === dialog || active === last) {
        e.preventDefault();
        e.stopPropagation();
        first.focus({ preventScroll: true });
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      for (const { el, prevInert } of savedInert) {
        el.inert = prevInert;
      }
      if (
        previousFocus &&
        previousFocus.isConnected &&
        !previousFocus.hasAttribute('disabled') &&
        previousFocus.getAttribute('aria-disabled') !== 'true' &&
        !previousFocus.closest('[inert]')
      ) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-0 z-modal flex items-center justify-center bg-deep/45 backdrop-blur-[4px] p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mj-logout-dialog-title"
        aria-describedby="mj-logout-dialog-desc"
        tabIndex={-1}
        className="w-full max-w-[400px] tactile-menu rounded-[20px] p-5 sm:p-6 space-y-5 shadow-[0_24px_60px_-16px_rgba(32,12,68,0.38)] focus:outline-none"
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
            className="min-h-[44px] px-4 tactile-control rounded-[12px] text-[13px] font-medium text-ink-secondary hover:text-ink disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-outline"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="min-h-[44px] px-4 bg-status-cancel hover:opacity-90 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-status-cancel dark:focus-visible:outline-[var(--neon-danger-dot)]"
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
