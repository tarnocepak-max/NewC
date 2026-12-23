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
  SearchableReasonDropdown: React.ComponentType<Record<string, unknown>>;
  WoLiveChatFab: React.ComponentType<Record<string, unknown>>;
  WoLiveChatModal: React.ComponentType<Record<string, unknown>>;
  WoActionFooter: React.ComponentType<Record<string, unknown>>;
  WatermarkCameraModal: React.ComponentType<Record<string, unknown>>;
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
    export { SearchableReasonDropdown } from ${JSON.stringify(path.resolve('src/components/installer/detail/SearchableReasonDropdown.tsx'))};
    export { WoLiveChatFab, WoLiveChatModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoLiveChatFab.tsx'))};
    export { WoActionFooter } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoActionFooter.tsx'))};
    export { WatermarkCameraModal } from ${JSON.stringify(path.resolve('src/components/installer/WatermarkCameraModal.tsx'))};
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
      SearchableReasonDropdown,
      WoLiveChatFab,
      WoLiveChatModal,
      WoActionFooter,
      WatermarkCameraModal,
      getUnsuccessResults,
      validateReportSubmission,
    }) => {
      runCase('Validasi UNSUCCESS: semua opsi tampil sejak awal & wajib foto check-in untuk pending/reschedule/cancel', () => {
        const expectedMsg = 'Ambil foto rumah pelanggan sebagai bukti kunjungan.';
        assert.deepEqual(getUnsuccessResults(false), ['pending', 'reschedule', 'cancel']);
        assert.deepEqual(getUnsuccessResults(true), ['pending', 'reschedule', 'cancel']);

        // DONE tetap memakai 4 pesan syarat lama termasuk 'Check-in (foto rumah)'
        const doneErrs = validateReportSubmission({
          result: 'done',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '',
          note: '',
        });
        assert.equal(doneErrs.length, 4);
        assert.equal(doneErrs.includes('Check-in (foto rumah)'), true);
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
        const pendingErrs = validateReportSubmission({
          result: 'pending',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '',
          note: 'Tunggu pelanggan',
        });
        assert.deepEqual(pendingErrs, [expectedMsg]);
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

        // RESCHEDULE wajib check-in + tanggal + catatan
        const rescheduleMissingBoth = validateReportSubmission({
          result: 'reschedule',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '',
          note: 'Rumah kosong',
        });
        assert.equal(rescheduleMissingBoth.length, 2);
        assert.equal(rescheduleMissingBoth.includes(expectedMsg), true);

        const rescheduleNoCheckin = validateReportSubmission({
          result: 'reschedule',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '2026-12-25',
          note: 'Rumah kosong',
        });
        assert.deepEqual(rescheduleNoCheckin, [expectedMsg]);

        assert.equal(
          validateReportSubmission({
            result: 'reschedule',
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '2026-12-25',
            note: 'Rumah kosong',
          }).length,
          0,
        );

        // CANCEL wajib check-in + catatan
        const cancelNoCheckin = validateReportSubmission({
          result: 'cancel',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '',
          note: 'Pelanggan batal pasang',
        });
        assert.deepEqual(cancelNoCheckin, [expectedMsg]);

        assert.equal(
          validateReportSubmission({
            result: 'cancel',
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Pelanggan batal pasang',
          }).length,
          0,
        );
      });

      runCase('WoCompletedModal: layout webC light mode, syarat foto x/3 + total, Lengkapi Foto, Level 1 Completed, Level 2 emerald, chip template remark, droplist kosong, tanpa ringkasan/checklist/tanda tangan/Simpan Draft', () => {
        const doneDroplists = [
          {
            id: 'd1',
            result: 'done',
            reason: 'Instalasi normal',
            remark: 'Semua perangkat aktif dan sudah diuji pelanggan.',
            active: true,
          },
          {
            id: 'd2',
            result: 'done',
            reason: 'Migrasi selesai',
            remark: '',
            active: true,
          },
          {
            id: 'p1',
            result: 'pending',
            reason: 'Menunggu material',
            remark: 'Jangan tampil di Completed',
            active: true,
          },
          {
            id: 'd3',
            result: 'done',
            reason: 'Alasan nonaktif',
            remark: 'Tidak boleh tampil',
            active: false,
          },
        ];

        const htmlIncomplete = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ note: '' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: false,
            mandatoryFilled: 2,
            mandatoryTotal: 3,
            totalFilled: 4,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: doneDroplists,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onGoToPhotos: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );

        // Header persis webC
        assert.equal(htmlIncomplete.includes('STATUS WO COMPLETED'), true);
        assert.equal(htmlIncomplete.includes('WO WO-2026-0100 • Siti Aminah'), true);
        // Syarat foto wajib x/3 + total + tombol Lengkapi Foto
        assert.equal(htmlIncomplete.includes('Syarat Foto Completed'), true);
        assert.equal(htmlIncomplete.includes('Wajib 2/3'), true);
        assert.equal(htmlIncomplete.includes('Total 4/9'), true);
        assert.equal(htmlIncomplete.includes('Foto Rumah'), true);
        assert.equal(htmlIncomplete.includes('FAT Pole'), true);
        assert.equal(htmlIncomplete.includes('Redaman FAT'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlIncomplete, 'Lengkapi Foto')), false);
        // Level 1 Completed & jumlah opsi aktif (hanya 2 done aktif)
        assert.equal(htmlIncomplete.includes('Level 1 · Status WO'), true);
        assert.equal(htmlIncomplete.includes('Completed'), true);
        assert.equal(htmlIncomplete.includes('2 Opsi'), true);
        assert.equal(htmlIncomplete.includes('Level 2 · Reason WO *'), true);
        assert.equal(htmlIncomplete.includes('completed-reason-dropdown-trigger'), true);
        // Remarks * + jumlah karakter
        assert.equal(htmlIncomplete.includes('Remarks *'), true);
        assert.equal(htmlIncomplete.includes('0 karakter'), true);
        // Tidak ada ringkasan, checklist, tanda tangan, Simpan Draft, atau dark mode classes
        assert.equal(htmlIncomplete.includes('Ringkasan Pekerjaan'), false);
        assert.equal(htmlIncomplete.includes('Checklist Kelengkapan'), false);
        assert.equal(htmlIncomplete.includes('Tanda Tangan Pelanggan'), false);
        assert.equal(htmlIncomplete.includes('Simpan Draft'), false);
        assert.equal(htmlIncomplete.includes('dark:'), false);
        // Footer Batal & Simpan
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlIncomplete, 'Batal')), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlIncomplete, 'Simpan')), false);

        // Saat foto lengkap + alasan terpilih dengan remark -> chip template tampil & tidak auto-fill Remarks
        const htmlReady = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'done', reasonId: 'd1', note: 'Sudah aktif.' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            mandatoryFilled: 3,
            mandatoryTotal: 3,
            totalFilled: 5,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: doneDroplists,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: doneDroplists[0],
            feedback: { type: 'error', text: 'Server sibuk sementara.' },
            onUpdateDraft: () => {},
            onGoToPhotos: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlReady.includes('Wajib 3/3'), true);
        assert.equal(htmlReady.includes('Total 5/9'), true);
        assert.equal(htmlReady.includes('Lengkapi Foto'), false);
        // Dropdown emerald aktif
        assert.equal(htmlReady.includes('border-[#27A074]'), true);
        assert.equal(htmlReady.includes('Instalasi normal'), true);
        // Chip template remark tampil, Remarks tetap berisi input user (tidak auto-overwrite)
        assert.equal(htmlReady.includes('Template Catatan Cepat'), true);
        assert.equal(htmlReady.includes('data-testid="completed-remark-template-chip"'), true);
        assert.equal(htmlReady.includes('Semua perangkat aktif dan sudah diuji pelanggan.'), true);
        assert.equal(htmlReady.includes('Sudah aktif.'), true);
        assert.equal(htmlReady.includes('12 karakter'), true);
        // Error banner bisa ditutup
        assert.equal(htmlReady.includes('Server sibuk sementara.'), true);
        assert.equal(htmlReady.includes('aria-label="Tutup pesan error"'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlReady, 'Simpan')), false);

        // Tanpa alasan aktif done -> pesan khusus Superadmin & Simpan nonaktif
        const htmlEmptyDone = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'done', note: 'Selesai' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            mandatoryFilled: 3,
            mandatoryTotal: 3,
            totalFilled: 5,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: [doneDroplists[2], doneDroplists[3]],
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onGoToPhotos: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(
          htmlEmptyDone.includes(
            'Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin.',
          ),
          true,
        );
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlEmptyDone, 'Simpan')), true);

        // Saat laporan berada di antrean offline -> tombol Menunggu Sinkron nonaktif
        const htmlQueued = renderToStaticMarkup(
          React.createElement(WoCompletedModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'done', reasonId: 'd1', note: 'Selesai' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            mandatoryFilled: 3,
            mandatoryTotal: 3,
            totalFilled: 5,
            totalSlots: 9,
            locked: false,
            hasQueuedReport: true,
            isOnline: false,
            submitting: false,
            droplists: doneDroplists,
            filteredDroplists: [],
            droplistFromCache: true,
            selectedReason: doneDroplists[0],
            onUpdateDraft: () => {},
            onGoToPhotos: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlQueued.includes('Laporan sudah berada di antrean sinkronisasi offline.'), true);
        assert.equal(htmlQueued.includes('(cache offline)'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlQueued, 'Menunggu Sinkron')), true);
      });

      runCase('WoUnsuccessModal: layout webC light mode, Foto Rumah 0/1-1/1, 3 kartu semantik kosong di awal, error bisa ditutup, tanpa Simpan Draft & tanda tangan', () => {
        const sampleDroplists = [
          { id: 'p1', result: 'pending', reason: 'Menunggu material', remark: 'Koordinasi logistik', active: true },
          { id: 'p2', result: 'pending', reason: 'Akses lokasi tertutup', remark: '', active: true },
          { id: 'r1', result: 'reschedule', reason: 'Pelanggan tidak di rumah', remark: 'Hubungi ulang H-1', active: true },
          { id: 'c1', result: 'cancel', reason: 'Pelanggan batal pasang', remark: '', active: false },
        ];

        const htmlPreCheckin = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'reschedule', rescheduleDate: '2026-12-25', note: 'Rumah kosong' }),
            hasCheckin: false,
            checkinEntries: [],
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: sampleDroplists,
            filteredDroplists: sampleDroplists.filter((d) => d.result === 'reschedule'),
            droplistFromCache: true,
            selectedReason: null,
            onUpdateDraft: () => {},
            onOpenCheckinCamera: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        // Header persis webC
        assert.equal(htmlPreCheckin.includes('STATUS WO UNSUCCESS'), true);
        assert.equal(htmlPreCheckin.includes('WO WO-2026-0100 • Siti Aminah'), true);
        // Syarat Foto hanya Foto Rumah 0/1
        assert.equal(htmlPreCheckin.includes('Syarat Foto Unsuccess'), true);
        assert.equal(htmlPreCheckin.includes('Foto Rumah 0/1'), true);
        assert.equal(htmlPreCheckin.includes('Foto Valid:'), false);
        assert.equal(htmlPreCheckin.includes('Ambil foto rumah pelanggan sebagai bukti kunjungan.'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPreCheckin, 'Ambil Foto Rumah')), false);
        // 3 kartu semantik tampil dengan jumlah alasan aktif & belum terpilih saat dibuka
        assert.equal(htmlPreCheckin.includes('Pilih Kategori Unsuccess *'), true);
        assert.equal(htmlPreCheckin.includes('2 Alasan'), true);
        assert.equal(htmlPreCheckin.includes('1 Alasan'), true);
        assert.equal(htmlPreCheckin.includes('0 Alasan'), true);
        const pendingTag = extractButtonOpeningTag(htmlPreCheckin, 'Pending');
        const rescheduleTag = extractButtonOpeningTag(htmlPreCheckin, 'Reschedule');
        const cancelTag = extractButtonOpeningTag(htmlPreCheckin, 'Cancel');
        assert.equal(hasDisabledAttribute(pendingTag), false);
        assert.equal(hasDisabledAttribute(rescheduleTag), false);
        assert.equal(hasDisabledAttribute(cancelTag), false);
        assert.equal(pendingTag.includes('aria-pressed="false"'), true);
        assert.equal(rescheduleTag.includes('aria-pressed="false"'), true);
        assert.equal(cancelTag.includes('aria-pressed="false"'), true);
        // Tidak ada Simpan Draft dan tanda tangan di modal
        assert.equal(htmlPreCheckin.includes('Simpan Draft'), false);
        assert.equal(htmlPreCheckin.includes('Tanda Tangan Pelanggan'), false);
        // Footer Batal & Simpan
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPreCheckin, 'Batal')), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPreCheckin, 'Simpan')), true);

        const olderRemote = {
          source: 'remote',
          record: {
            id: 'ev-old',
            woId: 'wo-100',
            kind: 'checkin',
            slot: 'customer_house',
            storagePath: 'wo-100/old.jpg',
            lat: -6.111111,
            lng: 106.111111,
            accuracyM: 12,
            meta: { captured_at_iso: '2026-12-23T01:00:00.000Z' },
            createdAt: '2026-12-23T01:00:00.000Z',
          },
        };
        const newerQueued = {
          source: 'queue',
          item: {
            id: 'up-new',
            woId: 'wo-100',
            woNumber: 'WO-2026-0100',
            itemType: 'evidence',
            kind: 'checkin',
            slot: 'customer_house',
            storagePath: 'wo-100/new.jpg',
            contentType: 'image/jpeg',
            blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
            lat: -6.222222,
            lng: 106.222222,
            accuracyM: 6,
            meta: { captured_at_iso: '2026-12-23T02:00:00.000Z' },
            status: 'pending',
            attempts: 0,
            lastError: null,
            createdAt: '2026-12-23T02:00:00.000Z',
          },
        };

        const htmlPostOfflinePreview = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'cancel', note: 'Pelanggan batal pasang' }),
            hasCheckin: true,
            checkinEntries: [olderRemote, newerQueued],
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: sampleDroplists,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            feedback: { type: 'error', text: 'Gagal terhubung ke server.' },
            onUpdateDraft: () => {},
            onOpenCheckinCamera: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPostOfflinePreview.includes('Foto Rumah 1/1'), true);
        assert.equal(htmlPostOfflinePreview.includes('Menunggu sinkron'), true);
        assert.equal(htmlPostOfflinePreview.includes('-6.222222'), true);
        assert.equal(htmlPostOfflinePreview.includes('-6.111111'), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPostOfflinePreview, 'Ambil Ulang')), false);
        // Error tampil di dalam modal dan bisa ditutup
        assert.equal(htmlPostOfflinePreview.includes('Gagal terhubung ke server.'), true);
        assert.equal(htmlPostOfflinePreview.includes('aria-label="Tutup pesan error"'), true);
        // Simpan tetap nonaktif sebelum kategori dipilih
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPostOfflinePreview, 'Simpan')), true);

        const htmlPostQueued = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'pending', note: 'Menunggu konfirmasi' }),
            hasCheckin: true,
            checkinEntries: [newerQueued],
            locked: false,
            hasQueuedReport: true,
            isOnline: false,
            submitting: false,
            droplists: sampleDroplists,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onOpenCheckinCamera: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPostQueued.includes('Pending'), true);
        assert.equal(htmlPostQueued.includes('Reschedule'), true);
        assert.equal(htmlPostQueued.includes('Cancel'), true);
        assert.equal(htmlPostQueued.includes('Ambil Ulang'), false);
        assert.equal(htmlPostQueued.includes('Simpan Draft'), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPostQueued, 'Menunggu Sinkron')), true);
      });

      runCase('SearchableReasonDropdown: placeholder, empty state, dan warna semantik light mode', () => {
        const htmlEmpty = renderToStaticMarkup(
          React.createElement(SearchableReasonDropdown, {
            reasons: [],
            selectedReasonId: '',
            accentTone: 'amber',
            emptyOptionsMessage: 'Belum ada alasan aktif.',
            onSelectReason: () => {},
          }),
        );
        assert.equal(htmlEmpty.includes('Belum ada alasan aktif.'), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlEmpty, 'Belum ada alasan aktif.')), true);

        const htmlSelected = renderToStaticMarkup(
          React.createElement(SearchableReasonDropdown, {
            reasons: [
              { id: 'r1', result: 'reschedule', reason: 'Pelanggan tidak di rumah', remark: 'Hubungi H-1', active: true },
            ],
            selectedReasonId: 'r1',
            accentTone: 'blue',
            placeholder: '-- Pilih Alasan Reschedule (Level 2) --',
            onSelectReason: () => {},
          }),
        );
        assert.equal(htmlSelected.includes('Pelanggan tidak di rumah'), true);
        assert.equal(htmlSelected.includes('border-[#3E81C6]'), true);
        assert.equal(htmlSelected.includes('dark:'), false);
      });

      runCase('WatermarkCameraModal tampil di atas modal (z-[60]), tanpa pilih galeri, dan mengunci tombol jepret saat requireGps aktif', () => {
        const htmlCheckinCam = renderToStaticMarkup(
          React.createElement(WatermarkCameraModal, {
            open: true,
            title: 'Check-In Foto Rumah',
            woNumber: 'WO-2026-0100',
            installerName: 'Budi Teknisi',
            requireGps: true,
            onCapture: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlCheckinCam.includes('z-[60]'), true);
        assert.equal(/<input\b[^>]*type="file"/i.test(htmlCheckinCam), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlCheckinCam, 'Menunggu GPS...')), true);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlCheckinCam, 'Coba Lagi')), false);

        const htmlEvidenceCam = renderToStaticMarkup(
          React.createElement(WatermarkCameraModal, {
            open: true,
            title: 'FAT Pole',
            woNumber: 'WO-2026-0100',
            installerName: 'Budi Teknisi',
            requireGps: false,
            onCapture: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlEvidenceCam.includes('Coba Lagi'), false);
        assert.equal(htmlEvidenceCam.includes('Ambil Foto'), true);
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
