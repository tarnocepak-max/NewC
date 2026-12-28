import { useEffect, useId, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  LoaderCircle,
  PauseCircle,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  DISPATCH_OUTCOME_LABELS,
  DISPATCH_OUTCOME_VALUES,
  type DispatchOutcome,
} from '../../lib/woStatus';
import type { AppRole, VerificationDecision } from '../../types/app';

interface DispatchOutcomeOptionStyle {
  Icon: LucideIcon;
  badgeClass: string;
  triggerTintClass: string;
  optionActiveClass: string;
  dotColorClass: string;
}

/**
 * Palet status tanpa cyan/teal:
 * - Done: green
 * - Pending: amber
 * - Cancelled: red
 * - Reschedule: violet
 */
const OUTCOME_STYLES: Record<DispatchOutcome, DispatchOutcomeOptionStyle> = {
  done: {
    Icon: CheckCircle2,
    badgeClass:
      'border-emerald-600/35 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-200',
    triggerTintClass:
      'border-emerald-600/40 bg-emerald-50/75 text-emerald-950 shadow-[0_10px_26px_-14px_rgba(22,163,74,0.45),inset_0_1px_0_rgba(255,255,255,0.88)] dark:border-emerald-400/45 dark:bg-emerald-950/35 dark:text-emerald-100 dark:shadow-[0_12px_28px_-14px_rgba(16,185,129,0.42),inset_0_1px_0_rgba(255,255,255,0.14)]',
    optionActiveClass:
      'bg-emerald-500/14 text-emerald-900 border-emerald-500/35 dark:bg-emerald-500/22 dark:text-emerald-100 dark:border-emerald-400/40',
    dotColorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  pending: {
    Icon: PauseCircle,
    badgeClass:
      'border-amber-600/35 bg-amber-500/12 text-amber-900 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200',
    triggerTintClass:
      'border-amber-600/40 bg-amber-50/78 text-amber-950 shadow-[0_10px_26px_-14px_rgba(217,119,6,0.42),inset_0_1px_0_rgba(255,255,255,0.88)] dark:border-amber-400/45 dark:bg-amber-950/35 dark:text-amber-100 dark:shadow-[0_12px_28px_-14px_rgba(245,158,11,0.38),inset_0_1px_0_rgba(255,255,255,0.14)]',
    optionActiveClass:
      'bg-amber-500/16 text-amber-950 border-amber-500/38 dark:bg-amber-500/22 dark:text-amber-100 dark:border-amber-400/40',
    dotColorClass: 'text-amber-600 dark:text-amber-400',
  },
  cancelled: {
    Icon: XCircle,
    badgeClass:
      'border-red-600/35 bg-red-500/12 text-red-800 dark:border-red-400/45 dark:bg-red-500/20 dark:text-red-200',
    triggerTintClass:
      'border-red-600/40 bg-red-50/75 text-red-950 shadow-[0_10px_26px_-14px_rgba(220,38,38,0.42),inset_0_1px_0_rgba(255,255,255,0.88)] dark:border-red-400/45 dark:bg-red-950/35 dark:text-red-100 dark:shadow-[0_12px_28px_-14px_rgba(239,68,68,0.4),inset_0_1px_0_rgba(255,255,255,0.14)]',
    optionActiveClass:
      'bg-red-500/14 text-red-900 border-red-500/35 dark:bg-red-500/22 dark:text-red-100 dark:border-red-400/40',
    dotColorClass: 'text-red-600 dark:text-red-400',
  },
  reschedule: {
    Icon: CalendarClock,
    badgeClass:
      'border-violet-600/35 bg-violet-500/12 text-violet-900 dark:border-violet-400/45 dark:bg-violet-500/20 dark:text-violet-200',
    triggerTintClass:
      'border-violet-600/40 bg-violet-50/75 text-violet-950 shadow-[0_10px_26px_-14px_rgba(124,58,237,0.42),inset_0_1px_0_rgba(255,255,255,0.88)] dark:border-violet-400/45 dark:bg-violet-950/35 dark:text-violet-100 dark:shadow-[0_12px_28px_-14px_rgba(168,85,247,0.4),inset_0_1px_0_rgba(255,255,255,0.14)]',
    optionActiveClass:
      'bg-violet-500/14 text-violet-950 border-violet-500/38 dark:bg-violet-500/24 dark:text-violet-100 dark:border-violet-400/42',
    dotColorClass: 'text-violet-600 dark:text-violet-400',
  },
};

export function canInteractWithDispatchOutcome(role: AppRole | null | undefined): boolean {
  return role === 'dispatch' || role === 'superadmin';
}

export function isDispatchOutcomeDropdownEnabled(params: {
  role: AppRole | null | undefined;
  decision: VerificationDecision;
  qcChecklistComplete: boolean;
  loading?: boolean;
  saving?: boolean;
  unavailable?: boolean;
}): boolean {
  if (!canInteractWithDispatchOutcome(params.role)) return false;
  if (params.loading || params.saving || params.unavailable) return false;
  if (params.decision !== 'approve') return false;
  return params.qcChecklistComplete;
}

export interface DispatchOutcomeDropdownProps {
  role: AppRole | null | undefined;
  decision: VerificationDecision;
  qcChecklistComplete: boolean;
  value: DispatchOutcome | '';
  savedOutcome?: DispatchOutcome | null;
  loading?: boolean;
  saving?: boolean;
  unavailable?: boolean;
  error?: string | null;
  onChange: (next: DispatchOutcome) => void;
}

export function DispatchOutcomeDropdown(props: DispatchOutcomeDropdownProps) {
  // Role lain (Leader, Installer, dll.) tidak boleh melihat kontrol input ini sama sekali.
  if (!canInteractWithDispatchOutcome(props.role)) {
    return null;
  }
  return <DispatchOutcomeDropdownInner {...props} />;
}

function DispatchOutcomeDropdownInner({
  role,
  decision,
  qcChecklistComplete,
  value,
  savedOutcome = null,
  loading = false,
  saving = false,
  unavailable = false,
  error = null,
  onChange,
}: DispatchOutcomeDropdownProps) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const labelId = useId();
  const listboxId = useId();
  const helperId = useId();
  const errorId = useId();

  const enabled = isDispatchOutcomeDropdownEnabled({
    role,
    decision,
    qcChecklistComplete,
    loading,
    saving,
    unavailable,
  });

  useEffect(() => {
    if (!enabled && open) {
      setOpen(false);
      setFocusedIndex(-1);
    }
  }, [enabled, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setFocusedIndex(-1);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setFocusedIndex(-1);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedStyle = value ? OUTCOME_STYLES[value] : null;
  const SelectedIcon = selectedStyle?.Icon ?? null;

  let helperText = 'Pilih status akhir WO sebelum menyimpan keputusan Approve.';
  if (loading) {
    helperText = 'Memproses atau memuat data approval...';
  } else if (unavailable) {
    helperText = 'Data approval belum tersedia. Dropdown dinonaktifkan sementara.';
  } else if (decision === 'revision') {
    helperText = 'Mode Revisi aktif — status WO mengikuti alur revisi dan dropdown dinonaktifkan.';
  } else if (!qcChecklistComplete) {
    helperText = 'Lengkapi seluruh item checklist QC untuk mengaktifkan pilihan Status WO Baru.';
  } else if (savedOutcome) {
    helperText = `Keputusan tersimpan sebelumnya: ${DISPATCH_OUTCOME_LABELS[savedOutcome]}.`;
  }

  const handleToggle = () => {
    if (!enabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const currentIdx = value ? DISPATCH_OUTCOME_VALUES.indexOf(value) : 0;
        setFocusedIndex(currentIdx >= 0 ? currentIdx : 0);
      } else {
        setFocusedIndex(-1);
      }
      return next;
    });
  };

  const handleSelect = (outcome: DispatchOutcome) => {
    if (!enabled) return;
    onChange(outcome);
    setOpen(false);
    setFocusedIndex(-1);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!enabled) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        const idx = value ? DISPATCH_OUTCOME_VALUES.indexOf(value) : 0;
        setOpen(true);
        setFocusedIndex(idx >= 0 ? idx : 0);
      } else {
        setFocusedIndex((prev) => (prev + 1) % DISPATCH_OUTCOME_VALUES.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        const idx = value ? DISPATCH_OUTCOME_VALUES.indexOf(value) : DISPATCH_OUTCOME_VALUES.length - 1;
        setOpen(true);
        setFocusedIndex(idx >= 0 ? idx : DISPATCH_OUTCOME_VALUES.length - 1);
      } else {
        setFocusedIndex(
          (prev) => (prev - 1 + DISPATCH_OUTCOME_VALUES.length) % DISPATCH_OUTCOME_VALUES.length,
        );
      }
    } else if ((event.key === 'Enter' || event.key === ' ') && open && focusedIndex >= 0) {
      event.preventDefault();
      handleSelect(DISPATCH_OUTCOME_VALUES[focusedIndex]);
    }
  };

  const baseGlassClass =
    'border-white/75 bg-white/62 text-slate-800 shadow-[0_10px_28px_-16px_rgba(39,51,77,0.35),inset_0_1px_0_rgba(255,255,255,0.92)] dark:border-white/20 dark:bg-slate-900/58 dark:text-slate-100 dark:shadow-[0_14px_30px_-16px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.14)]';

  const errorRingClass = error
    ? 'ring-2 ring-red-500/45 border-red-500/60 dark:border-red-400/65'
    : '';

  return (
    <div ref={containerRef} className="relative space-y-1.5" data-dispatch-outcome-field="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          id={labelId}
          htmlFor="dispatch-outcome-trigger"
          className="text-[12.5px] font-semibold text-ink-secondary"
        >
          Status WO Baru
        </label>
        {value && selectedStyle && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold backdrop-blur-md ${selectedStyle.badgeClass}`}
          >
            {SelectedIcon && <SelectedIcon className="h-3 w-3 shrink-0" strokeWidth={2.2} />}
            <span>{DISPATCH_OUTCOME_LABELS[value]}</span>
          </span>
        )}
      </div>

      <button
        ref={triggerRef}
        id="dispatch-outcome-trigger"
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-labelledby={labelId}
        aria-describedby={error ? `${helperId} ${errorId}` : helperId}
        aria-invalid={Boolean(error)}
        disabled={!enabled}
        onClick={handleToggle}
        onKeyDown={handleTriggerKeyDown}
        className={`group flex w-full min-h-[46px] sm:min-h-[44px] items-center justify-between gap-3 rounded-full border px-4 py-2 text-left text-[13px] font-semibold backdrop-blur-md transition-[transform,background-color,border-color,box-shadow,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
          selectedStyle ? selectedStyle.triggerTintClass : baseGlassClass
        } ${errorRingClass} ${
          enabled
            ? 'cursor-pointer hover:brightness-[1.02] active:scale-[0.995]'
            : 'cursor-not-allowed opacity-60'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {loading ? (
            <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-ink-muted" strokeWidth={2} />
          ) : SelectedIcon ? (
            <SelectedIcon className={`h-4 w-4 shrink-0 ${selectedStyle?.dotColorClass ?? ''}`} strokeWidth={2.1} />
          ) : (
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400/70 bg-white/70 dark:border-slate-500 dark:bg-slate-700/60"
            />
          )}
          <span className={`truncate ${value ? '' : 'font-medium text-ink-muted'}`}>
            {loading
              ? 'Memuat...'
              : value
                ? DISPATCH_OUTCOME_LABELS[value]
                : 'Pilih Status WO Baru'}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {open && enabled && (
        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-[22px] border border-white/80 bg-white/84 p-1.5 backdrop-blur-xl shadow-[0_18px_42px_-16px_rgba(22,13,41,0.34),inset_0_1px_0_rgba(255,255,255,0.95)] dark:border-white/18 dark:bg-slate-900/86 dark:shadow-[0_22px_48px_-16px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)]"
        >
          {DISPATCH_OUTCOME_VALUES.map((opt, idx) => {
            const style = OUTCOME_STYLES[opt];
            const OptIcon = style.Icon;
            const isSelected = value === opt;
            const isFocused = focusedIndex === idx;
            return (
              <li
                key={opt}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setFocusedIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(opt);
                }}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors duration-150 ${
                  isSelected
                    ? style.optionActiveClass
                    : isFocused
                      ? 'border-black/6 bg-slate-900/5 text-slate-900 dark:border-white/10 dark:bg-white/8 dark:text-slate-100'
                      : 'border-transparent text-slate-700 hover:bg-slate-900/5 dark:text-slate-200 dark:hover:bg-white/8'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <OptIcon className={`h-4 w-4 shrink-0 ${style.dotColorClass}`} strokeWidth={2.1} />
                  <span className="truncate">{DISPATCH_OUTCOME_LABELS[opt]}</span>
                </span>
                {isSelected && (
                  <Check className={`h-4 w-4 shrink-0 ${style.dotColorClass}`} strokeWidth={2.4} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p id={helperId} className="text-[11.5px] leading-snug text-ink-muted">
        {helperText}
      </p>

      {error && (
        <p id={errorId} role="alert" className="text-[12px] font-medium text-status-cancel">
          {error}
        </p>
      )}
    </div>
  );
}
