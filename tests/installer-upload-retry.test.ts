import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WoActionFooter } from '../src/components/installer/detail/WoActionFooter.js';
import type { QueuedReportItem, QueuedUploadItem, ReportResultType, SubmitReportExtra, SyncQueueSnapshot } from '../src/types/app.js';

interface InstallerOpsModule {
  isStorageDuplicateError: (error: unknown) => boolean;
  processUploadItem: (
    item: QueuedUploadItem,
    deps?: {
      supabase?: unknown;
      putQueuedUpload?: (item: QueuedUploadItem) => Promise<void>;
      deleteQueuedUpload?: (id: string) => Promise<void>;
    },
  ) => Promise<{ ok: boolean; error: string | null }>;
  processReportItem: (
    item: QueuedReportItem,
    remainingUploadIds: Set<string>,
    deps?: {
      supabase?: unknown;
      putQueuedReport?: (item: QueuedReportItem) => Promise<void>;
      deleteQueuedReport?: (id: string) => Promise<void>;
      deleteDraft?: (woId: string) => Promise<void>;
    },
  ) => Promise<{ ok: boolean; deferred: boolean; error: string | null }>;
  submitOrQueueReport: (
    params: {
      woId: string;
      woNumber: string;
      pResult: ReportResultType;
      pNote: string;
      pDate: string | null;
      reasonId: string | null;
      actionTaken?: string | null;
      materials: string | null;
      opmDbm: number | null;
      snOnt: string | null;
      signatureBlob: Blob | null;
      pendingUploadIdsForWo: string[];
      hasCheckin?: boolean;
      hasFatPole?: boolean;
      hasFatAttenuation?: boolean;
    },
    deps?: {
      getAllQueuedUploads?: () => Promise<QueuedUploadItem[]>;
      putQueuedUpload?: (item: QueuedUploadItem) => Promise<void>;
      putQueuedReport?: (item: QueuedReportItem) => Promise<void>;
      deleteDraft?: (woId: string) => Promise<void>;
      emitSyncSnapshot?: () => Promise<void>;
      runSyncQueue?: () => Promise<SyncQueueSnapshot>;
      isOnline?: boolean;
      isConfigured?: boolean;
    },
  ) => Promise<{ ok: boolean; queuedOffline: boolean; error: string | null }>;
}

