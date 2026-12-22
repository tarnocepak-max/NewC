import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  loading?: boolean;
}

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  loading = false,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  return (
    <div className="px-4 py-2.5 border-t border-border bg-white flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary">
      <div className="tabular-nums">
        {total === 0 ? 'Tidak ada data' : `Menampilkan ${start}–${end} dari ${total}`}
      </div>

      <div className="flex items-center gap-2">
        {onPageSizeChange && (
          <select
            aria-label="Jumlah baris per halaman"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            disabled={loading}
            className="h-8 px-2 bg-white border border-border rounded-[6px] text-[12px] text-ink tabular-nums"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size} / hal
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={loading || safePage <= 1}
          aria-label="Halaman sebelumnya"
          className="h-8 px-2.5 border border-border bg-white hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed rounded-[6px] text-ink inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Prev</span>
        </button>

        <span className="px-1.5 tabular-nums text-ink font-medium whitespace-nowrap">
          {safePage} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={loading || safePage >= totalPages}
          aria-label="Halaman berikutnya"
          className="h-8 px-2.5 border border-border bg-white hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed rounded-[6px] text-ink inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
