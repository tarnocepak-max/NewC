import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useHorizontalOverflow } from '../../lib/useHorizontalOverflow';

interface OverflowTableContainerProps {
  children: ReactNode;
  className?: string;
  depsKey?: string | number;
}

/**
 * Kontainer scroll tabel horizontal yang otomatis menandai atribut data-overflow-x
 * sehingga kolom sticky (mis. AKSI atau kolom kiri) hanya aktif menempel saat dibutuhkan.
 */
export function OverflowTableContainer({
  children,
  className = '',
  depsKey,
}: OverflowTableContainerProps) {
  const { ref } = useHorizontalOverflow<HTMLDivElement>(depsKey);
  return (
    <div ref={ref} className={`overflow-x-auto overscroll-x-contain ${className}`}>
      {children}
    </div>
  );
}

interface MobileCardDetailsProps {
  label?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}

/**
 * Panel lipat ringkas di dalam kartu mobile untuk menyimpan kolom tambahan
 * agar kartu tetap menampilkan 4-5 info utama tanpa menghilangkan kolom mana pun.
 */
export function MobileCardDetails({
  label = 'Info lainnya',
  children,
  defaultOpen = false,
}: MobileCardDetailsProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-border pt-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full min-h-[36px] flex items-center justify-between gap-2 text-[12px] font-semibold text-primary hover:text-primary-hover cursor-pointer"
      >
        <span>{open ? 'Sembunyikan detail' : label}</span>
        <ChevronDown
          data-open={open ? 'true' : 'false'}
          className="accordion-chevron w-4 h-4 shrink-0"
          strokeWidth={2}
        />
      </button>
      <div
        data-open={open ? 'true' : 'false'}
        aria-hidden={!open}
        className="accordion-panel"
      >
        <div className="accordion-panel-inner">
          <div className="pt-2 space-y-1.5 text-[12px] text-ink-secondary">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function MobileDetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 min-w-0">
      <span className="text-ink-muted shrink-0">{label}</span>
      <span className="text-ink text-right break-words min-w-0">{value}</span>
    </div>
  );
}
