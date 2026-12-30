import {
  requireAuth,
  requireMethod,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/authGuard.js';
import {
  createNominatimGeocodeService,
  validateGeocodeCoords,
} from './_lib/reverseGeocodeHelpers.js';

const geocodeService = createNominatimGeocodeService();

function readQueryParam(req: ApiRequest, key: string): string | null {
  if (req.query && key in req.query) {
    const val = req.query[key];
    if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : null;
    return typeof val === 'string' ? val : null;
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get(key);
    } catch {
      return null;
    }
  }
  return null;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireMethod(req, res, ['GET'])) return;

  const caller = await requireAuth(req, res, [
    'superadmin',
    'dispatch',
    'leader',
    'installer',
  ]);
  if (!caller) return;

  const coords = validateGeocodeCoords(readQueryParam(req, 'lat'), readQueryParam(req, 'lng'));
  if (!coords) {
    sendJson(res, 400, {
      error: 'Parameter koordinat lat/lng tidak valid.',
    });
    return;
  }

  const result = await geocodeService.lookup(coords.lat, coords.lng);
  sendJson(res, 200, {
    address: result.address,
    kecamatan: result.kecamatan ?? null,
    cached: result.cached,
    attribution: result.attribution,
  });
}
