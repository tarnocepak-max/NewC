import { useCallback, useEffect, useRef, useState } from 'react';

export interface HorizontalOverflowState {
  hasOverflow: boolean;
  scrolledStart: boolean;
  scrolledEnd: boolean;
}

/**
 * Mengamati apakah kontainer tabel benar-benar melebihi lebar layar (overflow horizontal),
 * serta posisi scroll kiri/kanan. Dipakai agar kolom sticky (mis. AKSI atau kolom kiri Jadwal)
 * hanya menempel dan menampilkan bayangan pemisah saat tabel memang perlu digulir.
 */
export function useHorizontalOverflow<T extends HTMLElement = HTMLDivElement>(depsKey?: string | number) {
  const ref = useRef<T | null>(null);
  const [state, setState] = useState<HorizontalOverflowState>({
    hasOverflow: false,
    scrolledStart: true,
    scrolledEnd: true,
  });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const hasOverflow = maxScroll > 2;
    const scrolledStart = el.scrollLeft <= 2;
    const scrolledEnd = !hasOverflow || el.scrollLeft >= maxScroll - 2;

    el.dataset.overflowX = hasOverflow ? 'true' : 'false';
    el.dataset.scrolledStart = scrolledStart ? 'true' : 'false';
    el.dataset.scrolledEnd = scrolledEnd ? 'true' : 'false';

    setState((prev) =>
      prev.hasOverflow === hasOverflow &&
      prev.scrolledStart === scrolledStart &&
      prev.scrolledEnd === scrolledEnd
        ? prev
        : { hasOverflow, scrolledStart, scrolledEnd },
    );
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    measure();
    const onScroll = () => measure();
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(el);
      const firstChild = el.firstElementChild;
      if (firstChild) ro.observe(firstChild);
    }

    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [measure, depsKey]);

  return { ref, ...state, measure };
}