async function loadInstallerOps(): Promise<InstallerOpsModule> {
  const result = await build({
    entryPoints: [path.resolve('src/lib/installerOps.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    define: {
      'import.meta.env': '{}',
    },
  });
  const code = result.outputFiles[0]?.text ?? '';
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return (await import(dataUrl)) as InstallerOpsModule;
}

function makeQueueItem(overrides: Partial<QueuedUploadItem> = {}): QueuedUploadItem {
  return {
    id: 'up_existing_1',
    woId: 'wo-123',
    woNumber: 'WO-001',
    itemType: 'evidence',
    kind: 'evidence',
    slot: 'fat_pole',
    storagePath: 'wo-123/fat_pole_123.jpg',
    contentType: 'image/jpeg',
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
    lat: -6.2,
    lng: 106.8,
    accuracyM: 5,
    meta: { wo_number: 'WO-001' },
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: '2026-12-23T00:00:00.000Z',
    ...overrides,
  };
}

interface MockSupabaseOpts {
  uploadError?: Record<string, unknown> | null;
  existingRows?: Array<{ id: string }>;
  checkError?: { message: string } | null;
  insertError?: { message: string } | null;
}

function makeMockSupabase(opts: MockSupabaseOpts = {}) {
  const calls = {
    uploadCalls: [] as Array<{ bucket: string; path: string; options: Record<string, unknown> }>,
    selectCalls: [] as Array<{ table: string; column: string; value: unknown }>,
    insertCalls: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  };

  const supabase = {
    storage: {
      from(bucket: string) {
        return {
          async upload(storagePath: string, _blob: Blob, options: Record<string, unknown>) {
            calls.uploadCalls.push({ bucket, path: storagePath, options });
            return { data: opts.uploadError ? null : { path: storagePath }, error: opts.uploadError ?? null };
          },
        };
      },
    },
    from(table: string) {
      return {
        select(_columns: string) {
          return {
            eq(column: string, value: unknown) {
              calls.selectCalls.push({ table, column, value });
              return {
                async limit(_n: number) {
                  return {
                    data: opts.checkError ? null : (opts.existingRows ?? []),
                    error: opts.checkError ?? null,
                  };
                },
              };
            },
          };
        },
        async insert(payload: Record<string, unknown>) {
          calls.insertCalls.push({ table, payload });
          return { data: null, error: opts.insertError ?? null };
        },
      };
    },
  };

  return { supabase, calls };
}

function extractButtonOpeningTag(html: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<button\\b[^>]*>(?:(?!<\\/button>)[\\s\\S])*?${escaped}(?:(?!<\\/button>)[\\s\\S])*?<\\/button>`));
  assert.ok(match, `Tombol "${label}" tidak ditemukan di HTML footer`);
  const openTag = match[0].match(/^<button\b[^>]*>/);
  assert.ok(openTag, `Tag pembuka tombol "${label}" tidak valid`);
  return openTag[0];
}

function hasDisabledAttribute(buttonOpenTag: string): boolean {
  const withoutClass = buttonOpenTag.replace(/\sclass="[^"]*"/g, '');
  return /\bdisabled(?:\s*=\s*"[^"]*"|\s|>|$)/.test(withoutClass);
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

async function runTests(): Promise<void> {
  const {
    isStorageDuplicateError,
    processUploadItem,
    processReportItem,
    submitOrQueueReport,
  } = await loadInstallerOps();

  await testCase('isStorageDuplicateError mendeteksi error 409/Duplicate dan menolak error lain', () => {
    assert.equal(isStorageDuplicateError({ statusCode: '409', message: 'Conflict' }), true);
    assert.equal(isStorageDuplicateError({ statusCode: 409, message: 'Conflict' }), true);
    assert.equal(isStorageDuplicateError({ status: 409, message: 'Conflict' }), true);
    assert.equal(isStorageDuplicateError({ error: 'Duplicate', message: 'The resource already exists' }), true);
    assert.equal(isStorageDuplicateError({ message: 'Object already exists' }), true);

    assert.equal(isStorageDuplicateError({ statusCode: '403', message: 'new row violates row-level security policy' }), false);
    assert.equal(isStorageDuplicateError({ statusCode: '500', message: 'Internal Server Error' }), false);
    assert.equal(isStorageDuplicateError(null), false);
    assert.equal(isStorageDuplicateError(undefined), false);
  });

  await testCase('processUploadItem memakai upsert: false, cek storage_path, insert baris, lalu hapus antrean', async () => {
    const mock = makeMockSupabase({ existingRows: [] });
    const saved: QueuedUploadItem[] = [];
    const deleted: string[] = [];
    const item = makeQueueItem();

    const res = await processUploadItem(item, {
      supabase: mock.supabase,
      putQueuedUpload: async (next) => { saved.push(next); },
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, true);
    assert.equal(res.error, null);
    assert.equal(mock.calls.uploadCalls.length, 1);
    assert.equal(mock.calls.uploadCalls[0].options.upsert, false);
    assert.equal(mock.calls.selectCalls.length, 1);
    assert.equal(mock.calls.selectCalls[0].column, 'storage_path');
    assert.equal(mock.calls.selectCalls[0].value, item.storagePath);
    assert.equal(mock.calls.insertCalls.length, 1);
    assert.equal(mock.calls.insertCalls[0].payload.storage_path, item.storagePath);
    assert.deepEqual(deleted, [item.id]);
    assert.equal(saved[0]?.status, 'uploading');
    assert.equal(saved[0]?.attempts, 1);
  });

  await testCase('Error storage 409/Duplicate dianggap berhasil dan lanjut insert baris evidence', async () => {
    const mock = makeMockSupabase({
      uploadError: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' },
      existingRows: [],
    });
    const deleted: string[] = [];
    const item = makeQueueItem();

    const res = await processUploadItem(item, {
      supabase: mock.supabase,
      putQueuedUpload: async () => {},
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, true);
    assert.equal(mock.calls.uploadCalls[0].options.upsert, false);
    assert.equal(mock.calls.selectCalls.length, 1);
    assert.equal(mock.calls.insertCalls.length, 1);
    assert.deepEqual(deleted, [item.id]);
  });

  await testCase('Jika baris storage_path sudah ada, tidak insert dobel dan antrean tetap selesai', async () => {
    const mock = makeMockSupabase({
      uploadError: { statusCode: 409, message: 'Duplicate' },
      existingRows: [{ id: 'ev-existing-1' }],
    });
    const deleted: string[] = [];
    const item = makeQueueItem();

    const res = await processUploadItem(item, {
      supabase: mock.supabase,
      putQueuedUpload: async () => {},
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, true);
    assert.equal(mock.calls.selectCalls.length, 1);
    assert.equal(mock.calls.insertCalls.length, 0);
    assert.deepEqual(deleted, [item.id]);
  });

  await testCase('Item antrean lama berstatus error bisa dikirim ulang tanpa dihapus terlebih dahulu', async () => {
    const mock = makeMockSupabase({ existingRows: [] });
    const saved: QueuedUploadItem[] = [];
    const deleted: string[] = [];
    const legacyFailedItem = makeQueueItem({
      id: 'up_legacy_rls',
      storagePath: 'wo-123/fat_pole_legacy.jpg',
      status: 'error',
      attempts: 3,
      lastError: 'Upload storage gagal: new row violates row-level security policy',
    });

    const res = await processUploadItem(legacyFailedItem, {
      supabase: mock.supabase,
      putQueuedUpload: async (next) => { saved.push(next); },
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, true);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].id, 'up_legacy_rls');
    assert.equal(saved[0].storagePath, 'wo-123/fat_pole_legacy.jpg');
    assert.equal(saved[0].attempts, 4);
    assert.equal(saved[0].lastError, null);
    assert.equal(mock.calls.uploadCalls[0].options.upsert, false);
    assert.equal(mock.calls.insertCalls.length, 1);
    assert.deepEqual(deleted, ['up_legacy_rls']);
  });

  await testCase('Error storage non-duplikat (mis. RLS 403) tetap gagal, tidak insert, dan item tetap di antrean', async () => {
    const mock = makeMockSupabase({
      uploadError: { statusCode: '403', message: 'new row violates row-level security policy' },
    });
    const saved: QueuedUploadItem[] = [];
    const deleted: string[] = [];
    const item = makeQueueItem({ attempts: 1 });

    const res = await processUploadItem(item, {
      supabase: mock.supabase,
      putQueuedUpload: async (next) => { saved.push(next); },
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /row-level security policy/i);
    assert.equal(mock.calls.selectCalls.length, 0);
    assert.equal(mock.calls.insertCalls.length, 0);
    assert.equal(deleted.length, 0);
    assert.equal(saved[saved.length - 1]?.status, 'error');
    assert.equal(saved[saved.length - 1]?.attempts, 2);
  });

  await testCase('Error saat cek storage_path menahan insert dan menjaga item di antrean', async () => {
    const mock = makeMockSupabase({
      uploadError: { statusCode: '409', error: 'Duplicate', message: 'already exists' },
      checkError: { message: 'timeout checking evidence' },
    });
    const saved: QueuedUploadItem[] = [];
    const deleted: string[] = [];
    const item = makeQueueItem();

    const res = await processUploadItem(item, {
      supabase: mock.supabase,
      putQueuedUpload: async (next) => { saved.push(next); },
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /cek data evidence gagal/i);
    assert.equal(mock.calls.insertCalls.length, 0);
    assert.equal(deleted.length, 0);
    assert.equal(saved[saved.length - 1]?.status, 'error');
  });

  await testCase('Signature dengan error storage 409/Duplicate selesai tanpa insert tabel evidence', async () => {
    const mock = makeMockSupabase({
      uploadError: { statusCode: '409', message: 'The resource already exists' },
    });
    const deleted: string[] = [];
    const sigItem = makeQueueItem({
      id: 'sig_1',
      itemType: 'signature',
      kind: null,
      slot: null,
      storagePath: 'wo-123/signature_1.png',
      contentType: 'image/png',
    });

    const res = await processUploadItem(sigItem, {
      supabase: mock.supabase,
      putQueuedUpload: async () => {},
      deleteQueuedUpload: async (id) => { deleted.push(id); },
    });

    assert.equal(res.ok, true);
    assert.equal(mock.calls.uploadCalls[0].options.upsert, false);
    assert.equal(mock.calls.selectCalls.length, 0);
    assert.equal(mock.calls.insertCalls.length, 0);
    assert.deepEqual(deleted, ['sig_1']);
  });

  await testCase('processUploadItem mengunci item yang sama agar tidak diunggah atau di-insert dua kali secara paralel', async () => {
    let uploadCalls = 0;
    let insertCalls = 0;
    const deleted: string[] = [];
    const slowSupabase = {
      storage: {
        from() {
          return {
            async upload(storagePath: string) {
              uploadCalls += 1;
              await new Promise((r) => setTimeout(r, 25));
              return { data: { path: storagePath }, error: null };
            },
          };
        },
      },
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async limit() {
                    await new Promise((r) => setTimeout(r, 10));
                    return { data: [], error: null };
                  },
                };
              },
            };
          },
          async insert() {
            insertCalls += 1;
            return { data: null, error: null };
          },
        };
      },
    };
    const item = makeQueueItem({ id: 'up_race_1', kind: 'checkin', slot: 'customer_house' });

    const [resA, resB] = await Promise.all([
      processUploadItem(item, {
        supabase: slowSupabase,
        putQueuedUpload: async () => {},
        deleteQueuedUpload: async (id) => { deleted.push(id); },
      }),
      processUploadItem(item, {
        supabase: slowSupabase,
        putQueuedUpload: async () => {},
        deleteQueuedUpload: async (id) => { deleted.push(id); },
      }),
    ]);

    assert.equal(resA.ok, true);
    assert.equal(resB.ok, true);
    assert.equal(uploadCalls, 1);
    assert.equal(insertCalls, 1);
    assert.deepEqual(deleted, ['up_race_1']);
  });

  await testCase('submitOrQueueReport menolak antrean Unsuccess baru bila <3/3 foto, menerima bila dilengkapi foto antrean offline, dan tidak menyertakan kunci action_taken', async () => {
    const queuedReports: QueuedReportItem[] = [];
    const baseParams = {
      woId: 'wo-unsuccess-1',
      woNumber: 'WO-U-1',
      pResult: 'pending' as ReportResultType,
      pNote: 'Rumah terkunci',
      pDate: null,
      reasonId: 'p1',
      materials: 'Dropcore 40m',
      opmDbm: -19.5,
      snOnt: 'ZTE123',
      signatureBlob: null,
      pendingUploadIdsForWo: [],
    };

    const blocked = await submitOrQueueReport(
      { ...baseParams, hasCheckin: true, hasFatPole: false, hasFatAttenuation: false },
      {
        getAllQueuedUploads: async () => [],
        putQueuedReport: async (r) => { queuedReports.push(r); },
        emitSyncSnapshot: async () => {},
        deleteDraft: async () => {},
        isOnline: false,
        isConfigured: true,
      },
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.queuedOffline, false);
    assert.match(blocked.error ?? '', /1\/3/);
    assert.match(blocked.error ?? '', /FAT Pole/);
    assert.match(blocked.error ?? '', /Redaman FAT/);
    assert.equal(queuedReports.length, 0);

    // Dilengkapi foto FAT Pole & Redaman FAT dari antrean offline -> berhasil antre & tanpa kunci action_taken
    const queuedFatPole = makeQueueItem({
      id: 'q-fp',
      woId: 'wo-unsuccess-1',
      itemType: 'evidence',
      kind: 'evidence',
      slot: 'fat_pole',
    });
    const queuedFatAtt = makeQueueItem({
      id: 'q-fa',
      woId: 'wo-unsuccess-1',
      itemType: 'evidence',
      kind: 'evidence',
      slot: 'fat_attenuation',
    });
    const allowed = await submitOrQueueReport(
      { ...baseParams, hasCheckin: true, hasFatPole: false, hasFatAttenuation: false },
      {
        getAllQueuedUploads: async () => [queuedFatPole, queuedFatAtt],
        putQueuedReport: async (r) => { queuedReports.push(r); },
        emitSyncSnapshot: async () => {},
        deleteDraft: async () => {},
        isOnline: false,
        isConfigured: true,
      },
    );
    assert.equal(allowed.ok, true);
    assert.equal(allowed.queuedOffline, true);
    assert.equal(queuedReports.length, 1);
    assert.equal('action_taken' in queuedReports[0].pExtra, false);
  });

  await testCase('processReportItem tetap mengirim laporan antrean lama beserta action_taken tanpa penolakan', async () => {
    const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const deletedReports: string[] = [];
    const deletedDrafts: string[] = [];
    const legacySupabase = {
      async rpc(name: string, args: Record<string, unknown>) {
        rpcCalls.push({ name, args });
        return { data: null, error: null };
      },
    };
    const legacyReport: QueuedReportItem = {
      id: 'rep_legacy_1',
      woId: 'wo-legacy',
      woNumber: 'WO-LEG-1',
      pWo: 'wo-legacy',
      pResult: 'pending',
      pNote: 'Laporan lama sebelum wajib 3 foto',
      pDate: null,
      pExtra: {
        reason_id: 'p1',
        action_taken: 'Pengecekan kabel lama',
        materials: 'Dropcore 20m',
        opm_dbm: -18,
        sn_ont: 'ZTEOLD',
        signature_path: null,
      } as SubmitReportExtra,
      dependsOnUploadIds: [],
      signatureQueueId: null,
      capturedAtIso: '2026-12-22T00:00:00.000Z',
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: '2026-12-22T00:00:00.000Z',
    };

    const res = await processReportItem(legacyReport, new Set(), {
      supabase: legacySupabase,
      putQueuedReport: async () => {},
      deleteQueuedReport: async (id) => { deletedReports.push(id); },
      deleteDraft: async (woId) => { deletedDrafts.push(woId); },
    });

    assert.equal(res.ok, true);
    assert.equal(res.deferred, false);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].name, 'submit_report');
    assert.deepEqual(rpcCalls[0].args.p_extra, legacyReport.pExtra);
    assert.equal(
      (rpcCalls[0].args.p_extra as unknown as Record<string, unknown>).action_taken,
      'Pengecekan kabel lama',
    );
    assert.deepEqual(deletedReports, ['rep_legacy_1']);
    assert.deepEqual(deletedDrafts, ['wo-legacy']);
  });

  const baseFooterProps = {
    locked: false,
    mandatoryFilled: 3,
    mandatoryTotal: 3,
    totalFilled: 4,
    totalSlots: 9,
    onCheckin: () => {},
    onScanBarcode: () => {},
    onCompleted: () => {},
    onUnsuccess: () => {},
    onBack: () => {},
  };

  await testCase('WoActionFooter: tanpa laporan antrean & foto 3/3, COMPLETED (hijau aktif) & UNSUCCESS tampil 44px sama lebar tanpa baris Foto Wajib', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, {
        ...baseFooterProps,
        hasCheckin: true,
        hasFatPole: true,
        hasFatAttenuation: true,
        hasQueuedReport: false,
      }),
    );
    assert.equal(html.includes('Foto Wajib'), false);
    assert.equal(html.includes('Syarat foto lengkap'), false);
    assert.equal(html.includes('Lengkapi foto wajib'), false);
    assert.equal(html.includes('Laporan menunggu sinkron'), false);
    assert.equal(html.includes('Scan barcode SN ONT'), true);
    assert.equal(html.includes('w-[44px] h-[44px]'), true);
    assert.equal(html.includes('pt-[10px]'), true);
    assert.equal(html.includes('pb-[10px]'), true);
    const completedTag = extractButtonOpeningTag(html, 'COMPLETED');
    const unsuccessTag = extractButtonOpeningTag(html, 'UNSUCCESS');
    assert.equal(hasDisabledAttribute(completedTag), false);
    assert.equal(completedTag.includes('bg-status-done'), true);
    assert.equal(completedTag.includes('h-[44px]'), true);
    assert.equal(completedTag.includes('text-[14px]'), true);
    assert.equal(completedTag.includes('rounded-[12px]'), true);
    assert.equal(completedTag.includes('flex-1 basis-0'), true);
    assert.equal(hasDisabledAttribute(unsuccessTag), false);
    assert.equal(unsuccessTag.includes('h-[44px]'), true);
    assert.equal(unsuccessTag.includes('text-[14px]'), true);
    assert.equal(unsuccessTag.includes('rounded-[12px]'), true);
    assert.equal(unsuccessTag.includes('flex-1 basis-0'), true);
  });

  await testCase('WoActionFooter: foto wajib belum lengkap (<3/3), COMPLETED tampil disabled abu-abu (#D1D5DB/#6B7280) tanpa glow/bayangan, UNSUCCESS tetap aktif', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, {
        ...baseFooterProps,
        hasCheckin: true,
        hasFatPole: true,
        hasFatAttenuation: false,
        mandatoryFilled: 2,
        mandatoryTotal: 3,
        hasQueuedReport: false,
      }),
    );
    assert.equal(html.includes('Foto Wajib'), false);
    assert.equal(html.includes('Scan barcode SN ONT'), true);
    const completedTag = extractButtonOpeningTag(html, 'COMPLETED');
    assert.equal(hasDisabledAttribute(completedTag), true);
    assert.equal(completedTag.includes('bg-[#D1D5DB]'), true);
    assert.equal(completedTag.includes('text-[#6B7280]'), true);
    assert.equal(completedTag.includes('shadow-none'), true);
    assert.equal(completedTag.includes('glow-btn'), false);
    assert.equal(completedTag.includes('btn-press'), false);
    const unsuccessTag = extractButtonOpeningTag(html, 'UNSUCCESS');
    assert.equal(hasDisabledAttribute(unsuccessTag), false);
    assert.equal(unsuccessTag.includes('flex-1 basis-0'), true);
  });

  await testCase('WoActionFooter: jika ada laporan antrean (sudah check-in), COMPLETED & UNSUCCESS disembunyikan dan tampil pesan', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, { ...baseFooterProps, hasCheckin: true, hasQueuedReport: true }),
    );
    assert.equal(html.includes('Laporan menunggu sinkron'), true);
    assert.equal(html.includes('Scan barcode SN ONT'), true);
    assert.equal(html.includes('COMPLETED'), false);
    assert.equal(html.includes('UNSUCCESS'), false);
  });

  await testCase('WoActionFooter: jika ada laporan antrean (belum check-in), COMPLETED & UNSUCCESS disembunyikan dan tampil pesan', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, { ...baseFooterProps, hasCheckin: false, hasQueuedReport: true }),
    );
    assert.equal(html.includes('Laporan menunggu sinkron'), true);
    assert.equal(html.includes('COMPLETED'), false);
    assert.equal(html.includes('UNSUCCESS'), false);
  });

  await testCase('WoActionFooter: selama data foto masih dimuat, COMPLETED tampil abu-abu disabled dan UNSUCCESS tetap aktif', () => {
    const htmlPre = renderToStaticMarkup(
      React.createElement(WoActionFooter, {
        ...baseFooterProps,
        hasCheckin: false,
        evidenceLoading: true,
      }),
    );
    const preCompletedTag = extractButtonOpeningTag(htmlPre, 'COMPLETED');
    assert.equal(hasDisabledAttribute(preCompletedTag), true);
    assert.equal(preCompletedTag.includes('bg-[#D1D5DB]'), true);
    assert.equal(preCompletedTag.includes('text-[#6B7280]'), true);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPre, 'UNSUCCESS')), false);
    assert.equal(htmlPre.includes('Scan barcode SN ONT'), true);

    const htmlPost = renderToStaticMarkup(
      React.createElement(WoActionFooter, {
        ...baseFooterProps,
        hasCheckin: true,
        hasFatPole: true,
        hasFatAttenuation: true,
        evidenceLoading: true,
      }),
    );
    const postCompletedTag = extractButtonOpeningTag(htmlPost, 'COMPLETED');
    assert.equal(hasDisabledAttribute(postCompletedTag), true);
    assert.equal(postCompletedTag.includes('bg-[#D1D5DB]'), true);
    assert.equal(postCompletedTag.includes('text-[#6B7280]'), true);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(htmlPost, 'UNSUCCESS')), false);
    assert.equal(htmlPost.includes('Scan barcode SN ONT'), true);
  });

  await testCase('WoActionFooter: saat WO locked, kedua tombol disembunyikan dan tombol Kembali tampil', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, {
        ...baseFooterProps,
        hasCheckin: true,
        hasFatPole: true,
        hasFatAttenuation: true,
        locked: true,
      }),
    );
    assert.equal(html.includes('COMPLETED'), false);
    assert.equal(html.includes('UNSUCCESS'), false);
    assert.equal(html.includes('Kembali'), true);
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
