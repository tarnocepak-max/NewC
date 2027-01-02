import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TABLE_DESKTOP_FLEX, TABLE_MOBILE_FLEX } from '../../lib/tableBreakpoint';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  Filter,
  Search,
  X,
} from 'lucide-react';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';
import { GlowButton } from '../ui/GlowButton';

export interface ActiveFilterChip {
  id: string;
  label: string;
  value: string;
  onRemove: () => void;
}

export interface SelectFilterOption {
  value: string;
  label: string;
}

interface PopoverShellProps {
  open: boolean;
  onClose: () => void;
  align?: 'left' | 'right';
  children: ReactNode;
  containerRef: React.RefObject<HTMLDivElement | null>;
  widthClass?: string;
}

function PopoverShell({
  open,
  onClose,
  align = 'left',
  children,
  containerRef,
  widthClass = 'w-64',
}: PopoverShellProps) {
  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose, containerRef]);

  if (!open) return null;

  return (
    <div
      className={`tactile-menu absolute top-full mt-1.5 z-table-popover rounded-[12px] p-2.5 text-left font-normal normal-case tracking-normal animate-panel-in ${
        align === 'right' ? 'right-0' : 'left-0'
      } ${widthClass}`}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

interface ColumnSearchPopoverProps {
  label: string;
  value: string;
  placeholder?: string;
  helperText?: string;
  onApply: (nextValue: string) => void;
  sortActive?: boolean;
  sortDir?: 'asc' | 'desc';
  onToggleSort?: () => void;
  align?: 'left' | 'right';
  submitOnType?: boolean;
}

export function ColumnSearchPopover({
  label,
  value,
  placeholder = 'Cari...',
  helperText,
  onApply,
  sortActive = false,
  sortDir = 'desc',
  onToggleSort,
  align = 'left',
  submitOnType = false,
}: ColumnSearchPopoverProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(value);
  }, [value, open]);

  const isActive = Boolean(value.trim());

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    onApply(draft);
    setOpen(false);
  };

  return (
    <div className="relative inline-flex items-center gap-1" ref={ref}>
      {onToggleSort ? (
        <button
          type="button"
          onClick={onToggleSort}
          className={`inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
            sortActive ? 'text-primary font-semibold' : 'text-ink-secondary hover:text-ink font-semibold'
          }`}
          title={`Urutkan ${label}`}
        >
          <span>{label}</span>
          {sortActive &&
            (sortDir === 'asc' ? (
              <ArrowUp className="w-3 h-3 shrink-0" strokeWidth={2} />
            ) : (
              <ArrowDown className="w-3 h-3 shrink-0" strokeWidth={2} />
            ))}
        </button>
      ) : (
        <span className="text-ink-secondary font-semibold whitespace-nowrap">{label}</span>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Cari di kolom ${label}`}
        aria-expanded={open}
        className={`inline-flex items-center justify-center w-6 h-6 rounded-[6px] cursor-pointer transition-colors shrink-0 ${
          isActive || open
            ? 'bg-selected text-primary'
            : 'text-ink-muted hover:text-ink hover:bg-hover'
        }`}
      >
        <Search className="w-3.5 h-3.5" strokeWidth={1.9} />
      </button>

      <PopoverShell open={open} onClose={() => setOpen(false)} align={align} containerRef={ref}>
        <form onSubmit={handleSubmit} className="space-y-2">
          <p className="text-[11px] font-semibold text-ink-secondary">
            Cari {label}
          </p>
          <div className="mj-search-morph mj-search-morph-wrap relative">
            <Search
              className="mj-search-morph-icon w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              autoFocus
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (submitOnType) onApply(e.target.value);
              }}
              placeholder={placeholder}
              className="w-full h-8 pl-8 pr-2.5 rounded-[8px] border border-border bg-surface text-[12px] text-ink placeholder:text-ink-muted"
            />
          </div>
          {helperText && (
            <p className="text-[11px] text-ink-muted leading-snug">{helperText}</p>
          )}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setDraft('');
                onApply('');
                setOpen(false);
              }}
              className="h-7 px-2.5 rounded-[8px] border border-border bg-surface hover:bg-hover text-[11px] font-medium text-ink-secondary cursor-pointer"
            >
              Bersihkan
            </button>
            <button
              type="submit"
              className="h-7 px-3 rounded-[8px] bg-[linear-gradient(135deg,var(--color-brand-grad-start),var(--color-brand-grad-end))] hover:bg-none hover:bg-primary-hover dark:bg-none dark:bg-primary dark:hover:bg-primary-hover text-[11px] font-semibold text-surface cursor-pointer"
            >
              Cari
            </button>
          </div>
        </form>
      </PopoverShell>
    </div>
  );
}

interface ColumnSelectDropdownProps {
  label: string;
  value: string;
  allLabel?: string;
  allValue?: string;
  options: SelectFilterOption[];
  onChange: (nextValue: string) => void;
  sortActive?: boolean;
  sortDir?: 'asc' | 'desc';
  onToggleSort?: () => void;
  align?: 'left' | 'right';
}

export function ColumnSelectDropdown({
  label,
  value,
  allLabel = 'Semua',
  allValue = '',
  options,
  onChange,
  sortActive = false,
  sortDir = 'desc',
  onToggleSort,
  align = 'left',
}: ColumnSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const isActive = value !== allValue && value !== '';

  return (
    <div className="relative inline-flex items-center gap-1" ref={ref}>
      {onToggleSort ? (
        <button
          type="button"
          onClick={onToggleSort}
          className={`inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
            sortActive ? 'text-primary font-semibold' : 'text-ink-secondary hover:text-ink font-semibold'
          }`}
          title={`Urutkan ${label}`}
        >
          <span>{label}</span>
          {sortActive &&
            (sortDir === 'asc' ? (
              <ArrowUp className="w-3 h-3 shrink-0" strokeWidth={2} />
            ) : (
              <ArrowDown className="w-3 h-3 shrink-0" strokeWidth={2} />
            ))}
        </button>
      ) : (
        <span className="text-ink-secondary font-semibold whitespace-nowrap">{label}</span>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Filter kolom ${label}`}
        aria-expanded={open}
        className={`inline-flex items-center justify-center w-6 h-6 rounded-[6px] cursor-pointer transition-colors shrink-0 ${
          isActive || open
            ? 'bg-selected text-primary'
            : 'text-ink-muted hover:text-ink hover:bg-hover'
        }`}
      >
        <ChevronDown className="w-3.5 h-3.5" strokeWidth={2} />
      </button>

      <PopoverShell
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        containerRef={ref}
        widthClass="w-56"
      >
        <p className="text-[11px] font-semibold text-ink-secondary px-1.5 pb-1.5">
          Filter {label}
        </p>
        <div className="max-h-60 overflow-y-auto space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onChange(allValue);
              setOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] text-[12px] text-left cursor-pointer ${
              value === allValue
                ? 'bg-selected text-primary font-semibold'
                : 'text-ink hover:bg-hover'
            }`}
          >
            <span className="truncate">{allLabel}</span>
            {value === allValue && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
          </button>

          {options.map((opt) => {
            const selected = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] text-[12px] text-left cursor-pointer ${
                  selected
                    ? 'bg-selected text-primary font-semibold'
                    : 'text-ink hover:bg-hover'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
              </button>
            );
          })}
        </div>
      </PopoverShell>
    </div>
  );
}

interface ColumnDateSortPopoverProps {
  label: string;
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
  singleDate?: string;
  onSingleDateChange?: (value: string) => void;
  slotValue?: string;
  slotOptions?: string[];
  onSlotChange?: (value: string) => void;
  sortActive?: boolean;
  sortDir?: 'asc' | 'desc';
  onSetSort?: (dir: 'asc' | 'desc') => void;
  onToggleSort?: () => void;
  align?: 'left' | 'right';
}

export function ColumnDateSortPopover({
  label,
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
  singleDate = '',
  onSingleDateChange,
  slotValue = '',
  slotOptions = [],
  onSlotChange,
  sortActive = false,
  sortDir = 'desc',
  onSetSort,
  onToggleSort,
  align = 'right',
}: ColumnDateSortPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const hasDateFilter = Boolean(dateFrom || dateTo || singleDate || slotValue);

  return (
    <div className="relative inline-flex items-center gap-1" ref={ref}>
      {onToggleSort ? (
        <button
          type="button"
          onClick={onToggleSort}
          className={`inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
            sortActive ? 'text-primary font-semibold' : 'text-ink-secondary hover:text-ink font-semibold'
          }`}
          title={`Urutkan ${label}`}
        >
          <span>{label}</span>
          {sortActive &&
            (sortDir === 'asc' ? (
              <ArrowUp className="w-3 h-3 shrink-0" strokeWidth={2} />
            ) : (
              <ArrowDown className="w-3 h-3 shrink-0" strokeWidth={2} />
            ))}
        </button>
      ) : (
        <span className="text-ink-secondary font-semibold whitespace-nowrap">{label}</span>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Filter tanggal kolom ${label}`}
        aria-expanded={open}
        className={`inline-flex items-center justify-center w-6 h-6 rounded-[6px] cursor-pointer transition-colors shrink-0 ${
          hasDateFilter || open
            ? 'bg-selected text-primary'
            : 'text-ink-muted hover:text-ink hover:bg-hover'
        }`}
      >
        <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.85} />
      </button>

      <PopoverShell
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        containerRef={ref}
        widthClass="w-64"
      >
        <div className="space-y-2.5">
          <p className="text-[11px] font-semibold text-ink-secondary">
            Filter {label}
          </p>

          {onSingleDateChange && (
            <div className="space-y-1">
              <label className="block text-[11px] text-ink-muted">Tanggal (WIB)</label>
              <input
                type="date"
                value={singleDate}
                onChange={(e) => onSingleDateChange(e.target.value)}
                className="w-full h-8 px-2 rounded-[8px] border border-border bg-surface text-[12px] text-ink tabular-nums"
              />
            </div>
          )}

          {onDateFromChange && (
            <div className="space-y-1">
              <label className="block text-[11px] text-ink-muted">Dari Tanggal (WIB)</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => onDateFromChange(e.target.value)}
                className="w-full h-8 px-2 rounded-[8px] border border-border bg-surface text-[12px] text-ink tabular-nums"
              />
            </div>
          )}

          {onDateToChange && (
            <div className="space-y-1">
              <label className="block text-[11px] text-ink-muted">Sampai Tanggal (WIB)</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => onDateToChange(e.target.value)}
                className="w-full h-8 px-2 rounded-[8px] border border-border bg-surface text-[12px] text-ink tabular-nums"
              />
            </div>
          )}

          {onSlotChange && (
            <div className="space-y-1">
              <label className="block text-[11px] text-ink-muted">Slot Waktu</label>
              {slotOptions.length > 0 ? (
                <select
                  value={slotValue}
                  onChange={(e) => onSlotChange(e.target.value)}
                  className="w-full h-8 px-2 rounded-[8px] border border-border bg-surface text-[12px] text-ink tabular-nums"
                >
                  <option value="">Semua Slot</option>
                  {slotOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={slotValue}
                  onChange={(e) => onSlotChange(e.target.value)}
                  placeholder="Contoh: 09:00-12:00"
                  className="w-full h-8 px-2 rounded-[8px] border border-border bg-surface text-[12px] text-ink tabular-nums"
                />
              )}
            </div>
          )}

          {onSetSort && (
            <div className="pt-2 border-t border-border space-y-1">
              <p className="text-[11px] text-ink-muted">Urutkan</p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSetSort('asc');
                    setOpen(false);
                  }}
                  className={`h-7 px-2 rounded-[8px] border text-[11px] font-medium cursor-pointer ${
                    sortActive && sortDir === 'asc'
                      ? 'bg-selected border-lilac text-primary font-semibold'
                      : 'bg-surface border-border text-ink-secondary hover:bg-hover'
                  }`}
                >
                  Terlama dulu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetSort('desc');
                    setOpen(false);
                  }}
                  className={`h-7 px-2 rounded-[8px] border text-[11px] font-medium cursor-pointer ${
                    sortActive && sortDir === 'desc'
                      ? 'bg-selected border-lilac text-primary font-semibold'
                      : 'bg-surface border-border text-ink-secondary hover:bg-hover'
                  }`}
                >
                  Terbaru dulu
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border">
            <button
              type="button"
              onClick={() => {
                onSingleDateChange?.('');
                onDateFromChange?.('');
                onDateToChange?.('');
                onSlotChange?.('');
                setOpen(false);
              }}
              className="h-7 px-2.5 rounded-[8px] border border-border bg-surface hover:bg-hover text-[11px] font-medium text-ink-secondary cursor-pointer"
            >
              Bersihkan
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-7 px-3 rounded-[8px] border border-border bg-surface hover:bg-hover text-[11px] font-semibold text-ink cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      </PopoverShell>
    </div>
  );
}

