import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  OSM_ATTRIBUTION,
  createNominatimGeocodeService,
  extractNominatimKecamatan,
  formatNominatimAddress,
} from '../api/_lib/reverseGeocodeHelpers.ts';
import { WATERMARK_ADDRESS_UNAVAILABLE } from '../src/lib/attendanceWatermark.ts';
import type { GeoFix } from '../src/types/app.ts';

interface WatermarkModule {
  WATERMARK_VALUE_UNAVAILABLE: string;
  WATERMARK_REGION_LOADING_LABEL: string;
  getReverseGeocodeKey: (lat: number, lng: number) => string;
  getCachedReverseGeocodeDetails: (
    lat: number,
    lng: number,
  ) => { address: string | null; kecamatan: string | null } | undefined;
  fetchReverseGeocodeDetails: (
    lat: number,
    lng: number,
  ) => Promise<{ address: string | null; kecamatan: string | null }>;
  WatermarkCameraModal: React.ComponentType<Record<string, unknown>>;
  buildPhotoWatermarkLines: (params: {
    headerPrefix?: string;
    woNumber: string;
    customerId?: string | null;
    installerName?: string;
    capturedAtIso: string;
    gpsFix: GeoFix | null;
    kecamatan?: string | null;
    address?: string | null;
  }) => string[];
  resolveWatermarkRegionForFix: (
    fix: GeoFix | null | undefined,
    regionState: { coordKey: string; address: string | null; kecamatan: string | null; loading: boolean } | null | undefined,
    lookupCache?: (lat: number, lng: number) => { address: string | null; kecamatan: string | null } | undefined,
  ) => { address: string | null; kecamatan: string | null };
  resolvePreviewWatermarkRegion: (
    fix: GeoFix | null | undefined,
    regionState: { coordKey: string; address: string | null; kecamatan: string | null; loading: boolean } | null | undefined,
    lookupCache?: (lat: number, lng: number) => { address: string | null; kecamatan: string | null } | undefined,
  ) => { kecamatan: string; address: string; searching: boolean };
  wrapWatermarkTextLine: (
    text: string,
    maxWidth: number,
    measureWidth: (value: string) => number,
  ) => string[];
}

