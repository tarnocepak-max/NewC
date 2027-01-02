import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

export interface HeaderDropdownOption {
  value: string;
  label: string;
}

type TriggerVariant = 'default' | 'search-active' | 'filter-active';

function getTriggerClasses(variant: TriggerVariant): string {
  if (variant === 'search-active') {
    return 'relative inline-flex items-center justify-center w-6 h-6 rounded-[6px] border border-primary dark:border-[#8B7FE8] bg-primary-soft dark:bg-[#EEDBFF] text-accent-text dark:text-[#35105E] shrink-0 cursor-pointer transition-colors hover:bg-selected dark:hover:bg-[#E6CCFF]';
  }
  if (variant === 'filter-active') {
    return 'relative inline-flex items-center justify-center w-6 h-6 rounded-[6px] border border-[#6EB5B5] bg-primary-soft dark:bg-[#F3EAFF] text-[#1D5C63] shrink-0 cursor-pointer transition-colors hover:bg-selected dark:hover:bg-[#EADEFF]';
  }
  return 'relative inline-flex items-center justify-center w-6 h-6 rounded-[6px] border border-[#D6E3EE] bg-white/75 text-[#475569] shrink-0 cursor-pointer transition-colors hover:bg-white hover:border-[#B9CDE0] hover:text-[#1E293B]';
}

