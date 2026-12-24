import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  OSM_ATTRIBUTION,
  buildGeocodeCacheKey,
  createNominatimGeocodeService,
  formatNominatimAddress,
  validateGeocodeCoords,
} from '../api/_lib/reverseGeocodeHelpers.ts';
import { buildAttendanceWatermarkLines } from '../src/lib/attendanceWatermark.ts';

async function runTests(): Promise<void> {
  // 1. validateGeocodeCoords
  assert.deepEqual(validateGeocodeCoords('-6.2088', '106.8456'), { lat: -6.2088, lng: 106.8456 });
  assert.deepEqual(validateGeocodeCoords(-6.2, 106.8), { lat: -6.2, lng: 106.8 });
  assert.equal(validateGeocodeCoords(0, 0), null);
  assert.equal(validateGeocodeCoords('0', '0'), null);
  assert.equal(validateGeocodeCoords(91, 106), null);
  assert.equal(validateGeocodeCoords(-6, 181), null);
  assert.equal(validateGeocodeCoords('abc', '106.8'), null);
  assert.equal(validateGeocodeCoords('', ''), null);
  assert.equal(validateGeocodeCoords(null, undefined), null);

  // 2. buildGeocodeCacheKey (4 decimal rounding ~11m)
  assert.equal(buildGeocodeCacheKey(-6.20881, 106.84562), buildGeocodeCacheKey(-6.20884, 106.84564));

  // 3. formatNominatimAddress — concise street, subdistrict, city
  assert.equal(
    formatNominatimAddress({
      address: {
        road: 'Jl. Sudirman',
        house_number: '10',
        suburb: 'Karet Semanggi',
        city: 'Jakarta Selatan',
        state: 'DKI Jakarta',
        country: 'Indonesia',
      } as Record<string, string>,
    }),
    'Jl. Sudirman No. 10, Karet Semanggi, Jakarta Selatan',
  );
  // Dedup when subdistrict equals city
  assert.equal(
    formatNominatimAddress({
      address: {
        road: 'Jl. Thamrin',
        suburb: 'Bandung',
        city: 'Bandung',
      },
    }),
    'Jl. Thamrin, Bandung',
  );
  // Avoid duplicating house_number if already in road
  assert.equal(
    formatNominatimAddress({
      address: {
        road: 'Jl. Merdeka 5',
        house_number: '5',
        village: 'Braga',
        regency: 'Kota Bandung',
      },
    }),
    'Jl. Merdeka 5, Braga, Kota Bandung',
  );
  // Fallback to first 3 segments of display_name
  assert.equal(
    formatNominatimAddress({
      display_name: 'Gedung A, Menteng, Jakarta Pusat, DKI Jakarta, Indonesia',
      address: {},
    }),
    'Gedung A, Menteng, Jakarta Pusat',
  );
  assert.equal(formatNominatimAddress(null), null);
  assert.equal(formatNominatimAddress({}), null);

  // 4. createNominatimGeocodeService — cache, dedup, throttle, failure handling
  const calls: Array<{ url: string; userAgent: string; at: number }> = [];
  const sleeps: number[] = [];
  let fakeNow = 10_000;

  const service = createNominatimGeocodeService({
    minIntervalMs: 1050,
    now: () => fakeNow,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      fakeNow += ms;
    },
    userAgent: 'MoraJaws-Test/1.0',
    fetchImpl: async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        url: String(input),
        userAgent: headers['User-Agent'] ?? '',
        at: fakeNow,
      });
      return new Response(
        JSON.stringify({
          address: {
            road: 'Jl. Gatot Subroto',
            suburb: 'Setiabudi',
            city: 'Jakarta Selatan',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });

  const first = await service.lookup(-6.22, 106.82);
  assert.equal(first.address, 'Jl. Gatot Subroto, Setiabudi, Jakarta Selatan');
  assert.equal(first.cached, false);
  assert.equal(first.attribution, OSM_ATTRIBUTION);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].userAgent, 'MoraJaws-Test/1.0');
  assert.ok(calls[0].url.startsWith('https://nominatim.openstreetmap.org/reverse?'));

  // Cache hit skips upstream call
  const second = await service.lookup(-6.22001, 106.82001);
  assert.equal(second.cached, true);
  assert.equal(second.address, first.address);
  assert.equal(calls.length, 1);

  // In-flight dedup for same coordinate key
  const [d1, d2] = await Promise.all([
    service.lookup(-6.25, 106.85),
    service.lookup(-6.25, 106.85),
  ]);
  assert.equal(d1.address, d2.address);
  assert.equal(calls.length, 2);

  // Throttle enforces >= minIntervalMs between upstream calls
  assert.ok(calls[1].at - calls[0].at >= 1050);
  assert.ok(sleeps.length >= 1);

  // Upstream non-OK returns address: null with attribution
  const failingService = createNominatimGeocodeService({
    minIntervalMs: 0,
    fetchImpl: async () => new Response('rate limited', { status: 429 }),
  });
  const failRes = await failingService.lookup(-6.3, 106.9);
  assert.equal(failRes.address, null);
  assert.equal(failRes.cached, false);
  assert.equal(failRes.attribution, OSM_ATTRIBUTION);

  // 5. buildAttendanceWatermarkLines uses address instead of raw coordinates
  const linesWithAddress = buildAttendanceWatermarkLines({
    mode: 'in',
    staffName: 'Budi',
    address: 'Jl. Sudirman No. 10, Karet Semanggi, Jakarta Selatan',
    accuracyM: 12,
    capturedAtIso: '2026-12-24T01:00:00.000Z',
  });
  assert.equal(linesWithAddress[0], 'ABSEN: MASUK · Budi');
  assert.ok(linesWithAddress[1].includes('±12 m'));
  assert.equal(linesWithAddress[2], 'Lokasi: Jl. Sudirman No. 10, Karet Semanggi, Jakarta Selatan');
  assert.ok(!linesWithAddress.join(' ').includes('-6.2088'));

  const linesFallback = buildAttendanceWatermarkLines({
    mode: 'out',
    staffName: 'Siti',
    address: null,
    accuracyM: null,
    capturedAtIso: '2026-12-24T10:00:00.000Z',
  });
  assert.equal(linesFallback[0], 'ABSEN: PULANG · Siti');
  assert.equal(linesFallback[2], 'Lokasi: Alamat tidak tersedia');

  // 6. isMissingAttendanceColumnError (bundled with stubbed import.meta.env)
  const outFile = path.resolve('tests/.attendance-address.tmp.mjs');
  await build({
    stdin: {
      contents: `export { isMissingAttendanceColumnError } from ${JSON.stringify(path.resolve('src/lib/installerOps.ts'))};`,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outFile,
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = (await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`)) as {
      isMissingAttendanceColumnError: (message: string | null | undefined) => boolean;
    };
    assert.equal(
      mod.isMissingAttendanceColumnError('column attendance.in_address does not exist'),
      true,
    );
    assert.equal(
      mod.isMissingAttendanceColumnError(
        "Could not find the 'out_address' column of 'attendance' in the schema cache",
      ),
      true,
    );
    assert.equal(
      mod.isMissingAttendanceColumnError('new row violates row-level security policy'),
      false,
    );
    assert.equal(mod.isMissingAttendanceColumnError(null), false);
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('attendance-address tests passed');
}

void runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