async function runTests(): Promise<void> {
  // 1. extractNominatimKecamatan — strict parsing without guessing from suburb/village
  assert.equal(
    extractNominatimKecamatan({
      address: { suburb: 'Senayan', city_district: 'Kebayoran Baru', city: 'Jakarta Selatan' },
    }),
    'Kebayoran Baru',
  );
  assert.equal(
    extractNominatimKecamatan({
      address: { city_district: 'Kecamatan Menteng', city: 'Jakarta Pusat' },
    }),
    'Menteng',
  );
  assert.equal(
    extractNominatimKecamatan({
      address: { city_district: 'Kec. Setiabudi' },
    }),
    'Setiabudi',
  );
  assert.equal(
    extractNominatimKecamatan({
      address: { city_district: 'Kecamatan' },
    }),
    null,
  );
  assert.equal(
    extractNominatimKecamatan({
      address: { municipality: 'Kecamatan Cibinong', county: 'Kabupaten Bogor' },
    }),
    'Cibinong',
  );
  assert.equal(
    extractNominatimKecamatan({
      address: { county: 'Kec. Cikarang Barat' },
    }),
    'Cikarang Barat',
  );
  assert.equal(
    extractNominatimKecamatan({
      display_name: 'Jl. Thamrin, Kecamatan Tanah Abang, Jakarta Pusat, Indonesia',
      address: { suburb: 'Kebon Melati', city: 'Jakarta Pusat' },
    }),
    'Tanah Abang',
  );
  // MUST NOT guess kecamatan from suburb, village, quarter, neighbourhood, town, city, regency, county
  assert.equal(
    extractNominatimKecamatan({
      address: {
        suburb: 'Karet Semanggi',
        village: 'Braga',
        quarter: 'Dago',
        neighbourhood: 'RW 05',
        town: 'Lembang',
        city: 'Bandung',
        regency: 'Kabupaten Bandung',
        county: 'Kabupaten Bandung',
        municipality: 'Kota Bandung',
      },
    }),
    null,
  );
  assert.equal(extractNominatimKecamatan(null), null);
  assert.equal(extractNominatimKecamatan(undefined), null);
  assert.equal(extractNominatimKecamatan({}), null);

  // 2. createNominatimGeocodeService — additive kecamatan field & cache parity
  let calls = 0;
  const service = createNominatimGeocodeService({
    minIntervalMs: 0,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            address: {
              road: 'Jl. Sudirman',
              suburb: 'Karet Semanggi',
              city_district: 'Kecamatan Setiabudi',
              city: 'Jakarta Selatan',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (calls === 2) {
        return new Response(
          JSON.stringify({
            address: {
              road: 'Jl. Desa',
              village: 'Cibeureum',
              county: 'Kabupaten Bogor',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('rate limit', { status: 429 });
    },
  });

  const hit1 = await service.lookup(-6.21, 106.82);
  assert.equal(hit1.address, 'Jl. Sudirman, Karet Semanggi, Jakarta Selatan');
  assert.equal(hit1.kecamatan, 'Setiabudi');
  assert.equal(hit1.cached, false);
  assert.equal(hit1.attribution, OSM_ATTRIBUTION);

  const hit1Cached = await service.lookup(-6.21001, 106.82001);
  assert.equal(hit1Cached.cached, true);
  assert.equal(hit1Cached.address, hit1.address);
  assert.equal(hit1Cached.kecamatan, 'Setiabudi');
  assert.equal(calls, 1);

  const uncertain = await service.lookup(-6.65, 106.92);
  assert.equal(
    uncertain.address,
    formatNominatimAddress({
      address: { road: 'Jl. Desa', village: 'Cibeureum', county: 'Kabupaten Bogor' },
    }),
  );
  assert.equal(uncertain.kecamatan, null);

  const failed = await service.lookup(-6.75, 107.02);
  assert.equal(failed.address, null);
  assert.equal(failed.kecamatan, null);

  // 3. Bundle WatermarkCameraModal & reverseGeocode helpers to test line builder, offline cache, preview labels, jitter, and SSR
  const outFile = path.resolve('tests/.own01-watermark.tmp.mjs');
  const supabasePath = path.resolve('src/lib/supabase.ts');
  await build({
    stdin: {
      contents: `
        export {
          fetchReverseGeocodeDetails,
          getCachedReverseGeocodeDetails,
          getReverseGeocodeKey,
        } from ${JSON.stringify(path.resolve('src/lib/reverseGeocode.ts'))};
        export {
          WATERMARK_REGION_LOADING_LABEL,
          WATERMARK_VALUE_UNAVAILABLE,
          WatermarkCameraModal,
          buildPhotoWatermarkLines,
          resolvePreviewWatermarkRegion,
          resolveWatermarkRegionForFix,
          wrapWatermarkTextLine,
        } from ${JSON.stringify(path.resolve('src/components/installer/WatermarkCameraModal.tsx'))};
      `,
      resolveDir: path.resolve('.'),
      loader: 'tsx',
    },
    plugins: [
      {
        name: 'stub-supabase',
        setup(buildCtx) {
          buildCtx.onLoad({ filter: /.*/ }, (args) => {
            if (path.resolve(args.path) !== supabasePath) return null;
            return {
              contents: `
                export const isSupabaseConfigured = true;
                export function getSupabaseClient() {
                  return {
                    auth: {
                      async getSession() {
                        return { data: { session: { access_token: 'test-token' } } };
                      },
                    },
                  };
                }
              `,
              loader: 'js',
            };
          });
        },
      },
    ],
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    outfile: outFile,
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = (await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`)) as WatermarkModule;
    const fixA: GeoFix = {
      lat: -6.21,
      lng: 106.82,
      accuracyM: 9,
      capturedAtIso: '2026-12-29T08:00:00.000Z',
    };
    const fixB: GeoFix = {
      lat: -6.91,
      lng: 107.61,
      accuracyM: 15,
      capturedAtIso: '2026-12-29T08:05:00.000Z',
    };

    // 3a. buildPhotoWatermarkLines — full WO data + GPS region
    const fullLines = mod.buildPhotoWatermarkLines({
      headerPrefix: 'WO',
      woNumber: 'WO-2026-1234',
      customerId: 'CUST-8877',
      installerName: 'Budi',
      capturedAtIso: '2026-12-29T08:00:00.000Z',
      gpsFix: fixA,
      kecamatan: 'Setiabudi',
      address: 'Jl. Sudirman No. 10, Karet Semanggi, Jakarta Selatan',
    });
    assert.deepEqual(fullLines, [
      'WO: WO-2026-1234 · Budi',
      'Customer ID: CUST-8877',
      fullLines[2],
      'GPS: -6.210000, 106.820000 · Akurasi: ±9 m',
      'Kecamatan: Setiabudi',
      'Daerah: Jl. Sudirman No. 10, Karet Semanggi, Jakarta Selatan',
    ]);
    assert.ok(fullLines[2].startsWith('Waktu: '));

    // 3b. buildPhotoWatermarkLines — omitted customerId (ChatCameraModal)
    const chatLines = mod.buildPhotoWatermarkLines({
      headerPrefix: 'WO',
      woNumber: 'WO-2026-1234',
      installerName: 'Budi',
      capturedAtIso: '2026-12-29T08:00:00.000Z',
      gpsFix: fixA,
      kecamatan: null,
      address: null,
    });
    assert.equal(chatLines.some((l) => l.startsWith('Customer ID:')), false);
    assert.ok(chatLines.includes(`Kecamatan: ${mod.WATERMARK_VALUE_UNAVAILABLE}`));
    assert.ok(chatLines.includes(`Daerah: ${WATERMARK_ADDRESS_UNAVAILABLE}`));

    // 3c. buildPhotoWatermarkLines — empty customerId & null GPS
    const emptyCustLines = mod.buildPhotoWatermarkLines({
      woNumber: 'WO-2026-0001',
      customerId: '   ',
      installerName: 'Siti',
      capturedAtIso: '2026-12-29T08:00:00.000Z',
      gpsFix: null,
      kecamatan: undefined,
      address: undefined,
    });
    assert.ok(emptyCustLines.includes('Customer ID: tidak tersedia'));
    assert.ok(emptyCustLines.includes('GPS: GPS tidak tersedia · Akurasi: —'));
    assert.ok(emptyCustLines.includes('Kecamatan: tidak tersedia'));
    assert.ok(emptyCustLines.includes(`Daerah: ${WATERMARK_ADDRESS_UNAVAILABLE}`));

    // 3d. resolveWatermarkRegionForFix — never reuse stale address from old GPS coord
    const stateA = {
      coordKey: mod.getReverseGeocodeKey(fixA.lat, fixA.lng),
      address: 'Jl. Lama, Jakarta Selatan',
      kecamatan: 'Setiabudi',
      loading: false,
    };
    assert.deepEqual(mod.resolveWatermarkRegionForFix(fixA, stateA), {
      address: 'Jl. Lama, Jakarta Selatan',
      kecamatan: 'Setiabudi',
    });
    assert.deepEqual(mod.resolveWatermarkRegionForFix(fixB, stateA), {
      address: null,
      kecamatan: null,
    });
    assert.deepEqual(mod.resolveWatermarkRegionForFix(null, stateA), {
      address: null,
      kecamatan: null,
    });
    assert.deepEqual(
      mod.resolveWatermarkRegionForFix(
        { ...fixA, lat: 0, lng: 0 },
        stateA,
      ),
      { address: null, kecamatan: null },
    );
    // Uses cache only when cache matches the NEW coord key
    assert.deepEqual(
      mod.resolveWatermarkRegionForFix(fixB, stateA, (lat, lng) =>
        lat === fixB.lat && lng === fixB.lng
          ? { address: 'Jl. Baru, Bandung', kecamatan: 'Coblong' }
          : undefined,
      ),
      { address: 'Jl. Baru, Bandung', kecamatan: 'Coblong' },
    );

    // 3e. wrapWatermarkTextLine — wraps long addresses without dropping text
    const monoMeasure = (s: string) => s.length * 10;
    const longAddress =
      'Daerah: Jl. Jenderal Sudirman Kavling 52-53, Karet Semanggi, Kecamatan Setiabudi, Jakarta Selatan';
    const wrapped = mod.wrapWatermarkTextLine(longAddress, 260, monoMeasure);
    assert.ok(wrapped.length >= 3);
    assert.ok(wrapped.every((line) => monoMeasure(line) <= 260));
    assert.equal(wrapped.join(' '), longAddress);

    // Single overlong unbroken token is split across lines rather than overflowing
    const unbroken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const wrappedUnbroken = mod.wrapWatermarkTextLine(unbroken, 100, monoMeasure);
    assert.ok(wrappedUnbroken.length === 4);
    assert.ok(wrappedUnbroken.every((line) => monoMeasure(line) <= 100));
    assert.equal(wrappedUnbroken.join(''), unbroken);

    // 3f. SSR smoke checks — InstallerWoFlow usage (with customerId) vs ChatCameraModal usage (without)
    const woHtml = renderToStaticMarkup(
      React.createElement(mod.WatermarkCameraModal, {
        open: true,
        title: 'Check-In Foto Rumah',
        woNumber: 'WO-2026-0100',
        customerId: 'CUST-456',
        installerName: 'Budi Teknisi',
        requireGps: true,
        onCapture: () => {},
        onClose: () => {},
      }),
    );
    assert.equal(woHtml.includes('Customer ID: CUST-456'), true);
    assert.equal(woHtml.includes('Kecamatan: tidak tersedia'), true);
    assert.equal(woHtml.includes(`Daerah: ${WATERMARK_ADDRESS_UNAVAILABLE}`), true);

    const chatHtml = renderToStaticMarkup(
      React.createElement(mod.WatermarkCameraModal, {
        open: true,
        title: 'Foto Kamera LiveChat',
        headerPrefix: 'WO',
        woNumber: 'WO-2026-0100',
        installerName: 'Budi Teknisi',
        requireGps: true,
        onCapture: () => {},
        onClose: () => {},
      }),
    );
    assert.equal(chatHtml.includes('Customer ID:'), false);
    assert.equal(chatHtml.includes('Kecamatan: tidak tersedia'), true);
    assert.equal(chatHtml.includes(`Daerah: ${WATERMARK_ADDRESS_UNAVAILABLE}`), true);

    // 4. Offline empty result must NOT be cached, so lookup retries when back online
    const origNavDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origFetch = globalThis.fetch;
    const setOnline = (online: boolean) => {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { onLine: online },
      });
    };

    try {
      let clientFetchCount = 0;
      const requestedUrls: string[] = [];
      globalThis.fetch = async (input) => {
        clientFetchCount += 1;
        requestedUrls.push(String(input));
        return new Response(
          JSON.stringify({
            address: 'Jl. Asia Afrika, Gelora, Jakarta Pusat',
            kecamatan: 'Tanah Abang',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      };

      setOnline(false);
      const offlineRes = await mod.fetchReverseGeocodeDetails(-6.23, 106.83);
      assert.deepEqual(offlineRes, { address: null, kecamatan: null });
      assert.equal(clientFetchCount, 0);
      assert.equal(
        mod.getCachedReverseGeocodeDetails(-6.23, 106.83),
        undefined,
        'offline empty result must not be stored in client cache',
      );

      setOnline(true);
      const onlineRes = await mod.fetchReverseGeocodeDetails(-6.23, 106.83);
      assert.equal(clientFetchCount, 1);
      assert.deepEqual(onlineRes, {
        address: 'Jl. Asia Afrika, Gelora, Jakarta Pusat',
        kecamatan: 'Tanah Abang',
      });
      assert.deepEqual(mod.getCachedReverseGeocodeDetails(-6.23, 106.83), onlineRes);

      // 5. Preview distinguishes "Mencari wilayah…" from "Alamat tidak tersedia", shutter stays active, temp status never stamped
      assert.equal(mod.WATERMARK_REGION_LOADING_LABEL, 'Mencari wilayah…');
      assert.deepEqual(mod.resolvePreviewWatermarkRegion(null, null), {
        kecamatan: 'tidak tersedia',
        address: WATERMARK_ADDRESS_UNAVAILABLE,
        searching: false,
      });

      const searchingState = {
        coordKey: mod.getReverseGeocodeKey(fixA.lat, fixA.lng),
        address: null,
        kecamatan: null,
        loading: true,
      };
      assert.deepEqual(mod.resolvePreviewWatermarkRegion(fixA, searchingState), {
        kecamatan: 'Mencari wilayah…',
        address: 'Mencari wilayah…',
        searching: true,
      });

      // Right after GPS moves to an uncached cell (before useEffect runs), preview shows "Mencari wilayah…" instead of flashing unavailable
      assert.deepEqual(
        mod.resolvePreviewWatermarkRegion(fixB, searchingState, () => undefined),
        {
          kecamatan: 'Mencari wilayah…',
          address: 'Mencari wilayah…',
          searching: true,
        },
      );

      const resolvedEmptyState = {
        coordKey: mod.getReverseGeocodeKey(fixA.lat, fixA.lng),
        address: null,
        kecamatan: null,
        loading: false,
      };
      assert.deepEqual(mod.resolvePreviewWatermarkRegion(fixA, resolvedEmptyState), {
        kecamatan: 'tidak tersedia',
        address: WATERMARK_ADDRESS_UNAVAILABLE,
        searching: false,
      });

      const resolvedDataState = {
        coordKey: mod.getReverseGeocodeKey(fixA.lat, fixA.lng),
        address: 'Jl. Sudirman, Jakarta Selatan',
        kecamatan: 'Setiabudi',
        loading: false,
      };
      assert.deepEqual(mod.resolvePreviewWatermarkRegion(fixA, resolvedDataState), {
        kecamatan: 'Setiabudi',
        address: 'Jl. Sudirman, Jakarta Selatan',
        searching: false,
      });

      // Stamped watermark while searching never includes "Mencari wilayah…"
      const stampedWhileSearching = mod.buildPhotoWatermarkLines({
        woNumber: 'WO-2026-0100',
        installerName: 'Budi',
        capturedAtIso: '2026-12-29T08:00:00.000Z',
        gpsFix: fixA,
        ...mod.resolveWatermarkRegionForFix(fixA, searchingState),
      });
      assert.equal(stampedWhileSearching.join('\n').includes('Mencari wilayah…'), false);
      assert.ok(stampedWhileSearching.includes('Kecamatan: tidak tersedia'));
      assert.ok(stampedWhileSearching.includes(`Daerah: ${WATERMARK_ADDRESS_UNAVAILABLE}`));

      // Static wiring: shutter is NOT gated by region loading & handleShutter never uses preview label
      const modalSrc = await fs.readFile('src/components/installer/WatermarkCameraModal.tsx', 'utf8');
      assert.ok(modalSrc.includes('disabled={!cameraReady || (requireGps && !gpsFix)}'));
      const shutterStart = modalSrc.indexOf('const handleShutter = () => {');
      const shutterEnd = modalSrc.indexOf('const handleRetake = () => {');
      assert.ok(shutterStart > -1 && shutterEnd > shutterStart);
      const shutterBody = modalSrc.slice(shutterStart, shutterEnd);
      assert.equal(shutterBody.includes('resolvePreviewWatermarkRegion'), false);
      assert.equal(shutterBody.includes('WATERMARK_REGION_LOADING_LABEL'), false);
      assert.equal(shutterBody.includes('Mencari wilayah'), false);

      // 6. GPS jitter vs 4-decimal cache key
      // 6a. Intra-bucket jitter hits same key (1 server fetch)
      let jitterServerCalls = 0;
      const serverTimestamps: number[] = [];
      let fakeNow = 1_000;
      const jitterService = createNominatimGeocodeService({
        minIntervalMs: 1050,
        now: () => fakeNow,
        sleep: async (ms: number) => {
          fakeNow += ms;
        },
        fetchImpl: async () => {
          jitterServerCalls += 1;
          serverTimestamps.push(fakeNow);
          return new Response(
            JSON.stringify({
              address: {
                road: `Jl. Uji ${jitterServerCalls}`,
                city_district: `Kecamatan Uji ${jitterServerCalls}`,
                city: 'Jakarta Selatan',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      });
      const sameBucketA = mod.getReverseGeocodeKey(-6.21001, 106.82001);
      const sameBucketB = mod.getReverseGeocodeKey(-6.21004, 106.82004);
      assert.equal(sameBucketA, sameBucketB);
      const intra1 = await jitterService.lookup(-6.21001, 106.82001);
      const intra2 = await jitterService.lookup(-6.21004, 106.82004);
      assert.equal(jitterServerCalls, 1);
      assert.equal(intra2.cached, true);
      assert.equal(intra2.address, intra1.address);

      // 6b. Crossing a 4-decimal boundary (~2.2 m: -6.21004 -> -6.21006) creates a different key and triggers a new throttled lookup
      const crossKeyA = mod.getReverseGeocodeKey(-6.21004, 106.82004);
      const crossKeyB = mod.getReverseGeocodeKey(-6.21006, 106.82004);
      assert.notEqual(crossKeyA, crossKeyB);
      const cross1 = await jitterService.lookup(-6.21004, 106.82004);
      const cross2 = await jitterService.lookup(-6.21006, 106.82004);
      assert.equal(cross1.cached, true); // -6.21004 shares key with intra1
      assert.equal(cross2.cached, false);
      assert.equal(jitterServerCalls, 2);
      assert.ok(serverTimestamps[1] - serverTimestamps[0] >= 1050);

      // 6c. Simulate WatermarkCameraModal coordinator with deferred client fetch:
      // 2-cell ping-pong discards A's UI update when B becomes active, but A is still cached for when GPS returns to A.
      const deferred = new Map<string, { resolve: (r: Response) => void }>();
      let pingPongFetches = 0;
      globalThis.fetch = (input) => {
        const url = String(input);
        pingPongFetches += 1;
        return new Promise<Response>((resolve) => {
          deferred.set(url, { resolve });
        });
      };

      let regionCoordKeyRef: string | null = null;
      let uiState: { coordKey: string; address: string | null; kecamatan: string | null; loading: boolean } | null = null;
      const applyGpsFix = (lat: number, lng: number) => {
        const key = mod.getReverseGeocodeKey(lat, lng);
        if (regionCoordKeyRef === key) return;
        regionCoordKeyRef = key;
        const cached = mod.getCachedReverseGeocodeDetails(lat, lng);
        if (cached !== undefined) {
          uiState = { coordKey: key, address: cached.address, kecamatan: cached.kecamatan, loading: false };
          return;
        }
        uiState = { coordKey: key, address: null, kecamatan: null, loading: true };
        void mod.fetchReverseGeocodeDetails(lat, lng).then((details) => {
          if (regionCoordKeyRef !== key) return;
          uiState = { coordKey: key, address: details.address, kecamatan: details.kecamatan, loading: false };
        });
      };

      // Cell A (-6.4100,106.4100) starts lookup; before it returns, GPS jitters ~2.2 m into cell B (-6.4101,106.4100)
      applyGpsFix(-6.41004, 106.41004);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(pingPongFetches, 1);
      assert.equal(uiState?.loading, true);

      applyGpsFix(-6.41006, 106.41004);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(pingPongFetches, 2);
      assert.equal(uiState?.coordKey, '-6.4101,106.4100');
      assert.equal(uiState?.loading, true);

      // Cell A finishes while GPS is on cell B -> UI discards A (never shows A's address for B), but clientCache now stores A
      const urlA = [...deferred.keys()].find((u) => u.includes('-6.41004'))!;
      deferred.get(urlA)!.resolve(
        new Response(JSON.stringify({ address: 'Jl. Sel A', kecamatan: 'Kec A' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(uiState?.coordKey, '-6.4101,106.4100');
      assert.equal(uiState?.address, null, 'UI must not show cell A address while on cell B');
      assert.equal(uiState?.loading, true);

      // GPS returns to cell A -> immediate cache hit without a 3rd HTTP request
      applyGpsFix(-6.41004, 106.41004);
      assert.equal(pingPongFetches, 2);
      assert.equal(uiState?.coordKey, '-6.4100,106.4100');
      assert.equal(uiState?.address, 'Jl. Sel A');
      assert.equal(uiState?.loading, false);

      // 6d. Continuous drift across new uncached cells (C -> D -> E) never displays region while moving
      const driftCoords: Array<[number, number]> = [
        [-6.51004, 106.51004], // -6.5100,106.5100
        [-6.51016, 106.51004], // -6.5102,106.5100
        [-6.51026, 106.51004], // -6.5103,106.5100
      ];
      for (const [lat, lng] of driftCoords) {
        applyGpsFix(lat, lng);
        await Promise.resolve();
        await Promise.resolve();
      }
      // Even when the first two drift responses arrive late, UI stays loading on the newest cell E
      for (const latStr of ['-6.51004', '-6.51016']) {
        const matchUrl = [...deferred.keys()].find((u) => u.includes(latStr));
        assert.ok(matchUrl);
        deferred.get(matchUrl!)!.resolve(
          new Response(JSON.stringify({ address: `Jl. ${latStr}`, kecamatan: 'Kec Drift' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(uiState?.coordKey, '-6.5103,106.5100');
      assert.equal(uiState?.address, null);
      assert.equal(uiState?.loading, true);
      assert.equal(pingPongFetches, 5); // A, B, C, D, E

      // Resolve remaining deferred fetches so no dangling promises remain
      for (const [url, entry] of deferred.entries()) {
        if (url.includes('-6.41006') || url.includes('-6.51026')) {
          entry.resolve(
            new Response(JSON.stringify({ address: 'Jl. Akhir', kecamatan: 'Kec Akhir' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
      }
      await new Promise((r) => setTimeout(r, 10));
    } finally {
      globalThis.fetch = origFetch;
      if (origNavDescriptor) {
        Object.defineProperty(globalThis, 'navigator', origNavDescriptor);
      } else {
        delete (globalThis as { navigator?: unknown }).navigator;
      }
    }
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('own01-watermark tests passed');
}

void runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