function ActiveDot({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-1 -right-1 w-2 h-2 rounded-full ring-1 ring-white ${className}`}
    />
  );
}

interface PortalPopoverProps {
  open: boolean;
  triggerRef: React.RefObject<HTMLElement | null>;
  preferredWidth: number;
  align?: 'left' | 'right';
  onRequestClose: () => void;
  children: ReactNode;
  ariaLabel?: string;
}

function PortalPopover({
  open,
  triggerRef,
  preferredWidth,
  align = 'left',
  onRequestClose,
  children,
  ariaLabel,
}: PortalPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    ready: boolean;
  }>({ top: 0, left: 0, width: preferredWidth, ready: false });

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const width = Math.max(180, Math.min(preferredWidth, vw - margin * 2));
    const rect = triggerEl.getBoundingClientRect();

    const measuredHeight = popoverRef.current?.getBoundingClientRect().height ?? 220;
    const spaceBelow = vh - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;

    let top: number;
    if (spaceBelow >= measuredHeight || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + gap, Math.max(margin, vh - margin - measuredHeight));
    } else {
      top = Math.max(margin, rect.top - gap - measuredHeight);
    }

    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > vw - margin) {
      left = vw - margin - width;
    }
    if (left < margin) {
      left = margin;
    }

    setCoords((prev) =>
      prev.top === top && prev.left === left && prev.width === width && prev.ready
        ? prev
        : { top, left, width, ready: true },
    );
  }, [triggerRef, preferredWidth, align]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    const el = popoverRef.current;
    const ro =
      el && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updatePosition())
        : null;
    if (el && ro) ro.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleScrollOrResize = () => updatePosition();
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onRequestClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onRequestClose();
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, triggerRef, onRequestClose, updatePosition]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={ariaLabel}
      className="wo-popover fixed z-chrome-popover text-left animate-panel-in"
      style={{
        top: coords.top,
        left: coords.left,
        width: coords.width,
        maxWidth: 'calc(100vw - 16px)',
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* HeaderSortButton                                                           */
/* -------------------------------------------------------------------------- */

export interface HeaderSortButtonProps {
  label: string;
  active: boolean;
  direction?: 'asc' | 'desc';
  onClick: () => void;
  title?: string;
}

export function HeaderSortButton({
  label,
  active,
  direction = 'desc',
  onClick,
  title,
}: HeaderSortButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`wo-sort-btn ${active ? 'wo-sort-btn-active' : ''}`}
      title={title ?? `Urutkan berdasarkan ${label}`}
    >
      <span>{label}</span>
      {!active ? (
        <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" strokeWidth={2} />
      ) : direction === 'asc' ? (
        <ArrowUp className="w-3 h-3 shrink-0 text-[var(--wo-primary)]" strokeWidth={2.25} />
      ) : (
        <ArrowDown className="w-3 h-3 shrink-0 text-[var(--wo-primary)]" strokeWidth={2.25} />
      )}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* HeaderSearchPopover                                                        */
/* -------------------------------------------------------------------------- */

export interface HeaderSearchPopoverProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
  placeholder?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
  debounceMs?: number;
}

export function HeaderSearchPopover({
  value,
  onChange,
  label = 'Cari WO, pelanggan, telepon, alamat',
  placeholder = 'Ketik kata kunci...',
  ariaLabel,
  align = 'left',
  debounceMs = 300,
}: HeaderSearchPopoverProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);

  draftRef.current = draft;
  valueRef.current = value;
  onChangeRef.current = onChange;

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Sync local draft whenever external value changes (chip removal / Reset Filter / sibling search icon)
  useEffect(() => {
    cancelTimer();
    setDraft(value);
    draftRef.current = value;
  }, [value, cancelTimer]);

  // Clear pending timer on unmount
  useEffect(() => {
    return () => cancelTimer();
  }, [cancelTimer]);

  // Auto-focus and hydrate draft whenever popover opens
  useEffect(() => {
    if (!open) return;
    setDraft(valueRef.current);
    draftRef.current = valueRef.current;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      const len = inputRef.current?.value.length ?? 0;
      inputRef.current?.setSelectionRange(len, len);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const commitDraftImmediately = useCallback(
    (nextVal: string, closeAfter: boolean) => {
      cancelTimer();
      if (nextVal !== valueRef.current) {
        onChangeRef.current(nextVal);
      }
      if (closeAfter) {
        setOpen(false);
      }
    },
    [cancelTimer],
  );

  const handleCloseAndApply = useCallback(() => {
    commitDraftImmediately(draftRef.current, true);
  }, [commitDraftImmediately]);

  const handleInputChange = (nextVal: string) => {
    setDraft(nextVal);
    draftRef.current = nextVal;
    cancelTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (nextVal !== valueRef.current) {
        onChangeRef.current(nextVal);
      }
    }, debounceMs);
  };

  const handleClear = (closeAfter: boolean) => {
    cancelTimer();
    setDraft('');
    draftRef.current = '';
    if (valueRef.current !== '') {
      onChangeRef.current('');
    }
    if (closeAfter) {
      setOpen(false);
    } else {
      inputRef.current?.focus();
    }
  };

  const isActive = Boolean(value.trim());

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) {
            handleCloseAndApply();
          } else {
            setOpen(true);
          }
        }}
        aria-label={ariaLabel ?? label}
        aria-expanded={open}
        title={isActive ? `${label}: ${value}` : label}
        className={getTriggerClasses(isActive || open ? 'search-active' : 'default')}
      >
        <Search className="w-3.5 h-3.5" strokeWidth={2} />
        {isActive && <ActiveDot className="bg-primary dark:bg-[#7135B5]" />}
      </button>

      <PortalPopover
        open={open}
        triggerRef={triggerRef}
        preferredWidth={256}
        align={align}
        onRequestClose={handleCloseAndApply}
        ariaLabel={label}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitDraftImmediately(draftRef.current, true);
          }}
          className="space-y-2.5"
        >
          <p className="text-[12px] font-semibold text-ink dark:text-[#1f1638] leading-snug">{label}</p>

          <div className="mj-search-morph mj-search-morph-wrap relative">
            <Search
              className="mj-search-morph-icon w-3.5 h-3.5 text-ink-secondary dark:text-[#655c70] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.9}
            />
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={placeholder}
              className="w-full h-8 pl-8 pr-7 rounded-[8px] border border-input-border dark:border-[#D4C2F8] bg-white text-[12px] text-ink dark:text-[#1f1638] placeholder:text-ink-secondary dark:placeholder:text-[#82778e]"
            />
            {draft && (
              <button
                type="button"
                onClick={() => handleClear(false)}
                aria-label="Hapus teks pencarian"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-5 h-5 rounded-[5px] text-ink-secondary dark:text-[#655c70] hover:bg-hover dark:hover:bg-[#f0e7ff] hover:text-accent-text dark:hover:text-[#35105E] cursor-pointer"
              >
                <X className="w-3 h-3" strokeWidth={2.2} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => handleClear(true)}
              className="h-7 px-2.5 rounded-[8px] border border-border dark:border-[#D4C2F8] bg-white hover:bg-hover dark:hover:bg-[#f9f5ff] text-[12px] font-medium text-ink-secondary dark:text-[#4b4452] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="submit"
              className="h-7 px-3 rounded-[8px] bg-[linear-gradient(135deg,var(--color-brand-grad-start),var(--color-brand-grad-end))] hover:bg-none hover:bg-deep dark:bg-none dark:bg-[#7135B5] dark:hover:bg-[#5e2a99] text-[12px] font-semibold text-white cursor-pointer"
            >
              Terapkan
            </button>
          </div>
        </form>
      </PortalPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* HeaderCategoryDropdown                                                     */
/* -------------------------------------------------------------------------- */

export interface HeaderCategoryDropdownProps {
  label: string;
  value: string;
  options: Array<string | HeaderDropdownOption>;
  onChange: (nextValue: string) => void;
  defaultValue?: string;
  allLabel?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
}

export function HeaderCategoryDropdown({
  label,
  value,
  options,
  onChange,
  defaultValue = '',
  allLabel = 'Semua',
  ariaLabel,
  align = 'left',
}: HeaderCategoryDropdownProps) {
  const [open, setOpen] = useState(false);
  const [optionQuery, setOptionQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  const normalizedOptions = useMemo<HeaderDropdownOption[]>(() => {
    const mapped = options.map((opt) =>
      typeof opt === 'string' ? { value: opt, label: opt } : opt,
    );
    const shouldAddAll =
      defaultValue === 'all' ||
      defaultValue === '' ||
      defaultValue === 'SEMUA' ||
      !mapped.some((opt) => opt.value === defaultValue);

    if (shouldAddAll && !mapped.some((opt) => opt.value === defaultValue)) {
      return [{ value: defaultValue, label: allLabel }, ...mapped];
    }
    return mapped;
  }, [options, defaultValue, allLabel]);

  const showSearchInput = normalizedOptions.length > 8;

  const filteredOptions = useMemo(() => {
    const q = optionQuery.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    );
  }, [normalizedOptions, optionQuery]);

  useEffect(() => {
    if (!open) {
      setOptionQuery('');
      return;
    }
    if (showSearchInput) {
      const raf = window.requestAnimationFrame(() => filterInputRef.current?.focus());
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open, showSearchInput]);

  const isActive = value !== defaultValue && value !== '';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel ?? `Filter ${label}`}
        aria-expanded={open}
        title={isActive ? `${label}: ${value}` : `Filter ${label}`}
        className={getTriggerClasses(isActive || open ? 'filter-active' : 'default')}
      >
        <ChevronDown className="w-3.5 h-3.5" strokeWidth={2.1} />
        {isActive && <ActiveDot className="bg-[#0D9488]" />}
      </button>

      <PortalPopover
        open={open}
        triggerRef={triggerRef}
        preferredWidth={244}
        align={align}
        onRequestClose={() => setOpen(false)}
        ariaLabel={`Filter ${label}`}
      >
        <div className="space-y-2">
          <p className="text-[12px] font-semibold text-ink dark:text-[#1f1638] px-1">Filter {label}</p>

          {showSearchInput && (
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-secondary dark:text-[#655c70] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.9}
              />
              <input
                ref={filterInputRef}
                type="text"
                value={optionQuery}
                onChange={(e) => setOptionQuery(e.target.value)}
                placeholder={`Saring ${label.toLowerCase()}...`}
                className="w-full h-8 pl-8 pr-7 rounded-[8px] border border-input-border dark:border-[#D4C2F8] bg-white text-[12px] text-ink dark:text-[#1f1638] placeholder:text-ink-secondary dark:placeholder:text-[#82778e]"
              />
              {optionQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setOptionQuery('');
                    filterInputRef.current?.focus();
                  }}
                  aria-label="Hapus saringan opsi"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-5 h-5 rounded-[5px] text-ink-secondary dark:text-[#655c70] hover:bg-hover dark:hover:bg-[#f0e7ff] cursor-pointer"
                >
                  <X className="w-3 h-3" strokeWidth={2.2} />
                </button>
              )}
            </div>
          )}

          <div className="max-h-[208px] overflow-y-auto space-y-0.5 pr-0.5">
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-3 text-[12px] text-ink-secondary dark:text-[#655c70] text-center">
                Tidak ada opsi yang cocok.
              </p>
            ) : (
              filteredOptions.map((opt) => {
                const selected = value === opt.value;
                return (
                  <button
                    key={opt.value === '' ? '__ALL__' : opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-[12px] text-left cursor-pointer transition-colors ${
                      selected
                        ? 'bg-primary-soft dark:bg-[#EEDBFF] text-accent-text dark:text-[#35105E] font-semibold'
                        : 'text-ink dark:text-[#1f1638] hover:bg-hover dark:hover:bg-[#f5ecff]'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {selected && (
                      <Check className="w-3.5 h-3.5 shrink-0 text-accent-text dark:text-[#35105E]" strokeWidth={2.3} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </PortalPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* HeaderDateSortFilterPopover                                                */
/* -------------------------------------------------------------------------- */

export interface HeaderDateSortFilterPopoverProps {
  label?: string;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  supportsExactDate?: boolean;
  exactDate?: string;
  onExactDateChange?: (value: string) => void;
  onClear?: () => void;
  ariaLabel?: string;
  align?: 'left' | 'right';
}

export function HeaderDateSortFilterPopover({
  label = 'Rentang Tanggal',
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  supportsExactDate = false,
  exactDate = '',
  onExactDateChange,
  onClear,
  ariaLabel,
  align = 'left',
}: HeaderDateSortFilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isActive = Boolean(dateFrom || dateTo || (supportsExactDate && exactDate));

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else {
      onDateFromChange('');
      onDateToChange('');
      if (supportsExactDate) onExactDateChange?.('');
    }
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel ?? `Filter ${label}`}
        aria-expanded={open}
        title={isActive ? `Filter ${label} aktif` : `Filter ${label}`}
        className={getTriggerClasses(isActive || open ? 'filter-active' : 'default')}
      >
        <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.95} />
        {isActive && <ActiveDot className="bg-[#0D9488]" />}
      </button>

      <PortalPopover
        open={open}
        triggerRef={triggerRef}
        preferredWidth={276}
        align={align}
        onRequestClose={() => setOpen(false)}
        ariaLabel={`Filter ${label}`}
      >
        <div className="space-y-2.5">
          <p className="text-[12px] font-semibold text-ink dark:text-[#1f1638]">{label}</p>

          {supportsExactDate && onExactDateChange && (
            <div className="space-y-1">
              <label className="block text-[12px] text-ink-secondary dark:text-[#4b4452]">Tanggal (WIB)</label>
              <input
                type="date"
                value={exactDate}
                onChange={(e) => onExactDateChange(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[8px] border border-input-border dark:border-[#D4C2F8] bg-white text-[12px] text-ink dark:text-[#1f1638] tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[12px] text-ink-secondary dark:text-[#4b4452]">Dari Tanggal</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="w-full h-8 px-2.5 rounded-[8px] border border-input-border dark:border-[#D4C2F8] bg-white text-[12px] text-ink dark:text-[#1f1638] tabular-nums"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] text-ink-secondary dark:text-[#4b4452]">Sampai Tanggal</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateToChange(e.target.value)}
              className="w-full h-8 px-2.5 rounded-[8px] border border-input-border dark:border-[#D4C2F8] bg-white text-[12px] text-ink dark:text-[#1f1638] tabular-nums"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border dark:border-[#e8ddff]">
            <button
              type="button"
              onClick={handleClear}
              className="h-7 px-2.5 rounded-[8px] border border-border dark:border-[#D4C2F8] bg-white hover:bg-hover dark:hover:bg-[#f9f5ff] text-[12px] font-medium text-ink-secondary dark:text-[#4b4452] cursor-pointer"
            >
              Bersihkan
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-7 px-3 rounded-[8px] bg-[linear-gradient(135deg,var(--color-brand-grad-start),var(--color-brand-grad-end))] hover:bg-none hover:bg-deep dark:bg-none dark:bg-[#7135B5] dark:hover:bg-[#5e2a99] text-[12px] font-semibold text-white cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      </PortalPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* TableResetFilterButton                                                     */
/* -------------------------------------------------------------------------- */

export interface TableResetFilterButtonProps {
  count: number;
  onClick: () => void;
  label?: string;
  className?: string;
}

export function TableResetFilterButton({
  count,
  onClick,
  label = 'Reset Filter',
  className = '',
}: TableResetFilterButtonProps) {
  if (count <= 0) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-[12px] bg-[#FCE9EB] text-[#C84351] border border-[#F3C5CA] text-[12px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors hover:bg-[#FAD7DC] hover:border-[#EBB0B7] ${className}`}
    >
      <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
      <span>
        {label} ({count})
      </span>
    </button>
  );
}
