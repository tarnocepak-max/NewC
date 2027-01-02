import assert from 'node:assert/strict';
import { autoMapColumns, cleanStreetAddress, validateAndTransformRows } from '../src/lib/importWo';

const headers = 'Date|File Name|Date Upload|Date Assign Agent|Date Assign Teknisi|Agent ID|ID Customer|WO Number|Customer Name|Customer Phone|Customer Phone2|Customer Phone3|Contactor Name|Area|Installer Name|Slot Time|Street Name|Street Alternatif|Cluster Name|FDT Code|FAT Code|Ticket Number|Ticket Category|Date Report Agent|Status WO Agent|Reason WO Agent'.split('|');
const picked = (list: string[]) =>
  Object.fromEntries(Object.entries(autoMapColumns(list)).map(([k, i]) => [k, i === null ? null : list[i]]));

assert.deepEqual(picked(headers), {
  appointment_date: 'Date', customer_id: 'ID Customer', wo_number: 'WO Number',
  customer_name: 'Customer Name', phone1: 'Customer Phone', phone2: 'Customer Phone2',
  phone3: 'Customer Phone3', contractor: 'Contactor Name', area: 'Area', slot_time: 'Slot Time',
  street: 'Street Name', street_alt: 'Street Alternatif', cluster_name: 'Cluster Name',
  fdt_code: 'FDT Code', fat_code: 'FAT Code', category: 'Ticket Category',
});

// Kolom wajib hilang: jangan diam-diam memakai kolom riwayat.
const missing = picked(headers.filter((h) => h !== 'Date' && h !== 'Customer Name'));
assert.equal(missing.appointment_date, null);
assert.equal(missing.customer_name, null);

const prd = picked(['WO NO', 'IKR Date', 'Customer No', 'Customer Address', 'Cluster ID']);
assert.equal(prd.wo_number, 'WO NO');
assert.equal(prd.appointment_date, 'IKR Date');
assert.equal(prd.customer_id, 'Customer No');
assert.equal(prd.street, 'Customer Address');
assert.equal(prd.street_alt, null);
assert.equal(prd.fdt_code, 'Cluster ID');
assert.equal(prd.cluster_name, null);

// Seluruh 8 alias wajib dipetakan ke street_alt (tahan kapitalisasi & whitespace) dan terpisah dari street / cluster_name.
for (const patokanHeader of [
  'Alternatif Address / Patokan',
  '  alternatif address / patokan  ',
  'Alternatif Address',
  'Alternative Address',
  'Alamat Alternatif',
  'Alamat Patokan',
  '  ALAMAT   PATOKAN  ',
  'Patokan Lokasi',
  'Street Alt',
  'Street Alternatif',
  'Alternatif Address/Patokan',
  'Alternatif Address / Patokan (opsional)',
]) {
  const mapped = picked(['WO Number', 'Customer Address', patokanHeader, 'Cluster Name']);
  assert.equal(mapped.street, 'Customer Address');
  assert.equal(mapped.street_alt, patokanHeader);
  assert.equal(mapped.cluster_name, 'Cluster Name');
}

// Kasus header duplikat/ambigu: kolom street_alt dan street tetap terpisah, tidak saling menimpa.
const dupMapped = autoMapColumns([
  'WO Number',
  'Street Name',
  'Alternatif Address / Patokan',
  'Alamat Patokan',
  'Cluster Name',
]);
assert.equal(dupMapped.street, 1);
assert.equal(dupMapped.street_alt, 2);
assert.equal(dupMapped.cluster_name, 4);

// Pembersihan alamat ganda pada Street Name saat import.
const exactFirst = 'Jl. Melati No. 10, RT 01 RW 02, Kel. Sukamaju, Kec. Cilodong, Depok, Kode Pos 16415';
assert.equal(cleanStreetAddress(`${exactFirst} ${exactFirst}`), exactFirst);
assert.equal(cleanStreetAddress(`Perumahan Indah, ${exactFirst}, ${exactFirst}`), `Perumahan Indah, ${exactFirst}`);

const unitVariantFirst = 'Jl. Melati No. 10, RT. - RW. - Unit -, Kel. Sukamaju, Kec. Cilodong, Depok, Kode Pos 16415';
const unitVariantRepeat = 'Jl. Melati No. 10 RT - RW - Kel. Sukamaju Kec. Cilodong Depok Kode Pos 16415';
assert.equal(cleanStreetAddress(`${unitVariantFirst} ${unitVariantRepeat}`), unitVariantFirst);
assert.equal(cleanStreetAddress(`${unitVariantRepeat} ${unitVariantFirst}`), unitVariantRepeat);

const differentRest = `${unitVariantFirst}, Blok B samping pos satpam`;
assert.equal(cleanStreetAddress(differentRest), differentRest);

const differentAddrAfterPostal = `${exactFirst}, Jl. Mawar No. 20, Kode Pos 16415`;
assert.equal(cleanStreetAddress(differentAddrAfterPostal), differentAddrAfterPostal);

const singlePostal = 'Jl. Melati No. 10, RT. - RW. - Unit -, Kel. Sukamaju, Depok, Kode Pos 16415';
assert.equal(cleanStreetAddress(singlePostal), singlePostal);
assert.equal(cleanStreetAddress(`${singlePostal}.`), `${singlePostal}.`);
assert.equal(cleanStreetAddress('Jl. A, Kode Pos 16415 15'), 'Jl. A, Kode Pos 16415 15');

// Pastikan validateAndTransformRows membersihkan street saja, tanpa mengubah street_alt dan cluster_name.
const streetAltVal = `${exactFirst} ${exactFirst}`;
const clusterVal = 'Cluster Melati Kode Pos 16415 Kode Pos 16415';
const importCols = autoMapColumns(['Date', 'WO Number', 'Customer Name', 'Street Name', 'Street Alternatif', 'Cluster Name']);
const [transformed] = validateAndTransformRows(
  [['2026-12-30', 'WO123', 'Budi', `  ${unitVariantFirst}, ${unitVariantRepeat}  `, streetAltVal, clusterVal]],
  importCols,
);
assert.equal(transformed.payload.street, unitVariantFirst);
assert.equal(transformed.payload.street_alt, streetAltVal);
assert.equal(transformed.payload.cluster_name, clusterVal);

console.log('import-reference-columns OK');
