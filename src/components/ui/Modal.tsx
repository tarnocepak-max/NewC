import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, X } from 'lucide-react';
import { Button } from './Button';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  titleId?: string;
  ariaLabel?: string;
  icon?: ReactNode;
  footer?: ReactNode;
  headerRight?: ReactNode;
  /** Ukuran lebar maksimal pada desktop */
  size?: ModalSize;
  /** Tinggi tetap pada dialog seperti LiveChat agar nyaman saat keyboard muncul */
  tall?: boolean;
  /** Hapus padding default pada area body */
  noBodyPadding?: boolean;
  /** Jika true, klik latar / tombol Kembali Android tidak menutup langsung dan meminta konfirmasi */
  isDirty?: boolean;
  /** Jika true, semua cara menutup modal diblokir sementara selama proses kirim */
  submitting?: boolean;
  /** Matikan penutupan (misal untuk modal wajib/gate atau saat modal anak sedang terbuka) */
  blockDismiss?: boolean;
  /** Matikan manajemen history tombol Kembali Android jika diperlukan */
  disableHistoryBack?: boolean;
  /** Kelas z-index kustom untuk modal bertumpuk */
  zIndexClass?: string;
  /** Sembunyikan header bawaan jika anak merender header sendiri */
  hideHeader?: boolean;
  /** Pesan konfirmasi saat pengguna mencoba menutup modal dengan isian belum disimpan */
  discardTitle?: string;
  discardDescription?: string;
  children: ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-xl',
  xl: 'sm:max-w-2xl',
};

let modalHistorySeq = 0;

function getCurrentModalMarker(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state;
  if (state && typeof state === 'object' && '__moraModalId' in state) {
    const val = (state as { __moraModalId?: unknown }).__moraModalId;
    return typeof val === 'number' ? val : null;
  }
  return null;
}

function pushModalMarker(markerId: number) {
  if (typeof window === 'undefined') return;
  const base =
    window.history.state && typeof window.history.state === 'object'
      ? { ...window.history.state }
      : {};
  window.history.pushState({ ...base, __moraModalId: markerId }, '', window.location.href);
}