interface ActiveFilterChipsBarProps {
  title?: string;
  chips: ActiveFilterChip[];
  onResetAll: () => void;
  uncolumnedFiltersSlot?: ReactNode;
  bulkActionsSlot?: ReactNode;
  trailingSlot?: ReactNode;
  mobileSearch?: {
    value: string;
    placeholder: string;
    onChange: (next: string) => void;
    onSubmit?: () => void;
    activeFilterCount: number;
    onOpenSheet: () => void;
  };
  forceMobileBar?: boolean;
}

export function ActiveFilterChipsBar({
  title,
  chips,
  onResetAll,
  uncolumnedFiltersSlot,
  bulkActionsSlot,
  trailingSlot,
  mobileSearch,
  forceMobileBar = false,
}: ActiveFilterChipsBarProps) {
  const showDesktopBar = !forceMobileBar;

  return (
    <div className="px-3.5 py-2.5 border-b border-border space-y-2">
      {/* Mobile single search + Filter button */}
      {mobileSearch && (
        <div className={`${forceMobileBar ? 'flex' : TABLE_MOBILE_FLEX} items-center gap-2`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mobileSearch.onSubmit?.();
            }}
            className="mj-search-morph mj-search-morph-wrap relative flex-1 min-w-0"
          >
            <Search
              className="mj-search-morph-icon w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={mobileSearch.value}
              onChange={(e) => mobileSearch.onChange(e.target.value)}
              placeholder={mobileSearch.placeholder}
              className="w-full min-h-[44px] pl-9 pr-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink placeholder:text-ink-muted"
            />
          </form>
          <button
            type="button"
            onClick={mobileSearch.onOpenSheet}
            className={`min-h-[44px] px-3.5 rounded-[10px] border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              mobileSearch.activeFilterCount > 0
                ? 'bg-selected border-lilac text-primary'
                : 'bg-surface border-border text-ink hover:bg-hover'
            }`}
          >
            <Filter className="w-4 h-4" strokeWidth={1.85} />
            <span>
              {mobileSearch.activeFilterCount > 0
                ? `Filter (${mobileSearch.activeFilterCount})`
                : 'Filter'}
            </span>
          </button>
        </div>
      )}

      {/* Top Toolbar: Title + uncolumned filters (desktop) + chips + Reset + Bulk + Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {title && (
            <h2 className="font-display text-[14px] font-semibold text-ink mr-1 whitespace-nowrap">
              {title}
            </h2>
          )}

          {showDesktopBar && uncolumnedFiltersSlot && (
            <div className={`${TABLE_DESKTOP_FLEX} flex-wrap items-center gap-2`}>
              {uncolumnedFiltersSlot}
            </div>
          )}

          {chips.map((chip) => (
            <span
              key={chip.id}
              className="inline-flex items-center gap-1 min-h-[28px] pl-2.5 pr-1 rounded-[8px] bg-secondary border border-lilac-soft text-[12px] text-primary max-w-full"
            >
              <span className="truncate">
                <span className="text-ink-secondary">{chip.label}: </span>
                <span className="font-semibold text-primary">{chip.value}</span>
              </span>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Hapus filter ${chip.label}`}
                className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] hover:bg-selected text-primary shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </span>
          ))}

          {chips.length > 0 && (
            <button
              type="button"
              onClick={onResetAll}
              className="min-h-[44px] md:min-h-0 md:h-7 px-2.5 rounded-[8px] border border-border bg-surface hover:bg-hover text-[12px] font-semibold text-ink-secondary hover:text-ink whitespace-nowrap cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {trailingSlot}
        </div>
      </div>

      {/* Bulk actions row */}
      {bulkActionsSlot}
    </div>
  );
}

