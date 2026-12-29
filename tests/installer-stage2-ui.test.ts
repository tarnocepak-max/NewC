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
  formatEvidenceCounter: (index: number, total: number) => string;
  getWrappedEvidenceIndex: (currentIndex: number, delta: number, total: number) => number;
  WoCheckinCard: React.ComponentType<Record<string, unknown>>;
  WoEvidenceSection: React.ComponentType<Record<string, unknown>>;
  WoTechnicalSection: React.ComponentType<Record<string, unknown>>;
  WoCheckoutResultSection: React.ComponentType<Record<string, unknown>>;
}

async function withStage2Components<T>(fn: (mods: Stage2ComponentsModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.stage2-components.tmp.mjs');
  const virtualEntry = `
    export { EvidenceLightboxModal, formatEvidenceCounter, getWrappedEvidenceIndex } from ${JSON.stringify(path.resolve('src/components/installer/detail/EvidenceLightboxModal.tsx'))};
    export { WoCheckinCard } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoCheckinCard.tsx'))};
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
    async ({
      EvidenceLightboxModal,
      formatEvidenceCounter,
      getWrappedEvidenceIndex,
      WoCheckinCard,
      WoEvidenceSection,
      WoTechnicalSection,
      WoCheckoutResultSection,
    }) => {
      const lightboxSource = await fs.readFile(
        path.resolve('src/components/installer/detail/EvidenceLightboxModal.tsx'),
        'utf8',
      );
      const indexCssSource = await fs.readFile(path.resolve('src/index.css'), 'utf8');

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
          assert.match(html, /^<section[^>]*id="section-evidence"[^>]*data-open="true"/);
          assert.equal(html.includes('aria-expanded="true"'), true);
          assert.equal(html.includes('lucide-chevron-down'), true);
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

          assert.equal(html.includes('01 / 02'), true);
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
        'EvidenceLightboxModal: counter zero-padded (01 / 02 dan 10 / 10) serta wrap-around navigasi',
        () => {
          assert.equal(formatEvidenceCounter(0, 2), '01 / 02');
          assert.equal(formatEvidenceCounter(1, 5), '02 / 05');
          assert.equal(formatEvidenceCounter(9, 10), '10 / 10');

          assert.equal(getWrappedEvidenceIndex(0, -1, 3), 2);
          assert.equal(getWrappedEvidenceIndex(2, 1, 3), 0);
          assert.equal(getWrappedEvidenceIndex(1, -1, 3), 0);
          assert.equal(getWrappedEvidenceIndex(0, 1, 1), 0);
          assert.equal(getWrappedEvidenceIndex(0, -1, 0), 0);

          const tenEntries: CheckinEntry[] = Array.from({ length: 10 }, (_, idx) =>
            makeRemoteEntry(`e-${idx + 1}`, 'fat_pole', `wo-1/fat_${idx + 1}.jpg`),
          );
          const htmlTen = renderToStaticMarkup(
            React.createElement(EvidenceLightboxModal, {
              open: true,
              label: 'FAT Pole',
              entries: tenEntries,
              initialIndex: 9,
              onClose: () => {},
            }),
          );
          assert.equal(htmlTen.includes('10 / 10'), true);
          assert.equal(htmlTen.includes('aria-label="Foto 10 dari 10"'), true);
        },
      );

      runCase(
        'EvidenceLightboxModal: updater state murni, keyboard ArrowLeft/ArrowRight, tombol zoom foto semantik, dan guard :has()',
        () => {
          // Updater state purity: onIndexChange tidak pernah dipanggil di dalam setCurrentIndex(prev => ...)
          assert.equal(
            /setCurrentIndex\s*\(\s*\([^)]*\)\s*=>/.test(lightboxSource),
            false,
            'setCurrentIndex tidak boleh memakai callback updater dengan side effect',
          );
          assert.equal(lightboxSource.includes('setCurrentIndex(next);'), true);
          assert.equal(lightboxSource.includes('onIndexChangeRef.current?.(next);'), true);
          assert.equal(lightboxSource.includes('setZoomed(false);'), true);

          // Keyboard ArrowLeft/ArrowRight dan Previous/Next melewati navigateBy yang sama
          assert.equal(lightboxSource.includes("event.key === 'ArrowLeft'"), true);
          assert.equal(lightboxSource.includes("event.key === 'ArrowRight'"), true);
          assert.equal(lightboxSource.includes('navigateBy(-1)'), true);
          assert.equal(lightboxSource.includes('navigateBy(1)'), true);

          // Native semantic button untuk zoom foto tanpa duplikasi keyDown handler pada canvas
          const entries: CheckinEntry[] = [
            makeRemoteEntry('e1', 'speedtest', 'wo-1/speed_1.jpg'),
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
          assert.match(
            html,
            /<div\b[^>]*class="mj-ev-lb-canvas"[^>]*>\s*<button\b[^>]*type="button"[^>]*aria-pressed="false"[^>]*aria-label="Perbesar foto Speedtest"[^>]*class="mj-ev-lb-zoom-trigger"/,
          );
          // Tidak ada nested button di dalam tombol zoom foto maupun side nav di dalam canvas
          const canvasMatch = html.match(/<div\b[^>]*class="mj-ev-lb-canvas"[^>]*>([\s\S]*?)<\/div>/);
          assert.ok(canvasMatch, 'Container .mj-ev-lb-canvas tidak ditemukan');
          assert.equal(canvasMatch[1].includes('mj-ev-lb-nav-side'), false);
          assert.equal((canvasMatch[1].match(/<button\b/g) ?? []).length, 1);
          assert.equal(/class="mj-ev-lb-zoom-trigger"[\s\S]*?onKeyDown/.test(lightboxSource), false);

          // CSS :has() dibungkus @supports selector(:has(*)) sebagai progressive enhancement
          assert.equal(indexCssSource.includes('@supports selector(:has(*))'), true);
        },
      );

      runCase(
        'WoCheckinCard hanya menampilkan SATU foto check-in terbaru dan mengutamakan antrean offline',
        () => {
          const olderRemote: CheckinEntry = {
            source: 'remote',
            record: {
              id: 'ev-old',
              woId: 'wo-1',
              kind: 'checkin',
              slot: 'customer_house',
              storagePath: 'wo-1/old.jpg',
              lat: -6.111111,
              lng: 106.111111,
              accuracyM: 12,
              meta: { captured_at_iso: '2026-12-23T01:00:00.000Z' },
              createdAt: '2026-12-23T01:00:00.000Z',
            },
          };
          const sameTimeQueue: CheckinEntry = {
            source: 'queue',
            item: {
              id: 'up-tie',
              woId: 'wo-1',
              woNumber: 'WO-001',
              itemType: 'evidence',
              kind: 'checkin',
              slot: 'customer_house',
              storagePath: 'wo-1/tie.jpg',
              contentType: 'image/jpeg',
              blob: new Blob([new Uint8Array([1, 2])], { type: 'image/jpeg' }),
              lat: -6.333333,
              lng: 106.333333,
              accuracyM: 5,
              meta: { captured_at_iso: '2026-12-23T01:00:00.000Z' },
              status: 'pending',
              attempts: 0,
              lastError: null,
              createdAt: '2026-12-23T01:00:00.000Z',
            },
          };
          const newerRemote: CheckinEntry = {
            source: 'remote',
            record: {
              id: 'ev-new',
              woId: 'wo-1',
              kind: 'checkin',
              slot: 'customer_house',
              storagePath: 'wo-1/new.jpg',
              lat: -6.222222,
              lng: 106.222222,
              accuracyM: 4,
              meta: { captured_at_iso: '2026-12-23T03:00:00.000Z' },
              createdAt: '2026-12-23T03:00:00.000Z',
            },
          };

          const htmlQueueTie = renderToStaticMarkup(
            React.createElement(WoCheckinCard, {
              hasCheckin: true,
              checkinStartIso: '2026-12-23T01:00:00.000Z',
              nowMs: new Date('2026-12-23T01:15:00.000Z').getTime(),
              entries: [olderRemote, sameTimeQueue],
              evidenceLoading: false,
              evidenceError: null,
              locked: false,
              onOpenCheckinCamera: () => {},
            }),
          );
          assert.equal((htmlQueueTie.match(/data-testid="checkin-latest-photo"/g) ?? []).length, 1);
          assert.equal(htmlQueueTie.includes('Menunggu sinkron'), true);
          assert.equal(htmlQueueTie.includes('-6.333333'), true);
          assert.equal(htmlQueueTie.includes('-6.111111'), false);

          const htmlNewerRemote = renderToStaticMarkup(
            React.createElement(WoCheckinCard, {
              hasCheckin: true,
              checkinStartIso: '2026-12-23T01:00:00.000Z',
              nowMs: new Date('2026-12-23T03:15:00.000Z').getTime(),
              entries: [olderRemote, sameTimeQueue, newerRemote],
              evidenceLoading: false,
              evidenceError: null,
              locked: false,
              onOpenCheckinCamera: () => {},
            }),
          );
          assert.equal((htmlNewerRemote.match(/data-testid="checkin-latest-photo"/g) ?? []).length, 1);
          assert.equal(htmlNewerRemote.includes('Tersimpan'), true);
          assert.equal(htmlNewerRemote.includes('-6.222222'), true);
          assert.equal(htmlNewerRemote.includes('-6.333333'), false);
          assert.equal(htmlNewerRemote.includes('-6.111111'), false);
        },
      );

      runCase(
        'WoTechnicalSection merender 3 field teknis (tanpa Tindakan) dan status draft tanpa indikator batas dBm atau preset',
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
          assert.equal(html.includes('Material'), true);
          assert.equal(html.includes('Data perangkat ONT, redaman, dan material.'), true);
          assert.equal(html.includes('Sinyal optik ideal (-14 s/d -25 dBm)'), false);
          assert.equal(html.includes('+ Splicing ulang'), false);
          assert.equal(html.includes('+ 2x fast connector'), false);
          assert.equal(html.includes('3/3 terisi'), true);
          assert.equal(html.includes('4/4 terisi'), false);
          assert.equal(html.includes('Draft tersimpan ·'), true);
          assert.equal(html.includes('wo-action-taken'), false);
          assert.equal(html.includes('Tindakan'), false);
          assert.equal(html.includes('Tarik dropcore baru'), false);
          assert.match(html, /^<section[^>]*id="section-technical"[^>]*data-open="true"/);
          assert.equal(html.includes('aria-expanded="true"'), true);
          assert.equal(html.includes('lucide-chevron-down'), true);
        },
      );

      runCase(
        'WoCheckoutResultSection: hanya menampilkan catatan, tanda tangan, dan Simpan Draft tanpa pilihan hasil / Kirim Laporan inline',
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
              submitting: false,
              onUpdateDraft: () => {},
              onSaveDraft: () => {},
            }),
          );

          assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'Simpan Draft')), false);
          assert.equal(html.includes('Catatan Laporan (Wajib)'), true);
          assert.equal(html.includes('Tanda Tangan Pelanggan'), true);
          assert.equal(html.includes('Complete (Done)'), false);
          assert.equal(html.includes('Unsuccess — Pending'), false);
          assert.equal(html.includes('Unsuccess — Reschedule'), false);
          assert.equal(html.includes('Unsuccess — Cancel'), false);
          assert.equal(html.includes('Check-Out &amp; Kirim Laporan'), false);
          assert.equal(html.includes('Kirim Laporan'), false);
          assert.match(html, /^<section[^>]*id="section-result"[^>]*data-open="true"/);
          assert.equal(html.includes('aria-expanded="true"'), true);
          assert.equal(html.includes('lucide-chevron-down'), true);
        },
      );

      runCase(
        'WoCheckoutResultSection: menjaga info antrean offline dan tombol Simpan Draft tetap aktif',
        () => {
          const html = renderToStaticMarkup(
            React.createElement(WoCheckoutResultSection, {
              draft: makeDraft({
                note: 'Rumah kosong',
              }),
              hasCheckin: true,
              checkinStartIso: '2026-12-23T01:00:00.000Z',
              nowMs: new Date('2026-12-23T01:15:00.000Z').getTime(),
              mandatoryFilled: 3,
              mandatoryTotal: 3,
              locked: false,
              hasQueuedReport: true,
              submitting: false,
              onUpdateDraft: () => {},
              onSaveDraft: () => {},
            }),
          );

          assert.equal(html.includes('Laporan sudah berada di antrean sinkronisasi offline.'), true);
          assert.equal(html.includes('Menunggu Sinkron'), false);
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
