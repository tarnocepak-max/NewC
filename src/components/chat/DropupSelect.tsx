import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronUp, Tag } from 'lucide-react';
import { computeDropupPosition, type FloatingMenuPosition } from './dropupPosition';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';
import type { LiveChatTheme } from './LiveChatThemeContext';

export interface DropupSelectOption {
  value: string;
  label: string;
  color?: string;
}

interface DropupSelectProps {
  value: string;
  options: DropupSelectOption[];
  placeholder?: string;
  menuTitle?: string;
  disabled?: boolean;
  resetKey?: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  testId?: string;
  liveChatTheme?: LiveChatTheme;
}

export function DropupSelect({
  value,
  options,
  placeholder = 'Kategori',
  menuTitle,
  disabled = false,
  resetKey,
  onChange,
  ariaLabel = 'Pilih Kategori Chat',
  className = '',
  triggerClassName = '',
  testId = 'dropup-select',
  liveChatTheme,
}: DropupSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuTransition = usePresenceTransition(isOpen, 160);
  const [menuPos, setMenuPos] = useState<FloatingMenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setIsOpen(false);
  }, [resetKey]);

  const normalizedValue = String(value || '').trim().toUpperCase();
  const selectedOption = options.find(
    (opt) => opt.value === value || opt.value.toUpperCase() === normalizedValue,
  );

  const computeMenuPosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === 'undefined') return;
    setMenuPos(computeDropupPosition(triggerEl));
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    computeMenuPosition();
  }, [isOpen, options.length, computeMenuPosition]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const getOptionEls = () =>
      Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]:not(:disabled)') || []);

    const focusRaf = requestAnimationFrame(() => {
      const items = getOptionEls();
      const selected = items.find((el) => el.getAttribute('aria-selected') === 'true');
      (selected || items[0])?.focus({ preventScroll: true });
    });

    const handleReposition = () => computeMenuPosition();
    const handlePointerDown = (evt: MouseEvent | TouchEvent) => {
      const target = evt.target as Node | null;
      if (!target || triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        evt.preventDefault();
        evt.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (evt.key === 'Tab') {
        setIsOpen(false);
        return;
      }
      if (evt.key === 'ArrowDown' || evt.key === 'ArrowUp' || evt.key === 'Home' || evt.key === 'End') {
        const items = getOptionEls();
        if (items.length === 0) return;
        evt.preventDefault();
        evt.stopPropagation();
        const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
        let nextIdx = 0;
        if (evt.key === 'Home') nextIdx = 0;
        else if (evt.key === 'End') nextIdx = items.length - 1;
        else if (evt.key === 'ArrowDown') nextIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % items.length;
        else nextIdx = activeIdx <= 0 ? items.length - 1 : activeIdx - 1;
        items[nextIdx]?.focus();
      }
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleReposition);
    vv?.addEventListener('scroll', handleReposition);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      cancelAnimationFrame(focusRaf);
      vv?.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('scroll', handleReposition);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, computeMenuPosition]);

  const handleToggle = () => {
    if (!disabled) setIsOpen((prev) => !prev);
  };

  const handleSelect = (optValue: string) => {
    onChange(optValue);
    setIsOpen(false);
  };

  const isDarkTheme = liveChatTheme === 'dark';
  const triggerToneClass = !selectedOption
    ? isDarkTheme
      ? isOpen
        ? 'border-amber-400/70 ring-2 ring-amber-400/25 bg-amber-950/90 text-amber-100'
        : 'border-amber-400/50 bg-amber-950/80 text-amber-100 hover:bg-amber-900/80'
      : isOpen
        ? 'border-amber-400 ring-2 ring-amber-400/25 bg-amber-50 text-amber-900'
        : 'border-amber-300 bg-amber-50/95 text-amber-900 hover:bg-amber-100 hover:border-amber-400'
    : isDarkTheme
      ? isOpen
        ? 'border-[#B576E0] ring-2 ring-[#8A0CFF]/30 bg-[#2A2140] text-white'
        : 'border-white/20 bg-[#2A2140]/95 text-white hover:border-[#B576E0]'
      : isOpen
        ? 'border-primary ring-2 ring-primary/25 bg-surface text-ink'
        : 'border-white/70 bg-white/95 text-ink hover:border-lilac';

  return (
    <div className={`relative ${className}`} data-testid={testId}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        title={selectedOption ? `${ariaLabel}: ${selectedOption.label}` : placeholder}
        onClick={handleToggle}
        className={`h-8 sm:h-9 min-h-[32px] sm:min-h-[36px] px-2.5 max-w-[168px] sm:max-w-[200px] shrink-0 gap-1.5 rounded-xl border text-left inline-flex items-center transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${triggerToneClass} ${triggerClassName}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
          {selectedOption?.color ? (
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: selectedOption.color }} />
          ) : (
            <Tag className="w-3.5 h-3.5 text-current opacity-85 shrink-0" />
          )}
          <span className="text-[11px] font-bold truncate leading-none">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronUp
          data-open={isOpen ? 'true' : 'false'}
          className="accordion-chevron w-3.5 h-3.5 text-current opacity-80 shrink-0"
        />
      </button>

      {menuTransition.shouldRender &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-state={menuTransition.dataState}
            data-origin={menuPos.openDirection === 'up' ? 'bottom' : 'top'}
            data-testid={`${testId}-menu`}
            data-dropup-portal="true"
            data-dropup-direction={menuPos.openDirection}
            data-livechat-theme={liveChatTheme}
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              ...(menuPos.openDirection === 'up' ? { bottom: `${menuPos.bottom}px` } : { top: `${menuPos.top}px` }),
              zIndex: 'var(--z-stacked-alert)',
              ...(liveChatTheme
                ? {
                    backgroundColor: 'var(--lc-modal-bg)',
                    borderColor: 'var(--lc-modal-border)',
                    color: 'var(--lc-modal-ink)',
                  }
                : {}),
            }}
            className={`dropdown-panel rounded-2xl border shadow-[var(--shadow-tactile-menu)] overflow-y-auto overscroll-contain p-1.5 space-y-1 ${
              liveChatTheme ? '' : 'border-border bg-surface/98'
            }`}
          >
            {menuTitle && (
              <div
                style={liveChatTheme ? { borderColor: 'var(--lc-modal-border)' } : undefined}
                className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-2 ${
                  liveChatTheme ? '' : 'border-secondary'
                }`}
              >
                <span
                  style={liveChatTheme ? { color: 'var(--lc-modal-muted)' } : undefined}
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    liveChatTheme ? '' : 'text-ink-secondary'
                  }`}
                >
                  {menuTitle}
                </span>
                <span
                  style={liveChatTheme ? { color: 'var(--lc-modal-muted)' } : undefined}
                  className={`text-[10px] font-code tabular-nums ${
                    liveChatTheme ? '' : 'text-ink-muted'
                  }`}
                >
                  {options.length} opsi
                </span>
              </div>
            )}
            {options.length === 0 ? (
              <div
                style={liveChatTheme ? { color: 'var(--lc-modal-muted)' } : undefined}
                className={`px-3 py-3 text-center text-[11px] ${
                  liveChatTheme ? '' : 'text-ink-muted'
                }`}
              >
                Tidak ada kategori aktif.
              </div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value || opt.value.toUpperCase() === normalizedValue;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt.value)}
                    style={
                      liveChatTheme
                        ? isSelected
                          ? {
                              backgroundColor: 'var(--lc-panel-selected)',
                              color: isDarkTheme ? '#FFFFFF' : '#6E11C4',
                              borderColor: isDarkTheme ? '#8A0CFF' : '#C084FC',
                            }
                          : { color: 'var(--lc-modal-ink)' }
                        : undefined
                    }
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                      liveChatTheme
                        ? isSelected
                          ? 'border font-bold'
                          : isDarkTheme
                            ? 'border border-transparent hover:bg-white/10 font-medium'
                            : 'border border-transparent hover:bg-[#FFEAF0] font-medium'
                        : isSelected
                          ? 'bg-selected text-primary border border-lilac font-bold'
                          : 'text-ink hover:bg-hover border border-transparent font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      {opt.color && (
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                      )}
                      <span className="text-xs truncate">{opt.label}</span>
                    </span>
                    {isSelected && (
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          isDarkTheme ? 'text-[#D8ADFF]' : liveChatTheme ? 'text-[#8A0CFF]' : 'text-primary'
                        }`}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
