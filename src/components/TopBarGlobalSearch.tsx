import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Search, X } from 'lucide-react';
import { TopBarButton } from './FloatingTopBar';
import { Tooltip } from './ui';
import { useAuth } from '../context/AuthContext';
import { formatDateWIB } from '../lib/date';
import {
  fetchAuthorizedWorkOrderById,
  sanitizeStrictWoSearchTerm,
  searchWorkOrdersStrict,
  type GlobalWoSearchItem,
} from '../lib/globalWoSearch';
import type { WorkOrderRow } from '../types/app';

const SEARCH_DEBOUNCE_MS = 260;
export const TOPBAR_SEARCH_MORPH_MS = 250;

export interface TopBarGlobalSearchTriggerProps {
  onClick: () => void;
  open: boolean;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Tombol icon Search normal state (44x44px) di sebelah kiri tombol Notifikasi
 * dan Profil Saya pada satu baris FloatingTopBar.
 */
export function TopBarGlobalSearchTrigger({
  onClick,
  open,
  triggerRef,
}: TopBarGlobalSearchTriggerProps) {
  return (
    <Tooltip label="Cari WO / Customer ID" placement="bottom" align="end">
      <TopBarButton
        ref={triggerRef}
        active={open}
        onClick={onClick}
        aria-label="Cari Work Order"
        aria-expanded={open}
        title="Cari WO / Customer ID"
      >
        <Search className="w-[19px] h-[19px] shrink-0" strokeWidth={1.85} />
      </TopBarButton>
    </Tooltip>
  );
}

export interface TopBarGlobalSearchInlineProps {
  open: boolean;
  closing?: boolean;
  onClose: (options?: { restoreFocus?: boolean }) => void;
  onSelectOrder: (order: WorkOrderRow) => void;
  query: string;
  onQueryChange: (next: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

type SearchStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

/**
 * Kapsul Search Inline dengan SATU ikon Close (×) di ujung kanan dan animasi
 * morph expand/collapse horizontal di dalam SATU baris FloatingTopBar.
 *
 * - Tidak ada tombol Clear terpisah dan tidak ada tombol clear bawaan browser
 *   (memakai type="text" + inputMode="search" + CSS hide pseudo-elements).
 * - Pencarian ketat HANYA pada wo_number dan customer_id dengan RLS existing.
 * - Dropdown suggestion tertutup saat animasi collapse dimulai dan dibatasi
 *   visualViewport agar tidak tertutup keyboard Android.
 */
export function TopBarGlobalSearchInline({
  open,
  closing = false,
  onClose,
  onSelectOrder,
  query,
  onQueryChange,
  inputRef: externalInputRef,
  triggerRef,
}: TopBarGlobalSearchInlineProps) {
  const { user, isPreviewMode } = useAuth();
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [results, setResults] = useState<GlobalWoSearchItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectError, setSelectError] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [dropdownMetrics, setDropdownMetrics] = useState<{
    top: number;
    maxHeight: number;
  }>({ top: 68, maxHeight: 300 });
  const [isMobileView, setIsMobileView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  );

  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalInputRef ?? internalInputRef;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const selectingRef = useRef(false);

  const inputId = useId();
  const listboxId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileView(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const cancelPendingSearch = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const focusInputNow = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    try {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    } catch {
      // Abaikan bila browser menolak setSelectionRange
    }
  }, [inputRef]);

  // Saat mulai collapse, batalkan request tertunda agar state bersih.
  useEffect(() => {
    if (!closing) return;
    cancelPendingSearch();
    requestSeqRef.current += 1;
    setActiveIndex(-1);
    setSelectError(null);
  }, [closing, cancelPendingSearch]);

  // Reset state hasil ketika komponen ditutup penuh.
  useEffect(() => {
    if (!open && !closing) {
      cancelPendingSearch();
      requestSeqRef.current += 1;
      setStatus('idle');
      setResults([]);
      setErrorMsg(null);
      setSelectError(null);
      setActiveIndex(-1);
    }
  }, [open, closing, cancelPendingSearch]);

