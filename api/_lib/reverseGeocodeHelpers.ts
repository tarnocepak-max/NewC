export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
export const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
export const DEFAULT_MIN_INTERVAL_MS = 1050;
const ZERO_EPSILON = 1e-6;

export interface ParsedCoords {
  lat: number;
  lng: number;
}

export interface NominatimAddressFields {
  road?: string;
  pedestrian?: string;
  footway?: string;
  street?: string;
  residential?: string;
  path?: string;
  building?: string;
  house_number?: string;
  suburb?: string;
  village?: string;
  quarter?: string;
  neighbourhood?: string;
  city_district?: string;
  town?: string;
  city?: string;
  regency?: string;
  county?: string;
  municipality?: string;
  district?: string;
  state_district?: string;
}

export interface NominatimResponseBody {
  display_name?: string;
  address?: NominatimAddressFields;
}

export interface GeocodeResult {
  address: string | null;
  kecamatan?: string | null;
  cached: boolean;
  attribution: string;
}

export function validateGeocodeCoords(
  rawLat: unknown,
  rawLng: unknown,
): ParsedCoords | null {
  const parseNum = (value: unknown): number => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value.trim());
    return Number.NaN;
  };

  const lat = parseNum(rawLat);
  const lng = parseNum(rawLng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < ZERO_EPSILON && Math.abs(lng) < ZERO_EPSILON) return null;

  return { lat, lng };
}

