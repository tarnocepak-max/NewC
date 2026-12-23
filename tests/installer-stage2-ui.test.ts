import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CheckinEntry } from '../src/components/installer/detail/WoCheckinCard.js';
import type { InstallerWoDraft } from '../src/types/app.js';

interface Stage2ComponentsModule {
  EvidenceLightboxModal: React.ComponentType<Record<string, unknown>>;
  WoEvidenceSection: React.ComponentType<Record<string, unknown>>;
  WoTechnicalSection: React.ComponentType<Record<string, unknown>>;
  WoCheckoutResultSection: React.ComponentType<Record<string, unknown>>;
}

async function withStage2Components<T>(fn: (mods: Stage2ComponentsModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.stage2-components.tmp.mjs');
  const virtualEntry = `
    export { EvidenceLightboxModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/EvidenceLightboxModal.tsx'))};
    export { WoEvidenceSection } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoEvidenceSection.tsx'))};
    export { WoTechnicalSection } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoTechnicalSection.tsx'))};
    export { WoCheckoutResultSection } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoCheckoutResultSection.tsx'))};
  `;
  await build({
    stdin: {
      contents: virtualEntry,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: {
      'import.meta.env': '{}',
    },
  });
  try {
    const mods = (await import(pathToFileURL(outFile).href)) as Stage2ComponentsModule;
    return await fn(mods);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function makeDraft(overrides: Partial<InstallerWoDraft> = {}): InstallerWoDraft {
  return {
    woId: 'wo-1',
    step: 'detail',
    snOnt: '',
    opmDbm: '',
    actionTaken: '',
    materials: '',
    result: '',
    reasonId: '',
    rescheduleDate: '',
    note: '',
    speedtestDownload: '',
    speedtestUpload: '',
    speedtestPing: '',
    signatureBlob: null,
    signatureUpdatedAt: null,
    updatedAt: '2026-12-23T02:00:00.000Z',
    ...overrides,
  };
}

function makeRemoteEntry(
  id: string,
  slot: string,
  storagePath: string,
  meta: Record<string, unknown> = {},
): CheckinEntry {
  return {
    source: 'remote',
    record: {
      id,
      woId: 'wo-1',
      kind: 'evidence',
      slot,
      storagePath,
      lat: -6.2,
      lng: 106.8,
      accuracyM: 6,
      meta: {
        captured_at_iso: '2026-12-23T02:10:00.000Z',
        installer_name: 'Budi Teknisi',
        ...meta,
      },
      createdAt: '2026-12-23T02:10:00.000Z',
    },
  };
}

function extractButtonOpeningTag(html: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(
    new RegExp(
      `<button\\b[^>]*>(?:(?!<\\/button>)[\\s\\S])*?${escaped}(?:(?!<\\/button>)[\\s\\S])*?<\\/button>`,
    ),
  );
  assert.ok(match, `Tombol "${label}" tidak ditemukan`);
  const openTag = match[0].match(/^<button\b[^>]*>/);
  assert.ok(openTag, `Tag pembuka tombol "${label}" tidak valid`);
  return openTag[0];
}

function hasDisabledAttribute(buttonOpenTag: string): boolean {
  const withoutClass = buttonOpenTag.replace(/\sclass="[^"]*"/g, '');
  return /\bdisabled(?:\s*=\s*"[^"]*"|\s|>|$)/.test(withoutClass);
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

function runCase(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

async function main(): Promise<void> {
  await withStage2Components(
    ({ EvidenceLightboxModal, WoEvidenceSection, WoTechnicalSection, WoCheckoutResultSection }) => {
      runCase(
        'WoEvidenceSection merender matriks 8 slot bukti, strip 3 wajib, progressbar, dan input speedtest',
        () => {
          const slotMap = new Map<string, CheckinEntry[]>([
            [
              'fat_pole',
              [
                makeRemoteEntry('e1', 'fat_pole', 'wo-1/fat_pole_1.jpg'),
                makeRemoteEntry('e2', 'fat_pole', 'wo-1/fat_pole_2.jpg'),
              ],
            ],
          ]);
          const html = renderToStaticMarkup(
            React.createElement(WoEvidenceSection, {
              slotItemsMap: slotMap,
              hasCheckin: true,
              mandatoryFilled: 2,
              mandatoryTotal: 3,
              totalFilled: 2,
              totalSlots: 9,
              draft: makeDraft({ speedtestDownload: '100', speedtestUpload: '50', speedtestPing: '4' }),
              locked: false,
              onUpdateDraft: () => {},
              onOpenCamera: () => {},
              onScrollToCheckin: () => {},
            }),
          );

          for (const label of [
            'FAT Pole',
            'Redaman FAT',
            'Port FAT',
            'Instalasi Pelanggan',
            'Barcode SN',
            'OPM Rumah',
            'Speedtest',
            'Foto Kendala',
          ]) {
            assert.equal(html.includes(label), true, `Label slot "${label}" tidak ditemukan`);
          }
          assert.equal(html.includes('role="progressbar"'), true);
          assert.equal(html.includes('Check-In Rumah'), true);
          assert.equal(html.includes('2/3 Wajib'), true);
          assert.equal(html.includes('Download'), true);
          assert.equal(html.includes('Upload'), true);
          assert.equal(html.includes('Ping'), true);
          assert.equal(html.includes('aria-label="Lihat foto FAT Pole ke-2"'), true);
        },
      );

      runCase(
        'EvidenceLightboxModal merender navigasi galeri, tombol zoom, GPS/Maps, installer, dan speedtest',
        () => {
          const entries: CheckinEntry[] = [
            makeRemoteEntry('e1', 'speedtest', 'wo-1/speed_1.jpg', {
              speedtest: { download_mbps: 102.5, upload_mbps: 51.2, ping_ms: 5 },
            }),
            makeRemoteEntry('e2', 'speedtest', 'wo-1/speed_2.jpg'),
          ];
          const html = renderToStaticMarkup(
            React.createElement(EvidenceLightboxModal, {
              open: true,
              label: 'Speedtest',
              entries,
              initialIndex: 0,
              onClose: () => {},
            }),
          );

          assert.equal(html.includes('1 / 2'), true);
          assert.equal(html.includes('aria-label="Foto sebelumnya"'), true);
          assert.equal(html.includes('aria-label="Foto berikutnya"'), true);
          assert.equal(html.includes('aria-label="Perbesar foto"'), true);
          assert.equal(html.includes('Budi Teknisi'), true);
          assert.equal(html.includes('Buka Maps'), true);
          assert.equal(html.includes('DL 102.5 Mbps'), true);
          assert.equal(html.includes('UL 51.2 Mbps'), true);
          assert.equal(html.includes('Ping 5 ms'), true);
        },
      );

      runCase(
        'WoTechnicalSection merender field teknis dan status draft tanpa indikator batas dBm atau preset',
        () => {
          const html = renderToStaticMarkup(
            React.createElement(WoTechnicalSection, {
              draft: makeDraft({
                snOnt: 'ZTEGC123456',
                opmDbm: '-18.5',
                actionTaken: 'Tarik dropcore baru',
                materials: 'Dropcore 100m',
              }),
              locked: false,
              draftSavedAt: '2026-12-23T02:10:00.000Z',
              onUpdateDraft: () => {},
              onOpenScanner: () => {},
            }),
          );

          assert.equal(html.includes('SN / MAC ONT'), true);
          assert.equal(html.includes('Redaman OPM'), true);
          assert.equal(html.includes('Sinyal optik ideal (-14 s/d -25 dBm)'), false);
          assert.equal(html.includes('+ Splicing ulang'), false);
          assert.equal(html.includes('+ 2x fast connector'), false);
          assert.equal(html.includes('4/4 terisi'), true);
          assert.equal(html.includes('Draft tersimpan ·'), true);
          assert.equal(html.includes('Tarik dropcore baru'), true);
        },
      );

      runCase(
        'WoCheckoutResultSection: tombol Simpan Draft tetap aktif walau validasi belum lengkap',
        () => {
          const html = renderToStaticMarkup(
            React.createElement(WoCheckoutResultSection, {
              draft: makeDraft(),
              hasCheckin: true,
              checkinStartIso: '2026-12-23T01:00:00.000Z',
              nowMs: new Date('2026-12-23T01:15:00.000Z').getTime(),
              mandatoryFilled: 2,
              mandatoryTotal: 3,
              locked: false,
              hasQueuedReport: false,
              isOnline: true,
              submitting: false,
              filteredDroplists: [],
              droplistFromCache: false,
              selectedReason: null,
              validationErrors: ['Pilih hasil laporan (Complete / Pending / Reschedule / Cancel).'],
              onUpdateDraft: () => {},
              onSaveDraft: () => {},
              onSubmitFinal: () => {},
            }),
          );

          assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'Simpan Draft')), false);
          assert.equal(
            hasDisabledAttribute(extractButtonOpeningTag(html, 'Check-Out &amp; Kirim Laporan')),
            true,
          );
          assert.equal(html.includes('Tanda Tangan Pelanggan'), true);
        },
      );

      runCase(
        'WoCheckoutResultSection: sebelum check-in hanya menampilkan Reschedule & Cancel dan menjaga guard antrean',
        () => {
          const html = renderToStaticMarkup(
            React.createElement(WoCheckoutResultSection, {
              draft: makeDraft({
                result: 'reschedule',
                rescheduleDate: '2026-12-24',
                note: 'Rumah kosong',
              }),
              hasCheckin: false,
              checkinStartIso: null,
              nowMs: new Date('2026-12-23T01:15:00.000Z').getTime(),
              mandatoryFilled: 0,
              mandatoryTotal: 3,
              locked: false,
              hasQueuedReport: true,
              isOnline: false,
              submitting: false,
              filteredDroplists: [
                {
                  id: 'r1',
                  result: 'reschedule',
                  reason: 'Pelanggan tidak di rumah',
                  remark: 'Hubungi ulang',
                  active: true,
                },
              ],
              droplistFromCache: true,
              selectedReason: null,
              validationErrors: [],
              onUpdateDraft: () => {},
              onSaveDraft: () => {},
              onSubmitFinal: () => {},
            }),
          );

          assert.equal(html.includes('Complete (Done)'), false);
          assert.equal(html.includes('Unsuccess — Pending'), false);
          assert.equal(html.includes('Unsuccess — Reschedule'), true);
          assert.equal(html.includes('Unsuccess — Cancel'), true);
          assert.equal(html.includes('Menunggu Sinkron'), true);
          assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'Menunggu Sinkron')), true);
          assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'Simpan Draft')), false);
        },
      );
    },
  );

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
