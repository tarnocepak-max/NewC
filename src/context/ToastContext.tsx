import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastInput {
  type: ToastType;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  state: 'open' | 'exiting';
}

interface ToastContextValue {
  showToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
}

const DEFAULT_DURATION_MS: Record<ToastType, number> = {
  success: 3200,
  info: 3600,
  warning: 4400,
  error: 5200,
};

const TOAST_EXIT_MS = 220;
const MAX_TOASTS = 3;

const ToastContext = createContext<ToastContextValue | null>(null);

function prefersReducedMotionNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const TOAST_STYLE: Record<ToastType, { box: string; icon: string }> = {
  success: {
    box: 'bg-status-done-bg border-status-done-border text-ink',
    icon: 'text-status-done',
  },
  info: {
    box: 'bg-surface border-lilac-soft text-ink',
    icon: 'text-primary',
  },
  warning: {
    box: 'bg-status-pending-bg border-status-pending-border text-ink',
    icon: 'text-status-pending',
  },
  error: {
    box: 'bg-status-cancel-bg border-status-cancel-border text-ink',
    icon: 'text-status-cancel',
  },
};

function ToastIcon({ type }: { type: ToastType }) {
  const cls = `w-4.5 h-4.5 shrink-0 mt-0.5 ${TOAST_STYLE[type].icon}`;
  if (type === 'success') return <CheckCircle2 className={cls} strokeWidth={2} />;
  if (type === 'warning') return <TriangleAlert className={cls} strokeWidth={2} />;
  if (type === 'error') return <AlertCircle className={cls} strokeWidth={2} />;
  return <Info className={cls} strokeWidth={2} />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const seqRef = useRef(0);

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      if (prefersReducedMotionNow()) {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        return;
      }
      setToasts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, state: 'exiting' } : item)),
      );
      const exitTimer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, TOAST_EXIT_MS);
      timersRef.current.set(id, exitTimer);
    },
    [clearTimer],
  );

  const showToast = useCallback(
    (input: ToastInput) => {
      seqRef.current += 1;
      const id = `toast_${Date.now()}_${seqRef.current}`;
      const durationMs = input.durationMs ?? DEFAULT_DURATION_MS[input.type];

      setToasts((prev) => {
        const next: ToastItem[] = [...prev, { ...input, id, state: 'open' }];
        if (next.length > MAX_TOASTS) {
          const overflow = next.slice(0, next.length - MAX_TOASTS);
          for (const item of overflow) {
            clearTimer(item.id);
          }
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });

      if (durationMs > 0) {
        const autoTimer = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, autoTimer);
      }

      return id;
    },
    [clearTimer, dismissToast],
  );

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) {
        window.clearTimeout(timer);
      }
      timersRef.current.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast }),
    [dismissToast, showToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="toast-viewport"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            data-state={toast.state}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`toast-item rounded-[14px] border px-3.5 py-3 shadow-[var(--shadow-tactile-menu)] flex items-start gap-2.5 ${TOAST_STYLE[toast.type].box}`}
          >
            <ToastIcon type={toast.type} />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-[13px] font-semibold leading-snug text-ink break-words">
                {toast.title}
              </p>
              {toast.description && (
                <p className="text-[12px] leading-snug text-ink-secondary break-words">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="btn-press -mr-1 -mt-1 min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] rounded-[8px] flex items-center justify-center text-ink-muted hover:text-ink hover:bg-ink/5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => '',
      dismissToast: () => {},
    };
  }
  return ctx;
}