interface MobileFilterSheetProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onReset: () => void;
  children: ReactNode;
}

export function MobileFilterSheet({
  open,
  title = 'Filter & Urutkan',
  onClose,
  onReset,
  children,
}: MobileFilterSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const sheet = usePresenceTransition(open, 200);

  if (!sheet.shouldRender) return null;

  return (
    <div
      className={`fixed inset-0 z-modal flex items-end justify-center ${
        sheet.isExiting ? 'pointer-events-none' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        data-state={sheet.dataState}
        className="overlay-backdrop fixed inset-0 bg-deep/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        data-state={sheet.dataState}
        className="bottom-sheet-panel relative z-10 w-full max-w-xl max-h-[85dvh] pb-[env(safe-area-inset-bottom)] bg-surface rounded-t-[18px] border-t border-border shadow-[var(--shadow-tactile-menu)] flex flex-col"
      >
        <div className="pt-2.5 pb-2 px-4 border-b border-border shrink-0">
          <div className="w-10 h-1 rounded-full bg-border mx-auto mb-2.5" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup filter"
              className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-[10px] text-ink-secondary hover:bg-hover cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">{children}</div>

        <div className="px-4 py-3 border-t border-border bg-surface grid grid-cols-2 gap-2.5 shrink-0">
          <GlowButton
            type="button"
            isLightSurface
            outerGlowColor="#9D5CFF"
            onClick={() => {
              onReset();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-[10px] border border-border bg-surface hover:bg-hover text-[13px] font-semibold text-ink-secondary inline-flex items-center justify-center cursor-pointer"
          >
            Reset
          </GlowButton>
          <GlowButton
            type="button"
            outerGlowColor="#7135B5"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-[10px] bg-[linear-gradient(135deg,var(--color-brand-grad-start),var(--color-brand-grad-end))] hover:bg-none hover:bg-primary-hover dark:bg-none dark:bg-primary dark:hover:bg-primary-hover text-[13px] font-semibold text-surface inline-flex items-center justify-center cursor-pointer"
          >
            Terapkan
          </GlowButton>
        </div>
      </div>
    </div>
  );
}
