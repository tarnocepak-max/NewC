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
  ChatHeader: React.ComponentType<Record<string, unknown>>;
  WoActionFooter: React.ComponentType<Record<string, unknown>>;
  WatermarkCameraModal: React.ComponentType<Record<string, unknown>>;
  getUnsuccessResults: (hasCheckin: boolean) => string[];
  getWoStatusMeta: (order: WorkOrderRow) => { label: string; className: string; locked: boolean; revision: boolean };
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
    export { ChatHeader } from ${JSON.stringify(path.resolve('src/components/chat/ChatHeader.tsx'))};
    export { WoActionFooter } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoActionFooter.tsx'))};
    export { WatermarkCameraModal } from ${JSON.stringify(path.resolve('src/components/installer/WatermarkCameraModal.tsx'))};
    export { getUnsuccessResults, getWoStatusMeta, validateReportSubmission } from ${JSON.stringify(path.resolve('src/components/installer/detail/woDetailUtils.ts'))};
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
    plugins: [
      {
        name: 'stub-live-chat-thread-for-modal-shell',
        setup(buildApi) {
          buildApi.onResolve({ filter: /^\.\.\/\.\.\/LiveChatThread$/ }, () => ({
            path: 'live-chat-thread-stub',
            namespace: 'stub',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: `
              import React from 'react';
              export function LiveChatThread(props) {
                return React.createElement('div', {
                  'data-testid': 'stub-livechat-thread',
                  'data-compact': String(Boolean(props.compact)),
                  'data-status-label': props.woStatusLabel || '',
                });
              }
            `,
            loader: 'js',
            resolveDir: path.resolve('.'),
          }));
        },
      },
    ],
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
      ChatHeader,
      WoActionFooter,
      WatermarkCameraModal,
      getUnsuccessResults,
      getWoStatusMeta,
      validateReportSubmission,
    }) => {
      runCase('Validasi UNSUCCESS & DONE: wajib 3 foto (Foto Rumah, FAT Pole, Redaman FAT) untuk semua hasil', () => {
        assert.deepEqual(getUnsuccessResults(false), ['pending', 'reschedule', 'cancel']);
        assert.deepEqual(getUnsuccessResults(true), ['pending', 'reschedule', 'cancel']);

        // DONE wajib 3 foto + catatan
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
        assert.equal(doneErrs.includes('FAT Pole'), true);
        assert.equal(doneErrs.includes('Redaman FAT'), true);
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

        // PENDING wajib 3 foto + catatan
        assert.deepEqual(
          validateReportSubmission({
            result: 'pending',
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Tunggu pelanggan',
          }),
          ['FAT Pole', 'Redaman FAT'],
        );
        assert.equal(
          validateReportSubmission({
            result: 'pending',
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            rescheduleDate: '',
            note: 'Tunggu pelanggan',
          }).length,
          0,
        );

        // RESCHEDULE wajib 3 foto + tanggal + catatan
        const rescheduleMissing = validateReportSubmission({
          result: 'reschedule',
          hasCheckin: false,
          hasFatPole: false,
          hasFatAttenuation: false,
          rescheduleDate: '',
          note: 'Rumah kosong',
        });
        assert.equal(rescheduleMissing.length, 4);
        assert.equal(rescheduleMissing.includes('Check-in (foto rumah)'), true);
        assert.equal(rescheduleMissing.includes('FAT Pole'), true);
        assert.equal(rescheduleMissing.includes('Redaman FAT'), true);

        assert.deepEqual(
          validateReportSubmission({
            result: 'reschedule',
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: false,
            rescheduleDate: '2026-12-25',
            note: 'Rumah kosong',
          }),
          ['Redaman FAT'],
        );

        assert.equal(
          validateReportSubmission({
            result: 'reschedule',
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            rescheduleDate: '2026-12-25',
            note: 'Rumah kosong',
          }).length,
          0,
        );

        // CANCEL wajib 3 foto + catatan
        assert.deepEqual(
          validateReportSubmission({
            result: 'cancel',
            hasCheckin: false,
            hasFatPole: true,
            hasFatAttenuation: false,
            rescheduleDate: '',
            note: 'Pelanggan batal pasang',
          }),
          ['Check-in (foto rumah)', 'Redaman FAT'],
        );

        assert.equal(
          validateReportSubmission({
            result: 'cancel',
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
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

      runCase('WoUnsuccessModal: penghitung x/3, 3 baris foto (Sudah/Belum/Menunggu sinkron), hint kurang dekat Simpan, dan Simpan nonaktif sampai 3/3', () => {
        const sampleDroplists = [
          { id: 'p1', result: 'pending', reason: 'Menunggu material', remark: 'Koordinasi logistik', active: true },
          { id: 'p2', result: 'pending', reason: 'Akses lokasi tertutup', remark: '', active: true },
          { id: 'r1', result: 'reschedule', reason: 'Pelanggan tidak di rumah', remark: 'Hubungi ulang H-1', active: true },
          { id: 'c1', result: 'cancel', reason: 'Pelanggan batal pasang', remark: '', active: false },
        ];

        const htmlEmpty = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'reschedule', rescheduleDate: '2026-12-25', note: 'Rumah kosong' }),
            hasCheckin: false,
            hasFatPole: false,
            hasFatAttenuation: false,
            checkinEntries: [],
            fatPoleEntries: [],
            fatAttenuationEntries: [],
            locked: false,
            hasQueuedReport: false,
            isOnline: true,
            submitting: false,
            droplists: sampleDroplists,
            filteredDroplists: sampleDroplists.filter((d) => d.result === 'reschedule'),
            droplistFromCache: true,
            selectedReason: null,
            onUpdateDraft: () => {},
            onOpenCameraSlot: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlEmpty.includes('STATUS WO UNSUCCESS'), true);
        assert.equal(htmlEmpty.includes('WO WO-2026-0100 • Siti Aminah'), true);
        assert.equal(htmlEmpty.includes('Syarat Foto Unsuccess'), true);
        assert.equal(htmlEmpty.includes('Wajib 0/3'), true);
        assert.equal(htmlEmpty.includes('unsuccess-photo-row-customer_house'), true);
        assert.equal(htmlEmpty.includes('unsuccess-photo-row-fat_pole'), true);
        assert.equal(htmlEmpty.includes('unsuccess-photo-row-fat_attenuation'), true);
        assert.equal((htmlEmpty.match(/>Belum</g) ?? []).length, 3);
        assert.equal((htmlEmpty.match(/>Ambil Foto</g) ?? []).length, 3);
        assert.equal(htmlEmpty.includes('Foto kurang (0/3): Foto Rumah, FAT Pole, Redaman FAT'), true);
        assert.equal(htmlEmpty.includes('aria-label="Ambil Foto Foto Rumah"'), true);
        const houseBtnMatch = htmlEmpty.match(/<button\b[^>]*data-testid="unsuccess-photo-btn-customer_house"[^>]*>/);
        assert.ok(houseBtnMatch, 'Tombol unsuccess-photo-btn-customer_house tidak ditemukan');
        assert.equal(hasDisabledAttribute(houseBtnMatch[0]), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlEmpty, 'Ambil Foto')), false);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlEmpty, 'Simpan')), true);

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
        const queuedFatPole = {
          source: 'queue',
          item: {
            id: 'up-fat',
            woId: 'wo-100',
            woNumber: 'WO-2026-0100',
            itemType: 'evidence',
            kind: 'evidence',
            slot: 'fat_pole',
            storagePath: 'wo-100/fat.jpg',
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

        // 2/3 (Foto Rumah remote + FAT Pole antrean offline, Redaman FAT belum ada)
        const htmlPartial = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'cancel', note: 'Pelanggan batal pasang' }),
            hasCheckin: true,
            hasFatPole: false,
            hasFatAttenuation: false,
            checkinEntries: [olderRemote],
            fatPoleEntries: [queuedFatPole],
            fatAttenuationEntries: [],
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
            onOpenCameraSlot: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPartial.includes('Wajib 2/3'), true);
        assert.equal(htmlPartial.includes('>Sudah<'), true);
        assert.equal(htmlPartial.includes('>Menunggu sinkron<'), true);
        assert.equal(htmlPartial.includes('>Belum<'), true);
        assert.equal(htmlPartial.includes('Foto kurang (2/3): Redaman FAT'), true);
        assert.equal((htmlPartial.match(/>Ambil Ulang</g) ?? []).length, 2);
        assert.equal((htmlPartial.match(/>Ambil Foto</g) ?? []).length, 1);
        assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPartial, 'Simpan')), true);
        assert.equal(htmlPartial.includes('Gagal terhubung ke server.'), true);
        assert.equal(htmlPartial.includes('aria-label="Tutup pesan error"'), true);

        // 3/3 namun sudah ada laporan antrean -> hint disembunyikan & Menunggu Sinkron nonaktif
        const htmlPostQueued = renderToStaticMarkup(
          React.createElement(WoUnsuccessModal, {
            open: true,
            order: makeOrder(),
            draft: makeDraft({ result: 'pending', note: 'Menunggu konfirmasi' }),
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
            checkinEntries: [olderRemote],
            fatPoleEntries: [queuedFatPole],
            fatAttenuationEntries: [queuedFatPole],
            locked: false,
            hasQueuedReport: true,
            isOnline: false,
            submitting: false,
            droplists: sampleDroplists,
            filteredDroplists: [],
            droplistFromCache: false,
            selectedReason: null,
            onUpdateDraft: () => {},
            onOpenCameraSlot: () => {},
            onSubmit: () => {},
            onClose: () => {},
          }),
        );
        assert.equal(htmlPostQueued.includes('Wajib 3/3'), true);
        assert.equal(htmlPostQueued.includes('unsuccess-missing-photos-hint'), false);
        assert.equal(htmlPostQueued.includes('Ambil Ulang'), false);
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
        assert.equal(fabCap.includes('>120<'), true);

        const modalClosed = renderToStaticMarkup(
          React.createElement(WoLiveChatModal, {
            open: false,
            woId: 'wo-100',
            workOrder: makeOrder(),
            onClose: () => {},
          }),
        );
        assert.equal(modalClosed, '');

        const order = makeOrder({ status: 'Proses' });
        const statusMeta = getWoStatusMeta(order);
        const modalOpen = renderToStaticMarkup(
          React.createElement(WoLiveChatModal, {
            open: true,
            woId: 'wo-100',
            workOrder: order,
            onClose: () => {},
          }),
        );
        assert.equal(modalOpen.includes('h-[100dvh]'), true);
        assert.equal(modalOpen.includes('rounded-none'), true);
        assert.equal(modalOpen.includes('md:w-[420px]'), true);
        assert.equal(modalOpen.includes('backdrop-blur'), false);
        assert.equal(modalOpen.includes('rounded-t-'), false);
        assert.equal(modalOpen.includes('data-testid="livechat-fullview-panel"'), true);
        assert.equal(modalOpen.includes('data-compact="true"'), true);
        assert.equal(modalOpen.includes(`data-status-label="${statusMeta.label}"`), true);

        const compactHeader = renderToStaticMarkup(
          React.createElement(ChatHeader, {
            woId: 'wo-100',
            workOrder: order,
            counterpartName: 'Dispatch Pusat',
            isOnline: true,
            compact: true,
            woStatusLabel: statusMeta.label,
            woStatusClassName: statusMeta.className,
            onBack: () => {},
          }),
        );
        assert.equal(compactHeader.includes('Dispatch Pusat'), true);
        assert.equal(compactHeader.includes('Online'), true);
        assert.equal((compactHeader.match(/WO-2026-0100/g) ?? []).length, 1);
        assert.equal(compactHeader.includes('lg:hidden'), false);
        assert.equal(compactHeader.includes('data-testid="livechat-wo-status-badge"'), true);
        assert.equal(compactHeader.includes(statusMeta.label), true);
        assert.equal(compactHeader.includes('Siti Aminah'), true);
        assert.equal(compactHeader.includes('Jakarta Selatan'), true);
        assert.equal(compactHeader.includes('FAT FAT-02'), true);
      });

      runCase('WoActionFooter menyembunyikan tombol COMPLETED & UNSUCCESS dan menampilkan keterangan saat laporan berada di antrean', () => {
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
        assert.equal(preFooter.includes('Laporan menunggu sinkron'), true);
        assert.equal(preFooter.includes('COMPLETED'), false);
        assert.equal(preFooter.includes('UNSUCCESS'), false);

        const postFooter = renderToStaticMarkup(
          React.createElement(WoActionFooter, {
            hasCheckin: true,
            hasFatPole: true,
            hasFatAttenuation: true,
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
        assert.equal(postFooter.includes('Laporan menunggu sinkron'), true);
        assert.equal(postFooter.includes('Scan barcode SN ONT'), true);
        assert.equal(postFooter.includes('COMPLETED'), false);
        assert.equal(postFooter.includes('UNSUCCESS'), false);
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