/**
 * Komponen Modal adaptif:
 * - Di HP (<640px): Bottom sheet (max-h-[90dvh]), drag handle, header/footer tetap, isi dapat digulir,
 *   menghormati safe area dan keyboard virtual.
 * - Di desktop (>=640px): Dialog di tengah layar.
 * - Mendukung tombol X, klik latar, tombol Escape, dan tombol Kembali Android.
 * - Melindungi perubahan belum disimpan (`isDirty`) & status kirim (`submitting`) dengan konfirmasi di dalam modal.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  ariaLabel,
  icon,
  footer,
  headerRight,
  size = 'lg',
  tall = false,
  noBodyPadding = false,
  isDirty = false,
  submitting = false,
  blockDismiss = false,
  disableHistoryBack = false,
  zIndexClass = 'z-modal',
  hideHeader = false,
  discardTitle = 'Buang perubahan yang belum disimpan?',
  discardDescription = 'Isian yang belum dikirim pada formulir ini akan hilang jika Anda menutup sekarang.',
  children,
}: ModalProps) {
  const autoTitleId = useId();
  const resolvedTitleId = titleId || autoTitleId;

  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const { shouldRender, dataState, isExiting } = usePresenceTransition(open, 200);

  const onCloseRef = useRef(onClose);
  const isDirtyRef = useRef(isDirty);
  const submittingRef = useRef(submitting);
  const blockDismissRef = useRef(blockDismiss);
  const openRef = useRef(open);
  const markerIdRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closedViaPopRef = useRef(false);

  onCloseRef.current = onClose;
  isDirtyRef.current = isDirty;
  submittingRef.current = submitting;
  blockDismissRef.current = blockDismiss;
  openRef.current = open;

  // Reset konfirmasi saat modal dibuka/ditutup
  useEffect(() => {
    if (!open) {
      setShowDiscardConfirm(false);
    }
  }, [open]);

  // Kunci scroll halaman belakang selama modal terbuka
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const requestClose = useCallback((source: 'x' | 'backdrop' | 'escape') => {
    if (submittingRef.current) return;
    if (source !== 'x' && blockDismissRef.current) return;

    if (isDirtyRef.current && source !== 'x') {
      setShowDiscardConfirm(true);
      return;
    }

    if (isDirtyRef.current && source === 'x') {
      setShowDiscardConfirm(true);
      return;
    }

    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);

  const confirmDiscardClose = useCallback(() => {
    if (submittingRef.current) return;
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);

  // Manajemen tombol Escape
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (blockDismissRef.current) return;
      if (showDiscardConfirm) {
        setShowDiscardConfirm(false);
        return;
      }
      requestClose('escape');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, requestClose, showDiscardConfirm]);

  // Manajemen tombol Kembali Android melalui History API
  useEffect(() => {
    if (!open || disableHistoryBack || typeof window === 'undefined') return;

    const markerId = ++modalHistorySeq;
    markerIdRef.current = markerId;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushModalMarker(markerId);

    const handlePopState = () => {
      if (!openRef.current || !pushedHistoryRef.current) return;

      // Jika modal sedang terkunci (mis. modal anak/kamera aktif), sedang mengirim, atau ada isian belum disimpan:
      // tahan posisi history agar halaman di belakang tidak ikut mundur.
      if (blockDismissRef.current || submittingRef.current) {
        pushModalMarker(markerId);
        return;
      }

      if (isDirtyRef.current) {
        pushModalMarker(markerId);
        setShowDiscardConfirm(true);
        return;
      }

      closedViaPopRef.current = true;
      pushedHistoryRef.current = false;
      setShowDiscardConfirm(false);
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      const needsBack =
        pushedHistoryRef.current &&
        !closedViaPopRef.current &&
        getCurrentModalMarker() === markerId;
      pushedHistoryRef.current = false;
      markerIdRef.current = null;
      if (needsBack) {
        window.history.back();
      }
    };
  }, [disableHistoryBack, open]);

  if (!shouldRender) return null;

  const modalContent = (
    <div
      data-state={dataState}
      className={`overlay-backdrop fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-5 bg-deep/50`}
      onClick={(e) => {
        if (isExiting) return;
        if (e.target === e.currentTarget) {
          requestClose('backdrop');
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title && !hideHeader ? resolvedTitleId : undefined}
        aria-label={ariaLabel || (hideHeader ? title : undefined)}
        data-state={dataState}
        onClick={(e) => e.stopPropagation()}
        className={`modal-panel relative w-full ${SIZE_CLASSES[size]} ${
          tall ? 'h-[88dvh] sm:h-[640px]' : ''
        } max-h-[90dvh] rounded-t-[20px] sm:rounded-[18px] bg-surface border border-border text-ink shadow-[0_24px_56px_-12px_rgba(11,20,70,0.28)] flex flex-col overflow-hidden`}
      >
        {/* Mobile bottom-sheet handle */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0 sm:hidden bg-surface">
          <div className="w-10 h-1 rounded-full bg-lilac-soft" aria-hidden="true" />
        </div>

        {/* Sticky header */}
        {!hideHeader && (
          <header className="px-4 sm:px-5 py-3 border-b border-border bg-surface flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              {icon && (
                <div className="w-9 h-9 rounded-[10px] bg-secondary border border-border flex items-center justify-center shrink-0">
                  {icon}
                </div>
              )}
              <div className="min-w-0 flex-1">
                {title && (
                  <h2
                    id={resolvedTitleId}
                    className="font-display text-[15px] font-semibold leading-snug text-ink break-words"
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-[12px] text-ink-secondary leading-snug mt-0.5 break-words tabular-nums">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {headerRight}
              <Button
                variant="secondary"
                size="icon"
                disabled={submitting}
                onClick={() => requestClose('x')}
                aria-label="Tutup dialog"
                className="sm:min-w-[38px] sm:min-h-[38px]"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </Button>
            </div>
          </header>
        )}

        {/* Konfirmasi internal saat ada perubahan belum disimpan */}
        {showDiscardConfirm && (
          <div
            role="alertdialog"
            aria-label={discardTitle}
            className="mx-4 sm:mx-5 mt-3 p-3.5 rounded-[14px] bg-status-pending-bg border border-status-pending-border space-y-3 shrink-0"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="w-4 h-4 text-status-pending shrink-0 mt-0.5"
                strokeWidth={2}
              />
              <div className="min-w-0 space-y-0.5">
                <p className="text-[13px] font-semibold text-status-pending">{discardTitle}</p>
                <p className="text-[12px] text-ink-secondary leading-snug">{discardDescription}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                fullWidth
                className="flex-1"
                onClick={() => setShowDiscardConfirm(false)}
              >
                Lanjut Mengisi
              </Button>
              <Button
                variant="danger"
                size="sm"
                fullWidth
                className="flex-1"
                onClick={confirmDiscardClose}
              >
                Tutup Tanpa Simpan
              </Button>
            </div>
          </div>
        )}

        {/* Scrollable body */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${
            noBodyPadding ? 'flex flex-col' : 'px-4 sm:px-5 py-4 bg-background'
          }`}
        >
          {children}
        </div>

        {/* Sticky footer */}
        {footer && (
          <footer className="px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-border bg-surface flex items-center justify-end gap-2 shrink-0">
            {footer}
          </footer>
        )}

        {!footer && (
          <div className="h-[env(safe-area-inset-bottom)] shrink-0 sm:hidden bg-surface" />
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
