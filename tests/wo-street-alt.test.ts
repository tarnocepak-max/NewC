import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { WorkOrderRow } from '../src/types/app';

async function loadWorkOrdersModule() {
  const outDir = path.resolve('.tmp-test-wo-street-alt');
  await fs.mkdir(outDir, { recursive: true });
  const entry = path.join(outDir, 'entry.ts');
  const outFile = path.join(outDir, 'bundle.mjs');

  await fs.writeFile(
    entry,
    `export {
      STREET_ALT_LABEL,
      STREET_ALT_MAX_LENGTH,
      STREET_ALT_PLACEHOLDER,
      buildWorkOrderSummary,
      formatStreetAltDisplay,
      mapWorkOrderRow,
      normalizeStreetAlt,
      updateWorkOrderStreetAlt,
    } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};`,
    'utf8',
  );

  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    define: {
      'import.meta.env': '{}',
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
      'import.meta.env.VITE_SUPABASE_QUOTA_COLUMN': '""',
    },
    logLevel: 'silent',
  });

  const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
  await fs.rm(outDir, { recursive: true, force: true });
  return mod as typeof import('../src/lib/workOrders');
}

function makeWo(overrides: Partial<WorkOrderRow> = {}): WorkOrderRow {
  return {
    id: 'wo-1',
    ticketCode: 'WO20268550507',
    customerId: '5415121',
    customerName: 'Muhammad Daffa Widianto',
    phone1: '628989492815',
    phone2: '',
    phone3: '',
    address: 'PARUNG RW 05 DEPOK - FDT 1',
    streetAlt: '',
    clusterName: '',
    area: 'Depok',
    fdtCode: 'PRNG5-1.326',
    fatCode: 'A09',
    slotTime: '13:01 - 15:00',
    source: 'import',
    serviceType: 'Maintenance complain - All service down (loss merah)',
    contractor: 'Cipta Karya Technology PT',
    installer: '',
    status: 'unassigned',
    scheduledAt: '2026-12-30',
    updatedAt: '2026-12-29T17:22:00.000Z',
    ...overrides,
  };
}

async function run() {
  const {
    STREET_ALT_LABEL,
    STREET_ALT_MAX_LENGTH,
    STREET_ALT_PLACEHOLDER,
    buildWorkOrderSummary,
    formatStreetAltDisplay,
    mapWorkOrderRow,
    normalizeStreetAlt,
    updateWorkOrderStreetAlt,
  } = await loadWorkOrdersModule();

  // Normalisasi dan placeholder untuk WO kosong / spasi saja / legacy null-ish.
  assert.equal(normalizeStreetAlt(''), null);
  assert.equal(normalizeStreetAlt('   \n\t  '), null);
  assert.equal(normalizeStreetAlt(null), null);
  assert.equal(normalizeStreetAlt(undefined), null);
  assert.equal(normalizeStreetAlt('  Seberang masjid\nPagar hitam  '), 'Seberang masjid\nPagar hitam');
  assert.equal(formatStreetAltDisplay(''), STREET_ALT_PLACEHOLDER);
  assert.equal(formatStreetAltDisplay('Masuk gang 3'), 'Masuk gang 3');

  // Mapping baris Supabase memisahkan street dan street_alt (termasuk WO lama tanpa kolom).
  const mappedLegacy = mapWorkOrderRow({ id: 'w1', wo_number: 'WO1', street: 'Jl. Utama 1' });
  assert.equal(mappedLegacy.address, 'Jl. Utama 1');
  assert.equal(mappedLegacy.streetAlt, '');

  const mappedFilled = mapWorkOrderRow({
    id: 'w2',
    wo_number: 'WO2',
    street: 'Jl. Utama 2',
    street_alt: 'Belakang Indomaret',
  });
  assert.equal(mappedFilled.address, 'Jl. Utama 2');
  assert.equal(mappedFilled.streetAlt, 'Belakang Indomaret');

  // Ringkasan WO memisahkan Alamat utama dari Alternatif Address / Patokan.
  const emptySummary = buildWorkOrderSummary(makeWo({ streetAlt: '' }));
  assert.ok(emptySummary.includes('Alamat: PARUNG RW 05 DEPOK - FDT 1'));
  assert.ok(emptySummary.includes(`${STREET_ALT_LABEL}: ${STREET_ALT_PLACEHOLDER}`));

  const filledSummary = buildWorkOrderSummary(
    makeWo({ streetAlt: 'Gedung Melati Lt. 2\nPintu samping kiri' }),
  );
  assert.ok(filledSummary.includes('Alamat: PARUNG RW 05 DEPOK - FDT 1\n'));
  assert.ok(
    filledSummary.includes(`${STREET_ALT_LABEL}: Gedung Melati Lt. 2\nPintu samping kiri`),
  );
  assert.ok(!filledSummary.includes('Alamat: PARUNG RW 05 DEPOK - FDT 1, Gedung Melati'));

  // Validasi input updateWorkOrderStreetAlt menolak ID kosong dan teks melebihi batas.
  const emptyIdRes = await updateWorkOrderStreetAlt('   ', 'Patokan');
  assert.equal(emptyIdRes.ok, false);
  assert.ok(emptyIdRes.error);

  const tooLongRes = await updateWorkOrderStreetAlt('wo-1', 'x'.repeat(STREET_ALT_MAX_LENGTH + 1));
  assert.equal(tooLongRes.ok, false);
  assert.ok(tooLongRes.error?.includes(String(STREET_ALT_MAX_LENGTH)));

  // Saat Supabase belum dikonfigurasi, mengembalikan error eksplisit (bukan sukses palsu).
  const unconfiguredRes = await updateWorkOrderStreetAlt('wo-1', 'Seberang pos');
  assert.equal(unconfiguredRes.ok, false);
  assert.ok(unconfiguredRes.error);

  // Google Maps tidak boleh menggabungkan atau mengganti alamat utama dengan patokan.
  const { buildGoogleMapsUrl } = await import('../src/lib/geo');
  const mapsWithAddr = buildGoogleMapsUrl({
    address: 'Jl. Utama No. 1',
    clusterName: 'Melati',
    area: 'Depok',
    streetAlt: 'Belakang Indomaret',
  } as Parameters<typeof buildGoogleMapsUrl>[0]);
  assert.equal(
    mapsWithAddr,
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Jl. Utama No. 1, Melati, Depok')}`,
  );
  assert.ok(!mapsWithAddr.includes('Indomaret'));

  const mapsWithoutPrimary = buildGoogleMapsUrl({
    address: '',
    clusterName: '',
    area: '',
    streetAlt: 'Dekat pos satpam',
  } as Parameters<typeof buildGoogleMapsUrl>[0]);
  assert.equal(mapsWithoutPrimary, 'https://www.google.com/maps');

  const mapsWithCoords = buildGoogleMapsUrl({
    lat: -6.4,
    lng: 106.8,
    address: 'Jl. Utama No. 1',
  });
  assert.equal(mapsWithCoords, 'https://www.google.com/maps/search/?api=1&query=-6.4,106.8');

  console.log('wo-street-alt OK');
}

void run();