  // Fokus otomatis saat inline expansion aktif agar cursor & keyboard Android langsung siap.
  useEffect(() => {
    if (!open || closing) return;
    const raf = window.requestAnimationFrame(() => {
      focusInputNow();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, closing, focusInputNow]);

  // Hitung posisi dan tinggi maksimum suggestion berdasarkan visualViewport agar tidak tertutup keyboard Android.
  useEffect(() => {
    if (!open || closing || typeof window === 'undefined') return;
    const updateMetrics = () => {
      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const rect = containerRef.current?.getBoundingClientRect();
      const top = rect ? Math.ceil(rect.bottom + 10) : 68;
      const available = Math.max(128, Math.floor(visibleHeight - top - 14));
      setDropdownMetrics({
        top,
        maxHeight: Math.min(available, 360),
      });
    };
    updateMetrics();
    window.addEventListener('resize', updateMetrics);
    window.addEventListener('scroll', updateMetrics, { passive: true });
    window.visualViewport?.addEventListener('resize', updateMetrics);
    window.visualViewport?.addEventListener('scroll', updateMetrics);
    return () => {
      window.removeEventListener('resize', updateMetrics);
      window.removeEventListener('scroll', updateMetrics);
      window.visualViewport?.removeEventListener('resize', updateMetrics);
      window.visualViewport?.removeEventListener('scroll', updateMetrics);
    };
  }, [open, closing, isMobileView]);

  // Eksekusi pencarian ter-debounce hanya pada wo_number dan customer_id.
  useEffect(() => {
    if (!open || closing) return;
    setSelectError(null);

    const cleaned = sanitizeStrictWoSearchTerm(query);
    if (!cleaned) {
      cancelPendingSearch();
      requestSeqRef.current += 1;
      setStatus('idle');
      setResults([]);
      setErrorMsg(null);
      setActiveIndex(-1);
      return;
    }

    if (isPreviewMode || !user) {
      cancelPendingSearch();
      setStatus('error');
      setResults([]);
      setErrorMsg('Mode pratinjau tidak terhubung ke data Work Order Supabase.');
      setActiveIndex(-1);
      return;
    }

    cancelPendingSearch();
    setStatus('loading');
    setErrorMsg(null);
    setActiveIndex(-1);

    const seq = ++requestSeqRef.current;
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      const controller = new AbortController();
      abortRef.current = controller;

      void searchWorkOrdersStrict(query, { signal: controller.signal }).then((res) => {
        if (!mountedRef.current || seq !== requestSeqRef.current || res.aborted) return;
        abortRef.current = null;
        if (res.error) {
          setStatus('error');
          setResults([]);
          setErrorMsg(res.error);
          setActiveIndex(-1);
          return;
        }
        if (res.items.length === 0) {
          setStatus('empty');
          setResults([]);
          setErrorMsg(null);
          setActiveIndex(-1);
          return;
        }
        setStatus('ready');
        setResults(res.items);
        setErrorMsg(null);
        setActiveIndex(0);
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelPendingSearch();
    };
  }, [open, closing, query, user, isPreviewMode, cancelPendingSearch]);

  // Escape & klik di luar menutup search kecuali sedang memproses pilihan hasil.
  useEffect(() => {
    if (!open || closing) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (selectingRef.current) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose({ restoreFocus: false });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose({ restoreFocus: true });
      }
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, closing, onClose, triggerRef]);

  const handleSelectItem = useCallback(
    async (item: GlobalWoSearchItem) => {
      if (selectingRef.current) return;
      selectingRef.current = true;
      setSelectingId(item.id);
      setSelectError(null);

      try {
        const { row, error } = await fetchAuthorizedWorkOrderById(item.id);
        if (!mountedRef.current) return;
        if (error || !row) {
          setSelectError(error || 'Work Order tidak dapat dibuka.');
          return;
        }
        cancelPendingSearch();
        onClose({ restoreFocus: false });
        onSelectOrder(row);
      } finally {
        selectingRef.current = false;
        if (mountedRef.current) {
          setSelectingId(null);
        }
      }
    },
    [cancelPendingSearch, onClose, onSelectOrder],
  );

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (results.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (results.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter' && status === 'ready' && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      void handleSelectItem(results[activeIndex]);
    }
  };

  if (!open && !closing) return null;

  const showDropdown =
    !closing &&
    (status === 'loading' ||
      status === 'empty' ||
      status === 'error' ||
      status === 'ready' ||
      Boolean(selectError));

  const dropdownContent = showDropdown ? (
    <div
      ref={dropdownRef}
      id={listboxId}
      role="listbox"
      aria-label="Hasil pencarian Work Order"
      style={
        isMobileView
          ? { top: `${dropdownMetrics.top}px`, maxHeight: `${dropdownMetrics.maxHeight}px` }
          : { maxHeight: `${dropdownMetrics.maxHeight}px` }
      }
      className={
        isMobileView
          ? 'mj-topbar-search-results dropdown-panel tactile-menu fixed left-[10px] right-[10px] z-modal rounded-[18px] overflow-y-auto overscroll-contain p-1.5'
          : 'mj-topbar-search-results dropdown-panel tactile-menu absolute top-[calc(100%+10px)] right-0 w-full min-w-[280px] z-30 rounded-[18px] overflow-y-auto overscroll-contain p-1.5'
      }
    >
      {selectError && (
        <div
          role="alert"
          className="px-3 py-2 mb-1 rounded-[12px] bg-status-cancel-bg border border-status-cancel-border text-[12px] text-status-cancel"
        >
          {selectError}
        </div>
      )}

      {status === 'loading' && (
        <div className="px-3 py-4 flex items-center justify-center gap-2 text-[12.5px] text-ink-secondary">
          <Loader2
            className="w-4 h-4 animate-spin text-primary shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>Mencari WO / Customer ID...</span>
        </div>
      )}

      {status === 'error' && errorMsg && (
        <div role="alert" className="px-3 py-3 text-[12.5px] text-status-cancel leading-snug">
          {errorMsg}
        </div>
      )}

      {status === 'empty' && (
        <div className="px-3 py-4 text-center text-[12.5px] text-ink-secondary">
          Tidak ada WO dengan nomor atau Customer ID{' '}
          <span className="font-semibold text-ink">“{sanitizeStrictWoSearchTerm(query)}”</span>.
        </div>
      )}

      {status === 'ready' && results.length > 0 && (
        <div className="space-y-0.5">
          <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-ink-muted flex items-center justify-between">
            <span>Hasil WO &amp; Customer ID</span>
            <span className="tabular-nums">{results.length}</span>
          </div>
          {results.map((item, idx) => {
            const isActive = idx === activeIndex;
            const isBusy = selectingId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isActive}
                disabled={Boolean(selectingId)}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => void handleSelectItem(item)}
                className={`mj-topbar-search-item w-full min-h-[46px] px-3 py-2 rounded-[12px] text-left flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-60 ${
                  isActive ? 'is-active' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-code text-[13px] font-semibold text-ink tabular-nums truncate">
                    {item.woNumber}
                  </div>
                  <div className="text-[11.5px] text-ink-secondary tabular-nums flex items-center gap-1.5 truncate mt-0.5">
                    <span>CID: {item.customerId || '—'}</span>
                    {item.scheduledAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateWIB(item.scheduledAt)}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  {isBusy ? (
                    <Loader2
                      className="w-4 h-4 animate-spin text-primary"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  ) : item.status ? (
                    <span className="text-[11px] font-medium text-ink-muted whitespace-nowrap">
                      {item.status}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  ) : null;

  return (
    <div
      ref={containerRef}
      role="search"
      data-state={closing ? 'closing' : 'open'}
      className="mj-topbar-search-inline relative flex-1 min-w-0 sm:max-w-[360px] ml-auto"
    >
      <div className="mj-search-morph mj-topbar-search-pill flex items-center h-[44px] w-full min-w-0 rounded-[14px] pl-2.5 sm:pl-3 border overflow-hidden">
        <Search
          className="mj-search-morph-icon w-[16px] h-[16px] sm:w-[17px] sm:h-[17px] shrink-0 mr-1.5 sm:mr-2"
          strokeWidth={2}
          aria-hidden="true"
        />
        <label htmlFor={inputId} className="sr-only">
          Cari WO Number atau Customer ID
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          autoFocus
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-autocomplete="list"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder="WO Number / Customer ID"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-[#27334D] placeholder:text-[#75829B] focus:outline-none focus-visible:outline-none focus-visible:!shadow-none"
        />
        <button
          type="button"
          onClick={() => onClose({ restoreFocus: true })}
          aria-label="Tutup pencarian"
          title="Tutup pencarian (Esc)"
          className="w-[44px] h-[44px] shrink-0 rounded-r-[14px] inline-flex items-center justify-center text-[#5A4E75] hover:text-[#7135B5] hover:bg-[#E9E4FF]/70 transition-colors cursor-pointer"
        >
          <X className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
        </button>
      </div>

      {isMobileView && typeof document !== 'undefined'
        ? dropdownContent && createPortal(dropdownContent, document.body)
        : dropdownContent}
    </div>
  );
}
