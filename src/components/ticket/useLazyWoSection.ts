import { useCallback, useEffect, useRef, useState } from 'react';
import type { DetailFetchResult } from '../../types/app';

const MAX_CACHE_ENTRIES = 60;

/**
 * Cache in-memory sederhana agar data Foto, Laporan, dan Riwayat Event
 * tidak di-fetch ulang saat pengguna menggulir atau membuka ulang tiket yang sama.
 */
function setCachedEntry<T>(
  map: Map<string, DetailFetchResult<T>>,
  key: string,
  value: DetailFetchResult<T>,
) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

const photosCache = new Map<string, DetailFetchResult<unknown>>();
const reportsCache = new Map<string, DetailFetchResult<unknown>>();
const eventsCache = new Map<string, DetailFetchResult<unknown>>();

export type LazySectionCacheKey = 'photos' | 'reports' | 'events';

function getSectionCache<T>(sectionKey: LazySectionCacheKey): Map<string, DetailFetchResult<T>> {
  if (sectionKey === 'photos') return photosCache as Map<string, DetailFetchResult<T>>;
  if (sectionKey === 'reports') return reportsCache as Map<string, DetailFetchResult<T>>;
  return eventsCache as Map<string, DetailFetchResult<T>>;
}

interface UseLazyWoSectionOptions<T> {
  sectionKey: LazySectionCacheKey;
  orderId: string;
  scrollRoot: HTMLElement | null;
  fetcher: (woId: string) => Promise<DetailFetchResult<T>>;
  isOpen: boolean;
  enabled?: boolean;
}

export function useLazyWoSection<T>({
  sectionKey,
  orderId,
  scrollRoot,
  fetcher,
  isOpen,
  enabled = true,
}: UseLazyWoSectionOptions<T>) {
  const containerRef = useRef<HTMLDetailsElement | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const inFlightOrderRef = useRef<string | null>(null);
  const reqSeqRef = useRef(0);
  const activeOrderRef = useRef(orderId);
  activeOrderRef.current = orderId;

  const cache = getSectionCache<T>(sectionKey);

  const [inView, setInView] = useState(false);
  const [data, setData] = useState<DetailFetchResult<T> | null>(() =>
    orderId ? (cache.get(orderId) ?? null) : null,
  );
  const [loading, setLoading] = useState(false);
  const [hasAttempted, setHasAttempted] = useState(() =>
    orderId ? cache.has(orderId) : false,
  );

  // Sinkronkan state dari cache setiap kali orderId berganti
  useEffect(() => {
    reqSeqRef.current += 1;
    inFlightOrderRef.current = null;
    setInView(false);

    if (!orderId) {
      setData(null);
      setLoading(false);
      setHasAttempted(false);
      return;
    }

    const cached = getSectionCache<T>(sectionKey).get(orderId) ?? null;
    setData(cached);
    setHasAttempted(cached !== null);
    setLoading(false);
  }, [orderId, sectionKey]);

  // Pantau visibilitas section terhadap container scroll Fullview
  useEffect(() => {
    if (!enabled || !orderId) return;
    const node = containerRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      {
        root: scrollRoot,
        rootMargin: '200px 0px',
        threshold: 0.01,
      },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, orderId, scrollRoot]);

  const load = useCallback(
    async (force = false) => {
      if (!orderId) return;
      const store = getSectionCache<T>(sectionKey);

      if (!force && store.has(orderId)) {
        const cached = store.get(orderId) ?? null;
        if (cached) {
          setData(cached);
          setHasAttempted(true);
        }
        return;
      }

      if (!force && inFlightOrderRef.current === orderId) return;

      const seq = ++reqSeqRef.current;
      const targetOrderId = orderId;
      inFlightOrderRef.current = targetOrderId;
      setLoading(true);
      setHasAttempted(true);

      try {
        const result = await fetcherRef.current(targetOrderId);
        // Simpan ke cache hanya bila hasil valid (ready) agar error sementara tetap bisa dicoba ulang saat dibuka kembali
        if (result.state === 'ready') {
          setCachedEntry(store, targetOrderId, result);
        } else if (force) {
          store.delete(targetOrderId);
        }
        if (activeOrderRef.current === targetOrderId && reqSeqRef.current === seq) {
          setData(result);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Terjadi kendala saat memuat data section ini.';
        const fallback: DetailFetchResult<T> = {
          items: [],
          state: 'error',
          message,
        };
        if (activeOrderRef.current === targetOrderId && reqSeqRef.current === seq) {
          setData(fallback);
        }
      } finally {
        if (inFlightOrderRef.current === targetOrderId) {
          inFlightOrderRef.current = null;
        }
        if (activeOrderRef.current === targetOrderId && reqSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [orderId, sectionKey],
  );

  // Picu lazy fetch saat section terlihat ATAU saat pengguna membuka <details>
  useEffect(() => {
    if (!enabled || !orderId) return;
    if ((inView || isOpen) && !hasAttempted && !loading) {
      void load(false);
    }
  }, [enabled, hasAttempted, inView, isOpen, load, loading, orderId]);

  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  return {
    containerRef,
    data,
    loading,
    hasAttempted,
    inView,
    refresh,
  };
}

/**
 * Pantau apakah sebuah element sudah memasuki viewport container scroll.
 * Berguna untuk LiveChat tersemat agar pesan tidak ditandai terbaca sebelum pengguna melihatnya.
 */
export function useSectionInView(
  orderId: string,
  scrollRoot: HTMLElement | null,
  rootMargin = '120px 0px',
) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [hasBeenVisible, setHasBeenVisible] = useState(false);

  useEffect(() => {
    setHasBeenVisible(false);
  }, [orderId]);

  useEffect(() => {
    if (!orderId || hasBeenVisible) return;
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setHasBeenVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasBeenVisible(true);
          observer.disconnect();
        }
      },
      {
        root: scrollRoot,
        rootMargin,
        threshold: 0.05,
      },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasBeenVisible, orderId, rootMargin, scrollRoot]);

  return { ref, hasBeenVisible };
}
