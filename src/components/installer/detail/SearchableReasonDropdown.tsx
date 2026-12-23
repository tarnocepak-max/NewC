import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { DroplistItem } from '../../../types/app';

export type SearchableReasonAccentTone = 'emerald' | 'amber' | 'blue' | 'red' | 'violet';

export interface SearchableReasonDropdownProps {
  reasons: DroplistItem[];
  selectedReasonId: string;
  selectedReasonName?: string;
  onSelectReason: (reason: DroplistItem) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyOptionsMessage?: string;
  emptyFilterMessage?: string;
  disabled?: boolean;
  accentTone?: SearchableReasonAccentTone;
  dataTestId?: string;
}

const TONE_CLASSES: Record<
  SearchableReasonAccentTone,
  {
    triggerSelected: string;
    focusRing: string;
    optionSelected: string;
    checkIcon: string;
  }
> = {
  emerald: {
    triggerSelected: 'border-[#27A074] bg-[#E4F5EC]/70 text-[#1B6B4D]',
    focusRing: 'focus:ring-2 focus:ring-[#27A074]',
    optionSelected: 'bg-[#E4F5EC] text-[#1B6B4D] border-[#27A074]/50',
    checkIcon: 'text-[#218A63]',
  },
  amber: {
    triggerSelected: 'border-[#D4933E] bg-[#FFF2D9]/75 text-[#9D661F]',
    focusRing: 'focus:ring-2 focus:ring-[#C88735]',
    optionSelected: 'bg-[#FFF2D9] text-[#9D661F] border-[#D4933E]/50',
    checkIcon: 'text-[#C88735]',
  },
  blue: {
    triggerSelected: 'border-[#3E81C6] bg-[#E7F1FB]/80 text-[#1E4F8A]',
    focusRing: 'focus:ring-2 focus:ring-[#3E81C6]',
    optionSelected: 'bg-[#E7F1FB] text-[#1E4F8A] border-[#3E81C6]/50',
    checkIcon: 'text-[#3E81C6]',
  },
  red: {
    triggerSelected: 'border-[#9B2C37] bg-[#FCE9EB]/80 text-[#7F1D27]',
    focusRing: 'focus:ring-2 focus:ring-[#9B2C37]',
    optionSelected: 'bg-[#FCE9EB] text-[#7F1D27] border-[#9B2C37]/50',
    checkIcon: 'text-[#9B2C37]',
  },
  violet: {
    triggerSelected: 'border-[#7135B5] bg-[#F5EEFF]/80 text-[#35105E]',
    focusRing: 'focus:ring-2 focus:ring-[#7135B5]',
    optionSelected: 'bg-[#F5EEFF] text-[#35105E] border-[#7135B5]/50',
    checkIcon: 'text-[#35105E]',
  },
};

