import { useEffect, useId, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  LoaderCircle,
  Lock,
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
  triggerDisabledTintClass: string;
  optionActiveClass: string;
  optionHoverClass: string;
  iconPillClass: string;
  iconColorClass: string;
  chevronPillClass: string;
}

/**
 * Palet status tanpa cyan/teal:
 * - Done: green (emerald)
 * - Pending: amber
 * - Cancelled: red
 * - Reschedule: violet
 */
const OUTCOME_STYLES: Record<DispatchOutcome, DispatchOutcomeOptionStyle> = {
  done: {
    Icon: CheckCircle2,
    badgeClass:
      'border-emerald-600/35 bg-emerald-500/12 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-100',
    triggerTintClass:
      'border-emerald-600/45 bg-emerald-50/90 text-emerald-950 shadow-[0_2px_8px_-2px_rgba(22,163,74,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] hover:border-emerald-600/70 hover:bg-emerald-50 dark:border-emerald-400/45 dark:bg-emerald-950/75 dark:text-emerald-50 dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]',
    triggerDisabledTintClass:
      'border-emerald-700/30 bg-[#F1F6F3]/95 text-emerald-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-emerald-400/25 dark:bg-[#162620]/92 dark:text-emerald-100',
    optionActiveClass:
      'border-emerald-600/40 bg-emerald-500/14 text-emerald-950 dark:border-emerald-400/40 dark:bg-emerald-500/22 dark:text-emerald-50',
    optionHoverClass:
      'hover:bg-emerald-500/10 hover:text-emerald-950 dark:hover:bg-emerald-500/14 dark:hover:text-emerald-50',
    iconPillClass:
      'border-emerald-600/28 bg-emerald-500/12 dark:border-emerald-400/32 dark:bg-emerald-500/20',
    iconColorClass: 'text-emerald-700 dark:text-emerald-300',
    chevronPillClass:
      'border-emerald-600/28 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/32 dark:bg-emerald-500/20 dark:text-emerald-200',
  },
  pending: {
    Icon: PauseCircle,
    badgeClass:
      'border-amber-600/35 bg-amber-500/12 text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-100',
    triggerTintClass:
      'border-amber-600/45 bg-amber-50/90 text-amber-950 shadow-[0_2px_8px_-2px_rgba(217,119,6,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] hover:border-amber-600/70 hover:bg-amber-50 dark:border-amber-400/45 dark:bg-amber-950/75 dark:text-amber-50 dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]',
    triggerDisabledTintClass:
      'border-amber-700/30 bg-[#F7F3EC]/95 text-amber-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-amber-400/25 dark:bg-[#292014]/92 dark:text-amber-100',
    optionActiveClass:
      'border-amber-600/40 bg-amber-500/14 text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/22 dark:text-amber-50',
    optionHoverClass:
      'hover:bg-amber-500/10 hover:text-amber-950 dark:hover:bg-amber-500/14 dark:hover:text-amber-50',
    iconPillClass:
      'border-amber-600/28 bg-amber-500/12 dark:border-amber-400/32 dark:bg-amber-500/20',
    iconColorClass: 'text-amber-700 dark:text-amber-300',
    chevronPillClass:
      'border-amber-600/28 bg-amber-500/12 text-amber-900 dark:border-amber-400/32 dark:bg-amber-500/20 dark:text-amber-200',
  },
  cancelled: {
    Icon: XCircle,
    badgeClass:
      'border-red-600/35 bg-red-500/12 text-red-900 dark:border-red-400/40 dark:bg-red-500/20 dark:text-red-100',
    triggerTintClass:
      'border-red-600/45 bg-red-50/90 text-red-950 shadow-[0_2px_8px_-2px_rgba(220,38,38,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] hover:border-red-600/70 hover:bg-red-50 dark:border-red-400/45 dark:bg-red-950/75 dark:text-red-50 dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]',
    triggerDisabledTintClass:
      'border-red-700/30 bg-[#F7F1F2]/95 text-red-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-red-400/25 dark:bg-[#29171A]/92 dark:text-red-100',
    optionActiveClass:
      'border-red-600/40 bg-red-500/14 text-red-950 dark:border-red-400/40 dark:bg-red-500/22 dark:text-red-50',
    optionHoverClass:
      'hover:bg-red-500/10 hover:text-red-950 dark:hover:bg-red-500/14 dark:hover:text-red-50',
    iconPillClass:
      'border-red-600/28 bg-red-500/12 dark:border-red-400/32 dark:bg-red-500/20',
    iconColorClass: 'text-red-700 dark:text-red-300',
    chevronPillClass:
      'border-red-600/28 bg-red-500/12 text-red-800 dark:border-red-400/32 dark:bg-red-500/20 dark:text-red-200',
  },
  reschedule: {
    Icon: CalendarClock,
    badgeClass:
      'border-violet-600/35 bg-violet-500/12 text-violet-950 dark:border-violet-400/40 dark:bg-violet-500/20 dark:text-violet-100',
    triggerTintClass:
      'border-violet-600/45 bg-violet-50/90 text-violet-950 shadow-[0_2px_8px_-2px_rgba(113,53,181,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] hover:border-[#7135B5] hover:bg-violet-50 dark:border-violet-400/45 dark:bg-[#24153A]/85 dark:text-violet-50 dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]',
    triggerDisabledTintClass:
      'border-violet-700/30 bg-[#F4F0FA]/95 text-violet-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-violet-400/25 dark:bg-[#241B35]/92 dark:text-violet-100',
    optionActiveClass:
      'border-violet-600/40 bg-violet-500/14 text-violet-950 dark:border-violet-400/40 dark:bg-violet-500/22 dark:text-violet-50',
    optionHoverClass:
      'hover:bg-violet-500/10 hover:text-violet-950 dark:hover:bg-violet-500/14 dark:hover:text-violet-50',
    iconPillClass:
      'border-violet-600/28 bg-violet-500/12 dark:border-violet-400/32 dark:bg-violet-500/20',
    iconColorClass: 'text-violet-700 dark:text-violet-300',
    chevronPillClass:
      'border-violet-600/28 bg-violet-500/12 text-violet-900 dark:border-violet-400/32 dark:bg-violet-500/20 dark:text-violet-200',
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

export function getDispatchOutcomeOptionId(
  listboxId: string,
  outcome: DispatchOutcome,
): string {
  return `${listboxId}-option-${outcome}`;
}

export function resolveDispatchOutcomeKeyAction(params: {
  key: string;
  open: boolean;
  enabled: boolean;
  focusedIndex: number;
  selectedValue: DispatchOutcome | '';
  optionCount?: number;
}): {
  handled: boolean;
  nextOpen: boolean;
  nextFocusedIndex: number;
  selectIndex: number | null;
  restoreFocus: boolean;
} {
  const count = params.optionCount ?? DISPATCH_OUTCOME_VALUES.length;
  const noop = {
    handled: false,
    nextOpen: params.open,
    nextFocusedIndex: params.focusedIndex,
    selectIndex: null,
    restoreFocus: false,
  };
  if (!params.enabled || count <= 0) return noop;

  const selectedIdx = params.selectedValue
    ? DISPATCH_OUTCOME_VALUES.indexOf(params.selectedValue)
    : -1;
  const validFocused = params.focusedIndex >= 0 && params.focusedIndex < count;

  if (params.key === 'ArrowDown') {
    if (!params.open) {
      return {
        handled: true,
        nextOpen: true,
        nextFocusedIndex: selectedIdx >= 0 && selectedIdx < count ? selectedIdx : 0,
        selectIndex: null,
        restoreFocus: false,
      };
    }
    return {
      handled: true,
      nextOpen: true,
      nextFocusedIndex: validFocused ? (params.focusedIndex + 1) % count : 0,
      selectIndex: null,
      restoreFocus: false,
    };
  }

  if (params.key === 'ArrowUp') {
    if (!params.open) {
      return {
        handled: true,
        nextOpen: true,
        nextFocusedIndex: selectedIdx >= 0 && selectedIdx < count ? selectedIdx : count - 1,
        selectIndex: null,
        restoreFocus: false,
      };
    }
    return {
      handled: true,
      nextOpen: true,
      nextFocusedIndex: validFocused ? (params.focusedIndex - 1 + count) % count : count - 1,
      selectIndex: null,
      restoreFocus: false,
    };
  }

  if (params.key === 'Home') {
    return {
      handled: true,
      nextOpen: true,
      nextFocusedIndex: 0,
      selectIndex: null,
      restoreFocus: false,
    };
  }

  if (params.key === 'End') {
    return {
      handled: true,
      nextOpen: true,
      nextFocusedIndex: count - 1,
      selectIndex: null,
      restoreFocus: false,
    };
  }

  if ((params.key === 'Enter' || params.key === ' ') && params.open && validFocused) {
    return {
      handled: true,
      nextOpen: false,
      nextFocusedIndex: -1,
      selectIndex: params.focusedIndex,
      restoreFocus: true,
    };
  }

  if (params.key === 'Escape' && params.open) {
    return {
      handled: true,
      nextOpen: false,
      nextFocusedIndex: -1,
      selectIndex: null,
      restoreFocus: true,
    };
  }

  return noop;
}

export function getDispatchOutcomeActiveDescendantId(params: {
  listboxId: string;
  open: boolean;
  enabled: boolean;
  focusedIndex: number;
}): string | undefined {
  if (!params.open || !params.enabled) return undefined;
  const option = DISPATCH_OUTCOME_VALUES[params.focusedIndex];
  return option ? getDispatchOutcomeOptionId(params.listboxId, option) : undefined;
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

  const activeDescendantId = getDispatchOutcomeActiveDescendantId({
    listboxId,
    open,
    enabled,
    focusedIndex,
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
        event.preventDefault();
        event.stopPropagation();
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

  let helperText = 'Pilih hasil akhir sebelum menyimpan keputusan Approve.';
  if (loading || saving) {
    helperText = 'Memproses atau memuat data approval...';
  } else if (unavailable) {
    helperText = 'Data approval belum tersedia. Select Approval dinonaktifkan sementara.';
  } else if (decision === 'revision') {
    helperText = 'Mode Revisi aktif — status WO mengikuti alur revisi dan Select Approval dinonaktifkan.';
  } else if (!qcChecklistComplete) {
    helperText = 'Lengkapi seluruh item checklist QC untuk mengaktifkan Select Approval.';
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
    const action = resolveDispatchOutcomeKeyAction({
      key: event.key,
      open,
      enabled,
      focusedIndex,
      selectedValue: value,
    });
    if (!action.handled) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      event.stopPropagation();
    }
    if (action.selectIndex !== null) {
      const selectedOutcome = DISPATCH_OUTCOME_VALUES[action.selectIndex];
      if (selectedOutcome) {
        handleSelect(selectedOutcome);
      }
      return;
    }
    setOpen(action.nextOpen);
    setFocusedIndex(action.nextFocusedIndex);
    if (action.restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  // Lavender-white frosted glass surfaces (zero low-opacity disappearance)
  const activeLavenderGlassClass =
    'border-[#7135B5]/55 bg-gradient-to-b from-white/95 via-[#F6F0FF]/90 to-[#ECE0FF]/86 text-[#22123B] shadow-[0_10px_28px_-12px_rgba(113,53,181,0.34),0_2px_6px_-2px_rgba(113,53,181,0.14),inset_0_1.5px_0_rgba(255,255,255,0.98),inset_0_-2px_6px_rgba(113,53,181,0.12)] hover:border-[#7135B5]/85 hover:from-white hover:via-[#F3EBFF]/94 hover:to-[#E5D5FF]/90 hover:shadow-[0_14px_34px_-12px_rgba(113,53,181,0.44),0_3px_10px_-2px_rgba(113,53,181,0.2),inset_0_1.5px_0_rgba(255,255,255,1),inset_0_-2px_6px_rgba(113,53,181,0.14)] dark:border-[#9E6EE0]/65 dark:from-[#2F2149]/94 dark:via-[#251A3B]/90 dark:to-[#1E1432]/90 dark:text-[#F5F0FF] dark:shadow-[0_12px_30px_-12px_rgba(113,53,181,0.58),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-2px_8px_rgba(113,53,181,0.26)] dark:hover:border-[#B88CF0]/85';

  const disabledLavenderGlassClass =
    'border-[#8E7EA8]/55 bg-gradient-to-b from-[#F5F1FA]/96 via-[#EDE7F5]/94 to-[#E4DDEE]/92 text-[#3F3154] shadow-[0_6px_18px_-12px_rgba(49,33,76,0.3),inset_0_1.5px_0_rgba(255,255,255,0.9),inset_0_-2px_6px_rgba(63,49,84,0.09)] dark:border-[#756590]/60 dark:from-[#261F33]/94 dark:via-[#201A2B]/94 dark:to-[#1B1625]/94 dark:text-[#D0C5E2] dark:shadow-[0_8px_20px_-12px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-2px_6px_rgba(0,0,0,0.3)]';

  const triggerSurfaceClass = enabled
    ? selectedStyle
      ? selectedStyle.triggerTintClass
      : activeLavenderGlassClass
    : selectedStyle
      ? selectedStyle.triggerDisabledTintClass
      : disabledLavenderGlassClass;

  const openAccentClass =
    open && enabled
      ? 'border-[#7135B5] ring-2 ring-[#7135B5]/28 dark:border-[#B588F0] dark:ring-[#9E6EE0]/38'
      : '';

  const errorRingClass = error
    ? 'ring-2 ring-red-500/45 border-red-600/75 dark:border-red-400/75'
    : '';

  const chevronPillClass = !enabled
    ? 'border-[#8E7EA8]/40 bg-[#7A6896]/14 text-[#4B3A63] dark:border-[#7B6B96]/45 dark:bg-white/8 dark:text-[#D4C8E6]'
    : selectedStyle
      ? selectedStyle.chevronPillClass
      : 'border-[#7135B5]/35 bg-[#7135B5]/12 text-[#7135B5] group-hover:bg-[#7135B5]/18 dark:border-[#A77BE5]/40 dark:bg-[#7135B5]/35 dark:text-[#E7D8FF]';

  return (
    <div ref={containerRef} className="relative space-y-2" data-dispatch-outcome-field="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          id={labelId}
          htmlFor="dispatch-outcome-trigger"
          className="text-[13px] font-bold tracking-[0.01em] text-[#2B1B44] dark:text-[#EDE4FA]"
        >
          Select Approval
        </label>
        {value && selectedStyle ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${selectedStyle.badgeClass}`}
          >
            {SelectedIcon && <SelectedIcon className="h-3 w-3 shrink-0" strokeWidth={2.3} />}
            <span>{DISPATCH_OUTCOME_LABELS[value]}</span>
          </span>
        ) : !enabled && !loading && !saving ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#8E7EA8]/45 bg-[#EFEAF6]/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4B3A63] dark:border-[#756590]/50 dark:bg-[#2A2238]/90 dark:text-[#CEC3DF]">
            <Lock className="h-2.5 w-2.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>Terkunci</span>
          </span>
        ) : enabled ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7135B5]/35 bg-[#F3ECFF]/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#5E289B] dark:border-[#A77BE5]/40 dark:bg-[#7135B5]/28 dark:text-[#E5D4FF]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7135B5] dark:bg-[#C69CFF]" aria-hidden="true" />
            <span>Siap Dipilih</span>
          </span>
        ) : null}
      </div>

      <button
        ref={triggerRef}
        id="dispatch-outcome-trigger"
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendantId}
        aria-labelledby={labelId}
        aria-describedby={error ? `${helperId} ${errorId}` : helperId}
        aria-invalid={Boolean(error)}
        disabled={!enabled}
        onClick={handleToggle}
        onKeyDown={handleTriggerKeyDown}
        className={`group relative flex w-full min-h-[50px] sm:min-h-[46px] items-center justify-between gap-3 overflow-hidden rounded-full border-[1.5px] pl-3.5 pr-2.5 py-2 text-left text-[13.5px] font-semibold backdrop-blur-md transition-[transform,background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7135B5]/65 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${triggerSurfaceClass} ${openAccentClass} ${errorRingClass} ${
          enabled
            ? 'cursor-pointer active:scale-[0.992]'
            : 'cursor-not-allowed'
        }`}
      >
        {/* Top specular glass highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 top-[1px] h-[1px] rounded-full bg-gradient-to-r from-transparent via-white/95 to-transparent dark:via-white/35"
        />

        <span className="relative z-10 flex min-w-0 items-center gap-2.5">
          {loading || saving ? (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#7135B5]/30 bg-white/80 dark:border-white/20 dark:bg-white/10">
              <LoaderCircle
                className="h-4 w-4 animate-spin text-[#7135B5] dark:text-[#CFA8FF]"
                strokeWidth={2.2}
              />
            </span>
          ) : SelectedIcon && selectedStyle ? (
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${selectedStyle.iconPillClass}`}
            >
              <SelectedIcon
                className={`h-4 w-4 shrink-0 ${selectedStyle.iconColorClass}`}
                strokeWidth={2.2}
              />
            </span>
          ) : !enabled ? (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#8E7EA8]/45 bg-white/75 text-[#4B3A63] dark:border-[#756590]/55 dark:bg-white/8 dark:text-[#CFC3E0]">
              <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#7135B5]/35 bg-white/85 dark:border-[#A77BE5]/45 dark:bg-[#7135B5]/25"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[#7135B5] dark:bg-[#CFA8FF]" />
            </span>
          )}

          <span
            className={`truncate ${
              value
                ? 'font-bold'
                : enabled
                  ? 'font-semibold text-[#3C285C] dark:text-[#E8DDF8]'
                  : 'font-semibold text-[#4B3A63] dark:text-[#D0C5E2]'
            }`}
          >
            {loading || saving
              ? 'Memuat...'
              : value
                ? DISPATCH_OUTCOME_LABELS[value]
                : 'Select Approval'}
          </span>
        </span>

        <span
          aria-hidden="true"
          className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${chevronPillClass}`}
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            strokeWidth={2.4}
          />
        </span>
      </button>

      {open && enabled && (
        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-[22px] border border-[#7135B5]/28 bg-white/95 p-1.5 backdrop-blur-md shadow-[0_14px_30px_-12px_rgba(38,17,74,0.24),inset_0_1px_0_rgba(255,255,255,0.92)] dark:border-[#9E6EE0]/35 dark:bg-[#221833]/95 dark:shadow-[0_16px_36px_-14px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] space-y-1"
        >
          {DISPATCH_OUTCOME_VALUES.map((opt, idx) => {
            const style = OUTCOME_STYLES[opt];
            const OptIcon = style.Icon;
            const isSelected = value === opt;
            const isFocused = focusedIndex === idx;
            return (
              <li
                key={opt}
                id={getDispatchOutcomeOptionId(listboxId, opt)}
                role="option"
                aria-selected={isSelected}
                aria-disabled={!enabled || undefined}
                onMouseEnter={() => setFocusedIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(opt);
                }}
                className={`flex min-h-[46px] sm:min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-3 py-2 text-[13.5px] font-semibold transition-[background-color,border-color,color] duration-150 ${
                  isSelected
                    ? style.optionActiveClass
                    : isFocused
                      ? `border-[#7135B5]/25 bg-[#7135B5]/8 text-[#22123B] dark:border-white/15 dark:bg-white/10 dark:text-white ${style.optionHoverClass}`
                      : `border-transparent text-[#2E1F47] dark:text-[#E5DCF2] ${style.optionHoverClass}`
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${style.iconPillClass}`}
                  >
                    <OptIcon className={`h-4 w-4 shrink-0 ${style.iconColorClass}`} strokeWidth={2.2} />
                  </span>
                  <span className="truncate font-bold">{DISPATCH_OUTCOME_LABELS[opt]}</span>
                </span>
                {isSelected && (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${style.iconPillClass}`}
                  >
                    <Check className={`h-3.5 w-3.5 ${style.iconColorClass}`} strokeWidth={2.6} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p
        id={helperId}
        className={`text-[11.5px] leading-snug ${
          !enabled && !loading && !saving
            ? 'font-medium text-[#54446B] dark:text-[#C5BAD6]'
            : 'text-ink-muted'
        }`}
      >
        {helperText}
      </p>

      {error && (
        <p id={errorId} role="alert" className="text-[12px] font-semibold text-status-cancel">
          {error}
        </p>
      )}
    </div>
  );
}
