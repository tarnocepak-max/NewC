import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useHorizontalOverflow } from '../../lib/useHorizontalOverflow';
import { CollapsiblePanel } from './CollapsiblePanel';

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
    <div ref={ref} className={`neu-table-scroll overflow-x-auto overscroll-x-contain ${className}`}>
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
    <div className="pt-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="neu-expand-btn"
      >
        <span>{open ? 'Sembunyikan detail' : label}</span>
        <ChevronDown
          data-open={open ? 'true' : 'false'}
          className="accordion-chevron w-4 h-4 shrink-0"
          strokeWidth={2.2}
        />
      </button>
      <CollapsiblePanel open={open} variant="nested" lazyMount>
        <div className="mt-2.5 rounded-[12px] border-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface)] p-3 space-y-2 text-[12px] text-ink-secondary shadow-[var(--neu-shadow-inset-sm)]">
          {children}
        </div>
      </CollapsiblePanel>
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