export function buildGeocodeCacheKey(lat: number, lng: number): string {
  // 4 desimal ≈ 11 meter agar jitter GPS kecil tetap mengenai cache
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

function cleanPart(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function formatNominatimAddress(payload: NominatimResponseBody | null | undefined): string | null {
  if (!payload || typeof payload !== 'object') return null;

  const addr = payload.address ?? {};
  const streetBase =
    cleanPart(addr.road) ||
    cleanPart(addr.pedestrian) ||
    cleanPart(addr.footway) ||
    cleanPart(addr.street) ||
    cleanPart(addr.residential) ||
    cleanPart(addr.path) ||
    cleanPart(addr.building);
  const houseNumber = cleanPart(addr.house_number);
  const streetPart = streetBase
    ? houseNumber && !streetBase.toLowerCase().includes(houseNumber.toLowerCase())
      ? `${streetBase} No. ${houseNumber}`
      : streetBase
    : '';

  const subdistrictPart =
    cleanPart(addr.suburb) ||
    cleanPart(addr.village) ||
    cleanPart(addr.quarter) ||
    cleanPart(addr.neighbourhood) ||
    cleanPart(addr.city_district) ||
    cleanPart(addr.town);

  const cityPart =
    cleanPart(addr.city) ||
    cleanPart(addr.regency) ||
    cleanPart(addr.county) ||
    cleanPart(addr.municipality) ||
    cleanPart(addr.state_district);

  const parts: string[] = [];
  const seen = new Set<string>();

  for (const candidate of [streetPart, subdistrictPart, cityPart]) {
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(candidate);
  }

  if (parts.length > 0) {
    return parts.join(', ');
  }

  const displayName = cleanPart(payload.display_name);
  if (!displayName) return null;

  const fallbackParts = displayName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 3);

  return fallbackParts.length > 0 ? fallbackParts.join(', ') : null;
}

const KECAMATAN_PREFIX_RE = /^kec(?:amatan)?\.?\s+(.+)$/i;

function stripKecamatanPrefix(value: string): string | null {
  const cleaned = cleanPart(value);
  if (!cleaned) return null;
  const match = cleaned.match(KECAMATAN_PREFIX_RE);
  if (match) {
    const name = cleanPart(match[1]);
    return name || null;
  }
  return cleaned;
}

function extractExplicitPrefixedKecamatan(value: unknown): string | null {
  const cleaned = cleanPart(value);
  if (!cleaned) return null;
  const match = cleaned.match(KECAMATAN_PREFIX_RE);
  if (!match) return null;
  const name = cleanPart(match[1]);
  return name || null;
}

/**
 * Ekstrak kecamatan dari respons Nominatim secara ketat tanpa menebak dari suburb/village.
 * Mengembalikan null bila data OpenStreetMap tidak memastikannya.
 */
export function extractNominatimKecamatan(
  payload: NominatimResponseBody | null | undefined,
): string | null {
  if (!payload || typeof payload !== 'object') return null;

  const addr = payload.address ?? {};
  const cityDistrict = cleanPart(addr.city_district);
  if (cityDistrict) {
    return /^kec(?:amatan)?\.?$/i.test(cityDistrict) ? null : stripKecamatanPrefix(cityDistrict);
  }

  for (const candidate of [addr.municipality, addr.district, addr.county]) {
    const explicit = extractExplicitPrefixedKecamatan(candidate);
    if (explicit) return explicit;
  }

  const displayName = cleanPart(payload.display_name);
  if (displayName) {
    for (const part of displayName.split(',')) {
      const explicit = extractExplicitPrefixedKecamatan(part);
      if (explicit) return explicit;
    }
  }

  return null;
}

export function buildNominatimUserAgent(env: NodeJS.ProcessEnv = process.env): string {
  const custom = cleanPart(env.NOMINATIM_USER_AGENT);
  if (custom) return custom;

  const appUrl = cleanPart(env.APP_URL);
  const rawFrom = cleanPart(env.RESEND_FROM_EMAIL);
  const emailMatch = rawFrom.match(/<([^>]+)>/);
  const contactEmail = emailMatch ? emailMatch[1].trim() : rawFrom.includes('@') ? rawFrom : '';

  const contactBits = [appUrl, contactEmail].filter(Boolean);
  if (contactBits.length > 0) {
    return `MoraJaws-Attendance/1.0 (${contactBits.join('; ')})`;
  }
  return 'MoraJaws-Attendance/1.0 (OpenStreetMap Nominatim reverse geocoding)';
}

interface CacheEntry {
  address: string | null;
  kecamatan: string | null;
  expiresAt: number;
}

export interface GeocodeServiceOptions {
  fetchImpl?: typeof fetch;
  minIntervalMs?: number;
  successTtlMs?: number;
  failureTtlMs?: number;
  timeoutMs?: number;
  maxEntries?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  userAgent?: string;
}

export function createNominatimGeocodeService(options: GeocodeServiceOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const minIntervalMs = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  const successTtlMs = options.successTtlMs ?? 24 * 60 * 60 * 1000;
  const failureTtlMs = options.failureTtlMs ?? 60 * 1000;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxEntries = options.maxEntries ?? 500;
  const nowFn = options.now ?? (() => Date.now());
  const sleepFn =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const cache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<GeocodeResult>>();
  let lastUpstreamCallAt = 0;
  let queueTail: Promise<void> = Promise.resolve();

  const readCache = (key: string): CacheEntry | null => {
    const hit = cache.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= nowFn()) {
      cache.delete(key);
      return null;
    }
    // Refresh LRU order
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  };

  const writeCache = (key: string, address: string | null, kecamatan: string | null) => {
    const ttl = address || kecamatan ? successTtlMs : failureTtlMs;
    if (cache.has(key)) cache.delete(key);
    cache.set(key, { address, kecamatan, expiresAt: nowFn() + ttl });
    while (cache.size > maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  };

  const runThrottled = <T>(task: () => Promise<T>): Promise<T> => {
    const nextRun = queueTail.then(async () => {
      const elapsed = nowFn() - lastUpstreamCallAt;
      if (lastUpstreamCallAt > 0 && elapsed < minIntervalMs) {
        await sleepFn(minIntervalMs - elapsed);
      }
      lastUpstreamCallAt = nowFn();
      return task();
    });
    queueTail = nextRun.then(
      () => undefined,
      () => undefined,
    );
    return nextRun;
  };

  const lookup = async (lat: number, lng: number): Promise<GeocodeResult> => {
    const key = buildGeocodeCacheKey(lat, lng);
    const cached = readCache(key);
    if (cached) {
      return {
        address: cached.address,
        kecamatan: cached.kecamatan,
        cached: true,
        attribution: OSM_ATTRIBUTION,
      };
    }

    const pending = inFlight.get(key);
    if (pending) {
      return pending;
    }

    const promise = runThrottled(async (): Promise<GeocodeResult> => {
      // Periksa cache ulang bila permintaan sebelumnya baru saja mengisi key yang sama
      const lateHit = readCache(key);
      if (lateHit) {
        return {
          address: lateHit.address,
          kecamatan: lateHit.kecamatan,
          cached: true,
          attribution: OSM_ATTRIBUTION,
        };
      }

      const url = new URL(NOMINATIM_ENDPOINT);
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', lat.toFixed(6));
      url.searchParams.set('lon', lng.toFixed(6));
      url.searchParams.set('zoom', '18');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('accept-language', 'id');

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetchImpl(url.toString(), {
          method: 'GET',
          headers: {
            'User-Agent': options.userAgent ?? buildNominatimUserAgent(),
            Accept: 'application/json',
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          writeCache(key, null, null);
          return { address: null, kecamatan: null, cached: false, attribution: OSM_ATTRIBUTION };
        }

        const body = (await res.json()) as NominatimResponseBody;
        const formatted = formatNominatimAddress(body);
        const kecamatan = extractNominatimKecamatan(body);
        writeCache(key, formatted, kecamatan);
        return {
          address: formatted,
          kecamatan,
          cached: false,
          attribution: OSM_ATTRIBUTION,
        };
      } catch {
        writeCache(key, null, null);
        return { address: null, kecamatan: null, cached: false, attribution: OSM_ATTRIBUTION };
      } finally {
        clearTimeout(timer);
      }
    }).finally(() => {
      inFlight.delete(key);
    });

    inFlight.set(key, promise);
    return promise;
  };

  return { lookup };
}
