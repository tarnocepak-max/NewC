import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { useCollapsibleMotion } from '../../hooks/useSingleExpanded';
import { prefersReducedMotion } from '../../lib/kpiMotion';

export interface CollapsiblePanelProps {
  id?: string;
  open: boolean;
  /** Variasi durasi: `default` (220ms/170ms) atau `nested` (190ms/160ms) */
  variant?: 'default' | 'nested';
  /** Jika true (default), konten berat baru di-mount saat panel pertama kali dibuka lalu state dipertahankan */
  lazyMount?: boolean;
  /** Lepas konten dari DOM setelah animasi tutup selesai (hanya untuk konten stateless / state sudah diangkat) */
  unmountOnCollapse?: boolean;
  /** Izinkan overflow visible hanya setelah animasi buka selesai (aman untuk hover/lift/popover di dalam panel) */
  allowOverflowWhenOpen?: boolean;
  /** Gunakan fallback pengukuran tinggi berbasis ResizeObserver hanya bila CSS Grid tidak mencukupi */
  measureFallback?: boolean;
  role?: string;
  ariaLabelledBy?: string;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}

/**
 * Primitif animasi Expand/Collapse bersama berbasis CSS Grid (`0fr` -> `1fr`).
 * - Easing: `cubic-bezier(0.16, 1, 0.3, 1)` (buka lebih tenang, tutup lebih cepat).
 * - `will-change` aktif hanya selama animasi berlangsung.
 * - Mendukung lazy mount + preservasi state, `aria-hidden` & `inert`, serta `prefers-reduced-motion`.
 * - Aman terhadap rapid tapping / interupsi animasi di Android.
 */
export function CollapsiblePanel({
  id,
  open,
  variant = 'default',
  lazyMount = true,
  unmountOnCollapse = false,
  allowOverflowWhenOpen = false,
  measureFallback = false,
  role,
  ariaLabelledBy,
  className = '',
  innerClassName = '',
  children,
}: CollapsiblePanelProps) {
  const expandMs = variant === 'nested' ? 190 : 220;
  const collapseMs = variant === 'nested' ? 160 : 170;

  const { hasOpened, isAnimating, settledOpen, handleTransitionEnd } =
    useCollapsibleMotion(open, {
      expandMs,
      collapseMs,
      lazyMount,
    });

  const contentRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!measureFallback) return;
    if (!open || !hasOpened) {
      setMeasuredHeight(0);
      return;
    }

    const node = contentRef.current;
    if (!node) return;

    const readHeight = () => {
      const next = Math.ceil(node.scrollHeight);
      setMeasuredHeight((prev) => (prev === next ? prev : next));
    };

    readHeight();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (prefersReducedMotion()) {
        readHeight();
        return;
      }
      readHeight();
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [hasOpened, measureFallback, open]);

  const shouldRenderChildren = unmountOnCollapse
    ? open || isAnimating
    : hasOpened;

  const allowOverflow = allowOverflowWhenOpen && open && settledOpen && !isAnimating;

  if (measureFallback) {
    const heightStyle =
      open && settledOpen && !isAnimating
        ? 'auto'
        : `${open ? (measuredHeight ?? 0) : 0}px`;

    return (
      <div
        id={id}
        role={role}
        aria-labelledby={ariaLabelledBy}
        aria-hidden={!open}
        inert={!open}
        data-open={open ? 'true' : 'false'}
        data-animating={isAnimating ? 'true' : 'false'}
        style={{
          height: heightStyle,
          overflow: allowOverflow ? 'visible' : 'hidden',
        }}
        onTransitionEnd={(e) =>
          handleTransitionEnd(e.propertyName, e.target === e.currentTarget)
        }
        className={`accordion-measured ${className}`}
      >
        <div ref={contentRef} className={innerClassName}>
          {shouldRenderChildren ? children : null}
        </div>
      </div>
    );
  }

  return (
    <div
      id={id}
      role={role}
      aria-labelledby={ariaLabelledBy}
      aria-hidden={!open}
      inert={!open}
      data-open={open ? 'true' : 'false'}
      data-animating={isAnimating ? 'true' : 'false'}
      onTransitionEnd={(e) =>
        handleTransitionEnd(e.propertyName, e.target === e.currentTarget)
      }
      className={`accordion-panel ${
        variant === 'nested' ? 'accordion-panel-nested' : ''
      } ${className}`}
    >
      <div
        className={`accordion-panel-inner ${
          allowOverflow ? 'accordion-panel-inner-visible' : ''
        } ${innerClassName}`}
      >
        {shouldRenderChildren ? children : null}
      </div>
    </div>
  );
}

export interface CollapsibleCardProps {
  id: string;
  ariaLabel: string;
  title: string;
  subtitle?: ReactNode;
  icon: ReactNode;
  metaRight?: ReactNode;
  open: boolean;
  onToggle: (nextOpen: boolean) => void;
  containerRef?: RefObject<HTMLElement | null>;
  lazyMount?: boolean;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/**
 * Pengganti terkontrol untuk kartu `<details>` (MoraJaws Premium Light Neumorphic).
 * Mempertahankan struktur header, aksesibilitas (`aria-expanded`, `aria-controls`, `role="region"`),
 * scroll offset (`scroll-mt`), dan animasi CSS Grid asimetris tanpa snap tinggi mendadak.
 */
export function CollapsibleCard({
  id,
  ariaLabel,
  title,
  subtitle,
  icon,
  metaRight,
  open,
  onToggle,
  containerRef,
  lazyMount = true,
  className = '',
  headerClassName = '',
  bodyClassName = 'border-t border-border p-4 space-y-4',
  children,
}: CollapsibleCardProps) {
  const headerId = `${id}-trigger`;
  const panelId = `${id}-panel`;

  return (
    <section
      ref={containerRef}
      id={id}
      aria-label={ariaLabel}
      data-open={open ? 'true' : 'false'}
      className={`collapsible-card tactile-card rounded-[18px] scroll-mt-[calc(70px+env(safe-area-inset-top)+1rem)] ${className}`}
    >
      <button
        id={headerId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onToggle(!open)}
        className={`collapsible-card-header w-full text-left cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-[18px] hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-focus-outline focus-visible:outline-offset-[-2px] ${
          open ? 'rounded-b-none' : ''
        } ${headerClassName}`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5">
            {icon}
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-[15px] font-bold text-ink leading-snug">
              {title}
            </h2>
            {subtitle && (
              <div className="text-[12px] text-ink-secondary leading-snug">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          {metaRight}
          <span className="w-7 h-7 rounded-[8px] flex items-center justify-center text-primary shrink-0">
            <ChevronDown
              data-open={open ? 'true' : 'false'}
              className="accordion-chevron w-4 h-4"
              strokeWidth={2}
              aria-hidden="true"
            />
          </span>
        </div>
      </button>

      <CollapsiblePanel
        id={panelId}
        open={open}
        lazyMount={lazyMount}
        role="region"
        ariaLabelledBy={headerId}
      >
        <div className={bodyClassName}>{children}</div>
      </CollapsiblePanel>
    </section>
  );
}