export function SearchableReasonDropdown({
  reasons,
  selectedReasonId,
  selectedReasonName,
  onSelectReason,
  placeholder = '-- Pilih Alasan / Kategori Pekerjaan (Level 2) --',
  searchPlaceholder = 'Cari alasan atau kategori pekerjaan...',
  emptyOptionsMessage = 'Belum ada alasan aktif yang tersedia.',
  emptyFilterMessage = 'Tidak ada alasan yang cocok dengan pencarian.',
  disabled = false,
  accentTone = 'violet',
  dataTestId = 'searchable-reason-dropdown',
}: SearchableReasonDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const tone = TONE_CLASSES[accentTone] || TONE_CLASSES.violet;

  const selectedReason = useMemo(() => {
    if (!reasons.length) return null;
    if (selectedReasonId) {
      const byId = reasons.find((r) => r.id === selectedReasonId);
      if (byId) return byId;
    }
    if (selectedReasonName) {
      const norm = selectedReasonName.trim().toLowerCase();
      return reasons.find((r) => r.reason.trim().toLowerCase() === norm) || null;
    }
    return null;
  }, [reasons, selectedReasonId, selectedReasonName]);

  const filteredReasons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reasons;
    return reasons.filter((item) => {
      const name = String(item.reason || '').toLowerCase();
      const remark = String(item.remark || '').toLowerCase();
      return name.includes(q) || remark.includes(q);
    });
  }, [reasons, searchQuery]);

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportHeight = vv ? vv.height : window.innerHeight;
    const viewportWidth = vv ? vv.width : window.innerWidth;

    const safeMargin = 10;
    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - safeMargin);
    const spaceAbove = Math.max(0, rect.top - safeMargin);
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(280, availableSpace - 8));

    const width = Math.min(rect.width, viewportWidth - 20);
    const left = Math.max(10, Math.min(rect.left, viewportWidth - width - 10));
    const top = openUpward
      ? Math.max(safeMargin, rect.top - Math.min(maxHeight, availableSpace) - 6)
      : Math.min(viewportHeight - safeMargin - 120, rect.bottom + 6);

    setMenuStyle({
      left,
      top,
      width,
      maxHeight,
      openUpward,
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();

    const selectedIdx = selectedReason
      ? filteredReasons.findIndex((r) => r.id === selectedReason.id)
      : 0;
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 25);

    const handleReposition = () => updateMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.visualViewport?.addEventListener('resize', handleReposition);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.visualViewport?.removeEventListener('resize', handleReposition);
    };
  }, [isOpen]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery, reasons.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen]);

  // Capture Escape before parent modal closes
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen]);

  const commitSelection = (reason: DroplistItem) => {
    onSelectReason(reason);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredReasons.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredReasons.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredReasons.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + filteredReasons.length) % filteredReasons.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredReasons[highlightedIndex];
      if (target) {
        commitSelection(target);
      }
    }
  };

  const displayLabel = selectedReason?.reason || selectedReasonName || '';

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || reasons.length === 0}
        onClick={() => {
          if (disabled || reasons.length === 0) return;
          setIsOpen((prev) => !prev);
        }}
        data-testid={`${dataTestId}-trigger`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus:outline-none ${tone.focusRing} ${
          selectedReason || displayLabel
            ? tone.triggerSelected
            : 'bg-[#FAF5FF] border-[#E7DDF2] text-[#655B72]'
        }`}
      >
        <div className="min-w-0 flex-1">
          {displayLabel ? (
            <span className="font-bold truncate block">{displayLabel}</span>
          ) : (
            <span className="truncate block">
              {reasons.length === 0 ? emptyOptionsMessage : placeholder}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen &&
        menuStyle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: `${menuStyle.left}px`,
              top: `${menuStyle.top}px`,
              width: `${menuStyle.width}px`,
              zIndex: 55,
            }}
            data-testid={`${dataTestId}-menu`}
            onClick={(e) => e.stopPropagation()}
            className="rounded-2xl border border-[#E7DDF2] bg-white shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="p-2.5 border-b border-[#E7DDF2] bg-[#FAF5FF] shrink-0">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#82778E] absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  data-testid={`${dataTestId}-search`}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className={`w-full pl-8 pr-8 py-2 rounded-xl bg-white border border-[#E7DDF2] text-xs text-[#21152F] placeholder:text-[#82778E] focus:outline-none ${tone.focusRing}`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    data-testid={`${dataTestId}-clear`}
                    aria-label="Hapus kata kunci pencarian"
                    className="absolute right-2 p-1 rounded-full text-[#82778E] hover:text-[#21152F] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div
              role="listbox"
              style={{ maxHeight: `${Math.max(120, menuStyle.maxHeight - 58)}px` }}
              className="overflow-y-auto overscroll-contain p-1.5 space-y-1"
            >
              {filteredReasons.length === 0 ? (
                <div
                  data-testid={`${dataTestId}-empty`}
                  className="px-3 py-5 text-center text-xs text-[#82778E]"
                >
                  {emptyFilterMessage}
                </div>
              ) : (
                filteredReasons.map((item, idx) => {
                  const isSelected = selectedReason?.id === item.id;
                  const isHighlighted = idx === highlightedIndex;
                  const metaLine = item.remark?.trim() || '';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-testid={`${dataTestId}-option-${item.id}`}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => commitSelection(item)}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? tone.optionSelected
                          : isHighlighted
                            ? 'bg-[#F3F7FB] border-[#DCE6F2] text-[#21152F]'
                            : 'border-transparent text-[#21152F] hover:bg-[#FAF5FF]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-snug break-words">{item.reason}</div>
                        {metaLine && (
                          <div className="text-[10.5px] opacity-80 truncate mt-0.5">{metaLine}</div>
                        )}
                      </div>
                      {isSelected && <Check className={`w-4 h-4 shrink-0 ${tone.checkIcon}`} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
