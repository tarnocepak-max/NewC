import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WoActionFooter } from '../src/components/installer/detail/WoActionFooter.js';
import type { QueuedUploadItem } from '../src/types/app.js';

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
  const { isStorageDuplicateError, processUploadItem } = await loadInstallerOps();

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

  await testCase('WoActionFooter: tanpa laporan antrean, COMPLETED & UNSUCCESS aktif', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, { ...baseFooterProps, hasCheckin: true, hasQueuedReport: false }),
    );
    assert.equal(html.includes('Laporan menunggu sinkron'), false);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'COMPLETED')), false);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'UNSUCCESS')), false);
  });

  await testCase('WoActionFooter: jika ada laporan antrean (sudah check-in), COMPLETED & UNSUCCESS nonaktif dan tampil pesan', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, { ...baseFooterProps, hasCheckin: true, hasQueuedReport: true }),
    );
    assert.equal(html.includes('Laporan menunggu sinkron'), true);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'COMPLETED')), true);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'UNSUCCESS')), true);
  });

  await testCase('WoActionFooter: jika ada laporan antrean (belum check-in), UNSUCCESS nonaktif dan tampil pesan', () => {
    const html = renderToStaticMarkup(
      React.createElement(WoActionFooter, { ...baseFooterProps, hasCheckin: false, hasQueuedReport: true }),
    );
    assert.equal(html.includes('Laporan menunggu sinkron'), true);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'CHECK IN')), false);
    assert.equal(hasDisabledAttribute(extractButtonOpeningTag(html, 'UNSUCCESS')), true);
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
