import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { InstallerWoDraft, WorkOrderRow } from '../src/types/app.js';

interface Stage3Module {
  WoCompletedModal: React.ComponentType<Record<string, unknown>>;
  WoUnsuccessModal: React.ComponentType<Record<string, unknown>>;
  WoLiveChatFab: React.ComponentType<Record<string, unknown>>;
  WoLiveChatModal: React.ComponentType<Record<string, unknown>>;
  WoActionFooter: React.ComponentType<Record<string, unknown>>;
  getUnsuccessResults: (hasCheckin: boolean) => string[];
  validateReportSubmission: (params: {
    result: '' | 'done' | 'pending' | 'reschedule' | 'cancel';
    hasCheckin: boolean;
    hasFatPole: boolean;
    hasFatAttenuation: boolean;
    rescheduleDate: string;
    note: string;
  }) => string[];
}

async function withStage3Modules<T>(fn: (mods: Stage3Module) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.stage3-components.tmp.mjs');
  const virtualEntry = `
    export { WoCompletedModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoCompletedModal.tsx'))};
    export { WoUnsuccessModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoUnsuccessModal.tsx'))};
    export { WoLiveChatFab, WoLiveChatModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoLiveChatFab.tsx'))};
    export { WoActionFooter } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoActionFooter.tsx'))};
    export { getUnsuccessResults, validateReportSubmission } from ${JSON.stringify(path.resolve('src/components/installer/detail/woDetailUtils.ts'))};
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
    const mods = (await import(pathToFileURL(outFile).href)) as Stage3Module;
    return await fn(mods);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function makeOrder(overrides: Partial<WorkOrderRow> = {}): WorkOrderRow {
  return {
    id: 'wo-100',
    ticketCode: 'WO-2026-0100',
    customerId: 'CUST-1',
    customerName: 'Siti Aminah',
    phone1: '08123456789',
    phone2: '',
    phone3: '',
    address: 'Jl. Melati No. 12',
    streetAlt: '',
    clusterName: 'Melati Indah',
    area: 'Jakarta Selatan',
    fdtCode: 'FDT-01',
    fatCode: 'FAT-02',
    slotTime: '09:00-12:00',
    source: 'Internal',
    serviceType: 'Install',
    contractor: 'Mitra Jaya',
    installer: 'Budi Teknisi',
    installerId: 'inst-1',
    status: 'On Progress',
    scheduledAt: '2026-12-23',
    updatedAt: '2026-12-23T01:00:00.000Z',
    ...overrides,
  };
}

function makeDraft(overrides: Partial<InstallerWoDraft> = {}): InstallerWoDraft {
  return {
    woId: 'wo-100',
    step: 'detail',
    snOnt: 'ZTEGC987654',
    opmDbm: '-19.2',
    actionTaken: 'Instalasi baru',
    materials: 'Dropcore 50m',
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
  await withStage3Modules(
    ({
      WoCompletedModal,
      WoUnsuccessModal,
      WoLiveChatFab,
      WoLiveChatModal,
      WoActionFooter,
      getUnsuccessResults,
      validateReportSubmission,
    }) => {
      runCase('Validasi NewC: aturan opsi UNSUCCESS & syarat wajib done/pending/reschedule/cancel', () => {
        assert.deepEqual(getUnsuccessResults(false), ['reschedule', 'cancel']);
        assert.deepEqual(getUnsuccessResults(true), ['pending', 'reschedule', 'cancel']);

        // DONE membutuhkan 3 foto wajib + catatan
        assert.equal(
          validateReportSubmission({
            result: 'done',
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: '',
          }).length,
          4,
        );
        assert.equal(
          validateReportSubmission({
            result: 'done',
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            rescheduleDate: '',
            note: 'Selesai normal',
          }).length,
          0,
        );

        // PENDING wajib check-in + catatan
        assert.equal(
          validateReportSubmission({
            result: 'pending',
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Tunggu pelanggan',
          }).length,
          1,
        );
        assert.equal(
          validateReportSubmission({
            result: 'pending',
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Tunggu pelanggan',
          }).length,
          0,
        );

        // RESCHEDULE boleh tanpa check-in, wajib tanggal + catatan
        assert.equal(
          validateReportSubmission({
            result: 'reschedule',
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Rumah kosong',
          }).length,
          1,
        );
        assert.equal(
          validateReportSubmission({
            result: 'reschedule',
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '2026-12-25',
            note: 'Rumah kosong',
          }).length,
          0,
        );

        // CANCEL boleh tanpa check-in, wajib catatan
        assert.equal(
          validateReportSubmission({
            result: 'cancel',
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Pelanggan batal pasang',
          }).length,
          0,
        );
      });

      runCase('WoCompletedModal menampilkan ringkasan, checklist, dan mengunci tombol kirim bila belum lengkap', () => {
        const htmlIncomplete = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            fullAddress: 'Jl. Melati No. 12, Jakarta Selatan',
            draft: makeDraft({ note: '' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: false,
            checkinStartIso: '2026-12-23T01:00:00.000Z',
            nowMs: new Date('2026-12-23T01:30:00.000Z').getTime(),
            mandatoryFilled: 2,
            mandatoryTotal: 3,
            totalFilled: 4,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            draftSaving: false,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onSaveDraft: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );

        assert.equal(htmlIncomplete.includes('Konfirmasi COMPLETED'), true);
        assert.equal(htmlIncomplete.includes('WO-2026-0100'), true);
        assert.equal(htmlIncomplete.includes('Siti Aminah'), true);
        assert.equal(htmlIncomplete.includes('ZTEGC987654'), true);
        assert.equal(htmlIncomplete.includes('-19.2 dBm'), true);
        assert.equal(htmlIncomplete.includes('Checklist Kelengkapan'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlIncomplete, 'Simpan Draft')), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlIncomplete, 'Kirim COMPLETED')), true);

        const htmlReady = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            fullAddress: 'Jl. Melati No. 12',
            draft: makeDraft({ note: 'Instalasi selesai dan aktif.' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            checkinStartIso: '2026-12-23T01:00:00.000Z',
            nowMs: new Date('2026-12-23T01:30:00.000Z').getTime(),
            mandatoryFilled: 3,
            mandatoryTotal: 3,
            totalFilled: 5,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            draftSaving: false,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onSaveDraft: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlReady, 'Kirim COMPLETED')), false);
      });

      runCase('WoUnsuccessModal: pre-checkin hanya Reschedule/Cancel, post-checkin tambah Pending, guard antrean aktif', () => {
        const htmlPreCheckin = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'reschedule', rescheduleDate: '2026-12-25', note: 'Rumah kosong' }),
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            draftSaving: false,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onSaveDraft: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPreCheckin.includes('Pending'), false);
        assert.equal(htmlPreCheckin.includes('Reschedule'), true);
        assert.equal(htmlPreCheckin.includes('Cancel'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPreCheckin, 'Kirim UNSUCCESS')), false);

        const htmlPostQueued = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'pending', note: 'Menunggu konfirmasi' }),
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            locked: false,
            hasQueuedReport: true,
            isOnline: false,
            submitting: false,
            draftSaving: false,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onSaveDraft: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPostQueued.includes('Pending'), true);
        assert.equal(htmlPostQueued.includes('Reschedule'), true);
        assert.equal(htmlPostQueued.includes('Cancel'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPostQueued, 'Menunggu Sinkron')), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPostQueued, 'Simpan Draft')), false);
      });

      runCase('WoLiveChatFab menampilkan badge unread yang benar dan WoLiveChatModal tidak me-mount chat saat tertutup', () => {
        const fabZero = renderToStaticMarkup(
          React.createElement(WoLiveChatFab, { unreadCount: 0, onClick: () => {} }),
        );
        assert.equal(fabZero.includes('belum dibaca'), false);

        const fabThree = renderToStaticMarkup(
          React.createElement(WoLiveChatFab, { unreadCount: 3, onClick: () => {} }),
        );
        assert.equal(fabThree.includes('>3<'), true);
        assert.equal(fabThree.includes('3 pesan belum dibaca'), true);

        const fabCap = renderToStaticMarkup(
          React.createElement(WoLiveChatFab, { unreadCount: 120, onClick: () => {} }),
        );
        assert.equal(fabCap.includes('>99+<'), true);

        const modalClosed = renderToStaticMarkup(
          React.createElement(WoLiveChatModal, {
            open: false,
            woId: 'wo-100',
            workOrder: makeOrder(),
            onClose: () => {},
          }),
        );
        assert.equal(modalClosed, '');
      });

      runCase('WoActionFooter tetap menonaktifkan tombol COMPLETED & UNSUCCESS saat laporan berada di antrean', () => {
        const preFooter = renderToStaticMarkup(
          React.createElement(WoActionFooter, {
            hasCheckin: false,
            locked: false,
            hasQueuedReport: true,
            mandatoryFilled: 0,
            mandatoryTotal: 3,
            totalFilled: 0,
            totalSlots: 9,
            onCheckin: () => {},
            onScanBarcode: () => {},
            onCompleted: () => {},
            onUnsuccess: () => {},
            onBack: () => {},
          }),
        );
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(preFooter, 'UNSUCCESS')), true);

        const postFooter = renderToStaticMarkup(
          React.createElement(WoActionFooter, {
            hasCheckin: true,
            locked: false,
            hasQueuedReport: true,
            mandatoryFilled: 3,
            mandatoryTotal: 3,
            totalFilled: 4,
            totalSlots: 9,
            onCheckin: () => {},
            onScanBarcode: () => {},
            onCompleted: () => {},
            onUnsuccess: () => {},
            onBack: () => {},
          }),
        );
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(postFooter, 'COMPLETED')), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(postFooter, 'UNSUCCESS')), true);
      });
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
