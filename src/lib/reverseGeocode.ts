import { useEffect, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export const ADDRESS_UNAVAILABLE_LABEL = 'Alamat tidak tersedia';
export const OSM_ATTRIBUTION_TEXT = '© OpenStreetMap contributors';

const ZERO_EPSILON = 1e-6;
const SUCCESS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_CACHE_TTL_MS = 60 * 1000;

export interface ReverseGeocodeDetails {
  address: string | null;
  kecamatan: string | null;
}

interface ClientCacheEntry {
  address: string | null;
  kecamatan: string | null;
  expiresAt: number;
}

const EMPTY_GEOCODE_DETAILS: ReverseGeocodeDetails = { address: null, kecamatan: null };
const clientCache = new Map<string, ClientCacheEntry>();
const clientInFlight = new Map<string, Promise<ReverseGeocodeDetails>>();

export function isValidCoordPair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < ZERO_EPSILON && Math.abs(lng) < ZERO_EPSILON)
  );
}

export function getReverseGeocodeKey(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export function getCachedReverseGeocodeDetails(
  lat: number,
  lng: number,
): ReverseGeocodeDetails | undefined {
  const key = getReverseGeocodeKey(lat, lng);
  const entry = clientCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    clientCache.delete(key);
    return undefined;
  }
  return { address: entry.address, kecamatan: entry.kecamatan };
}

export function getCachedReverseGeocode(lat: number, lng: number): string | null | undefined {
  const cached = getCachedReverseGeocodeDetails(lat, lng);
  return cached ? cached.address : undefined;
}

export async function fetchReverseGeocodeDetails(
  lat: number,
  lng: number,
): Promise<ReverseGeocodeDetails> {
  if (!isValidCoordPair(lat, lng)) return EMPTY_GEOCODE_DETAILS;

  const key = getReverseGeocodeKey(lat, lng);
  const cached = getCachedReverseGeocodeDetails(lat, lng);
  if (cached !== undefined) {
    return cached;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return EMPTY_GEOCODE_DETAILS;
  }

  const pending = clientInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<ReverseGeocodeDetails> => {
    if (!isSupabaseConfigured) {
      return EMPTY_GEOCODE_DETAILS;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return EMPTY_GEOCODE_DETAILS;

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return EMPTY_GEOCODE_DETAILS;
    }

    try {
      const res = await fetch(
        `/api/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        },
      );
      if (!res.ok) {
        clientCache.set(key, {
          address: null,
          kecamatan: null,
          expiresAt: Date.now() + FAILURE_CACHE_TTL_MS,
        });
        return EMPTY_GEOCODE_DETAILS;
      }

      const payload = (await res.json()) as { address?: unknown; kecamatan?: unknown };
      const address =
        typeof payload.address === 'string' && payload.address.trim()
          ? payload.address.trim()
          : null;
      const kecamatan =
        typeof payload.kecamatan === 'string' && payload.kecamatan.trim()
          ? payload.kecamatan.trim()
          : null;
      clientCache.set(key, {
        address,
        kecamatan,
        expiresAt: Date.now() + (address || kecamatan ? SUCCESS_CACHE_TTL_MS : FAILURE_CACHE_TTL_MS),
      });
      return { address, kecamatan };
    } catch {
      clientCache.set(key, {
        address: null,
        kecamatan: null,
        expiresAt: Date.now() + FAILURE_CACHE_TTL_MS,
      });
      return EMPTY_GEOCODE_DETAILS;
    }
  })().finally(() => {
    clientInFlight.delete(key);
  });

  clientInFlight.set(key, task);
  return task;
}

export async function fetchReverseGeocodeAddress(
  lat: number,
  lng: number,
): Promise<string | null> {
  const details = await fetchReverseGeocodeDetails(lat, lng);
  return details.address;
}

export async function resolveAddressWithTimeout(
  lat: number,
  lng: number,
  timeoutMs = 3000,
): Promise<string | null> {
  if (!isValidCoordPair(lat, lng)) return null;

  const cached = getCachedReverseGeocode(lat, lng);
  if (cached !== undefined) {
    return cached;
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const result = await Promise.race<string | null>([
      fetchReverseGeocodeAddress(lat, lng),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), Math.max(100, timeoutMs));
      }),
    ]);
    return result;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export interface UseReverseGeocodeResult {
  address: string;
  rawAddress: string | null;
  loading: boolean;
  source: 'saved' | 'nominatim' | 'none';
}

export function useReverseGeocodeAddress(
  lat: number | null | undefined,
  lng: number | null | undefined,
  storedAddress?: string | null,
  enabled = true,
): UseReverseGeocodeResult {
  const cleanedStored = storedAddress?.trim() || null;
  const hasValidCoords = isValidCoordPair(lat, lng);

  const [state, setState] = useState<UseReverseGeocodeResult>(() => {
    if (cleanedStored) {
      return {
        address: cleanedStored,
        rawAddress: cleanedStored,
        loading: false,
        source: 'saved',
      };
    }
    if (hasValidCoords) {
      const cached = getCachedReverseGeocode(lat, lng as number);
      if (cached !== undefined) {
        return {
          address: cached ?? ADDRESS_UNAVAILABLE_LABEL,
          rawAddress: cached,
          loading: false,
          source: cached ? 'nominatim' : 'none',
        };
      }
      return {
        address: enabled ? 'Memuat alamat...' : ADDRESS_UNAVAILABLE_LABEL,
        rawAddress: null,
        loading: enabled,
        source: 'none',
      };
    }
    return {
      address: ADDRESS_UNAVAILABLE_LABEL,
      rawAddress: null,
      loading: false,
      source: 'none',
    };
  });

  useEffect(() => {
    if (cleanedStored) {
      setState({
        address: cleanedStored,
        rawAddress: cleanedStored,
        loading: false,
        source: 'saved',
      });
      return;
    }

    if (!enabled || !hasValidCoords) {
      setState({
        address: ADDRESS_UNAVAILABLE_LABEL,
        rawAddress: null,
        loading: false,
        source: 'none',
      });
      return;
    }

    const latVal = lat as number;
    const lngVal = lng as number;
    const cached = getCachedReverseGeocode(latVal, lngVal);
    if (cached !== undefined) {
      setState({
        address: cached ?? ADDRESS_UNAVAILABLE_LABEL,
        rawAddress: cached,
        loading: false,
        source: cached ? 'nominatim' : 'none',
      });
      return;
    }

    let active = true;
    setState({
      address: 'Memuat alamat...',
      rawAddress: null,
      loading: true,
      source: 'none',
    });

    void fetchReverseGeocodeAddress(latVal, lngVal).then((resolved) => {
      if (!active) return;
      setState({
        address: resolved ?? ADDRESS_UNAVAILABLE_LABEL,
        rawAddress: resolved,
        loading: false,
        source: resolved ? 'nominatim' : 'none',
      });
    });

    return () => {
      active = false;
    };
  }, [cleanedStored, enabled, hasValidCoords, lat, lng]);

  return state;
}
