import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  CheckinWorkflowStatus,
  EvidenceRecord,
  InstallerWoDraft,
  QueuedUploadItem,
  WorkOrderRow,
} from '../src/types/app.js';

interface TestModule {
  resolveCheckinWorkflowStatus: (params: {
    woId: string;
    remoteEvidence: EvidenceRecord[];
    queuedUploads: QueuedUploadItem[];
    reconciling?: boolean;
  }) => {
    status: CheckinWorkflowStatus;
    confirmed: boolean;
    pending: boolean;
    failed: boolean;
    latestError: string | null;
  };
  WoActionFooter: React.ComponentType<Record<string, unknown>>;
  WoStatusBanners: React.ComponentType<Record<string, unknown>>;
  WoCheckinCard: React.ComponentType<Record<string, unknown>>;
  WoUnsuccessModal: React.ComponentType<Record<string, unknown>>;
  submitOrQueueReport: (
    params: Record<string, unknown>,
    deps?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; queuedOffline: boolean; error: string | null }>;
  isNetworkLikeError: (err: unknown) => boolean;
}

async function withModules<T>(fn: (mod: TestModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.mandatory-checkin.tmp.mjs');
  const entry = `
    export { resolveCheckinWorkflowStatus } from ${JSON.stringify(path.resolve('src/components/installer/detail/woDetailUtils.ts'))};
    export { WoActionFooter } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoActionFooter.tsx'))};
    export { WoStatusBanners } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoStatusBanners.tsx'))};
    export { WoCheckinCard } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoCheckinCard.tsx'))};
    export { WoUnsuccessModal } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoUnsuccessModal.tsx'))};
    export { submitOrQueueReport, isNetworkLikeError } from ${JSON.stringify(path.resolve('src/lib/installerOps.ts'))};
  `;
  await build({
    stdin: { contents: entry, resolveDir: path.resolve('.'), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    plugins: [
      {
        name: 'stub-sync-status-banner',
        setup(buildApi) {
          buildApi.onResolve({ filter: /^\.\.\/SyncStatusBanner$/ }, () => ({
            path: 'sync-status-banner-stub',
            namespace: 'stub',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: `export function SyncStatusBanner() { return null; }`,
            loader: 'js',
          }));
        },
      },
    ],
    define: { 'import.meta.env': '{}' },
  });
  try {
    const mod = (await import(pathToFileURL(outFile).href)) as TestModule;
    return await fn(mod);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function makeOrder(id = 'wo-1'): WorkOrderRow {
  return {
    id,
    ticketCode: `WO-${id}`,
    customerId: 'CUST-1',
    customerName: 'Budi',
    phone1: '08123456789',
    phone2: '',
    phone3: '',
    address: 'Jl. Test',
    streetAlt: '',
    clusterName: 'Cluster A',
    area: 'Jakarta',
    fdtCode: 'FDT-1',
    fatCode: 'FAT-1',
    slotTime: '09:00-12:00',
    source: 'Internal',
    serviceType: 'Install',
    contractor: 'Mitra',
    installer: 'Teknisi A',
    installerId: 'inst-1',
    status: 'On Progress',
    scheduledAt: '2026-12-27',
    updatedAt: '2026-12-27T01:00:00.000Z',
  };
}

function makeDraft(woId = 'wo-1'): InstallerWoDraft {
  return {
    woId,
    step: 'detail',
    snOnt: '',
    opmDbm: '',
    actionTaken: '',
    materials: '',
    result: 'pending',
    reasonId: 'r1',
    rescheduleDate: '',
    note: 'Kendala lapangan',
    speedtestDownload: '',
    speedtestUpload: '',
    speedtestPing: '',
    signatureBlob: null,
    signatureUpdatedAt: null,
    updatedAt: '2026-12-27T01:00:00.000Z',
  };
}

function makeRemoteCheckin(woId: string): EvidenceRecord {
  return {
    id: `ev-${woId}`,
    woId,
    kind: 'checkin',
    slot: 'customer_house',
    storagePath: `${woId}/house.jpg`,
    lat: -6.2,
    lng: 106.8,
    accuracyM: 8,
    meta: { captured_at_iso: '2026-12-27T02:00:00.000Z' },
    createdAt: '2026-12-27T02:00:00.000Z',
  };
}

function makeQueuedCheckin(
  woId: string,
  status: 'pending' | 'uploading' | 'error',
  lastError: string | null = null,
): QueuedUploadItem {
  return {
    id: `q-${woId}-${status}`,
    woId,
    woNumber: `WO-${woId}`,
    itemType: 'evidence',
    kind: 'checkin',
    slot: 'customer_house',
    storagePath: `${woId}/queued.jpg`,
    contentType: 'image/jpeg',
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
    lat: -6.2,
    lng: 106.8,
    accuracyM: 10,
    meta: { captured_at_iso: '2026-12-27T02:00:00.000Z' },
    status,
    attempts: 1,
    lastError,
    createdAt: '2026-12-27T02:00:00.000Z',
  };
}

function hasDisabledAttribute(tag: string): boolean {
  const withoutClass = tag.replace(/\sclass="[^"]*"/g, '');
  return /\bdisabled(?:\s*=\s*"[^"]*"|\s|>|$)/.test(withoutClass);
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

async function main() {
  await withModules(async (mod) => {
    const baseFooter = {
      locked: false,
      hasQueuedReport: false,
      mandatoryFilled: 0,
      mandatoryTotal: 3,
      totalFilled: 0,
      totalSlots: 9,
      onCheckin: () => {},
      onScanBarcode: () => {},
      onCompleted: () => {},
      onUnsuccess: () => {},
      onBack: () => {},
    };

    await testCase('Edge 1 & 2: WO tanpa Check-in (termasuk setelah refresh/loading) menyembunyikan UNSUCCESS dan menampilkan hanya CHECK IN penuh', () => {
      const state = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [],
        queuedUploads: [],
      });
      assert.equal(state.status, 'NOT_CHECKED_IN');
      assert.equal(state.confirmed, false);

      const htmlIdle = renderToStaticMarkup(
        React.createElement(mod.WoActionFooter, {
          ...baseFooter,
          hasCheckin: false,
          checkinStatus: 'NOT_CHECKED_IN',
          evidenceLoading: false,
        }),
      );
      assert.equal(htmlIdle.includes('UNSUCCESS'), false);
      assert.equal(htmlIdle.includes('COMPLETED'), false);
      assert.equal(htmlIdle.includes('CHECK IN'), true);
      assert.equal(htmlIdle.includes('w-full'), true);
      assert.equal(htmlIdle.includes('mj-btn-glass-primary'), true);

      const htmlLoading = renderToStaticMarkup(
        React.createElement(mod.WoActionFooter, {
          ...baseFooter,
          hasCheckin: false,
          checkinStatus: 'NOT_CHECKED_IN',
          evidenceLoading: true,
        }),
      );
      assert.equal(htmlLoading.includes('UNSUCCESS'), false);
      assert.equal(htmlLoading.includes('Memeriksa Check-In'), true);
    });

    await testCase('Edge 4 & 9: Check-in gagal atau antrean offline (pending/uploading) tidak mengaktifkan UNSUCCESS dan tidak menandai Check-in selesai', () => {
      const pending = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [],
        queuedUploads: [makeQueuedCheckin('wo-1', 'pending')],
      });
      assert.equal(pending.status, 'CHECKIN_PENDING');
      assert.equal(pending.confirmed, false);

      const uploading = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [],
        queuedUploads: [makeQueuedCheckin('wo-1', 'uploading')],
      });
      assert.equal(uploading.status, 'CHECKIN_PENDING');
      assert.equal(uploading.confirmed, false);

      const failed = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [],
        queuedUploads: [makeQueuedCheckin('wo-1', 'error', 'Upload storage gagal')],
      });
      assert.equal(failed.status, 'CHECKIN_FAILED');
      assert.equal(failed.confirmed, false);
      assert.equal(failed.latestError, 'Upload storage gagal');

      const footerPending = renderToStaticMarkup(
        React.createElement(mod.WoActionFooter, {
          ...baseFooter,
          hasCheckin: false,
          checkinStatus: 'CHECKIN_PENDING',
        }),
      );
      assert.equal(footerPending.includes('UNSUCCESS'), false);
      assert.equal(footerPending.includes('Menunggu Konfirmasi'), true);

      const footerFailed = renderToStaticMarkup(
        React.createElement(mod.WoActionFooter, {
          ...baseFooter,
          hasCheckin: false,
          checkinStatus: 'CHECKIN_FAILED',
        }),
      );
      assert.equal(footerFailed.includes('UNSUCCESS'), false);
      assert.equal(footerFailed.includes('CHECK IN'), true);

      const cardPending = renderToStaticMarkup(
        React.createElement(mod.WoCheckinCard, {
          hasCheckin: false,
          checkinStatus: 'CHECKIN_PENDING',
          checkinStartIso: null,
          nowMs: Date.now(),
          entries: [{ source: 'queue', item: makeQueuedCheckin('wo-1', 'pending') }],
          evidenceLoading: false,
          evidenceError: null,
          locked: false,
          onOpenCheckinCamera: () => {},
        }),
      );
      assert.equal(cardPending.includes('checkin-pending-banner'), true);
      assert.equal(cardPending.includes('Check-In aktif'), false);

      const cardFailed = renderToStaticMarkup(
        React.createElement(mod.WoCheckinCard, {
          hasCheckin: false,
          checkinStatus: 'CHECKIN_FAILED',
          checkinStartIso: null,
          nowMs: Date.now(),
          entries: [{ source: 'queue', item: makeQueuedCheckin('wo-1', 'error', 'Timeout') }],
          evidenceLoading: false,
          evidenceError: null,
          locked: false,
          onOpenCheckinCamera: () => {},
        }),
      );
      assert.equal(cardFailed.includes('checkin-failed-banner'), true);
      assert.equal(cardFailed.includes('Check-In aktif'), false);

      const bannerPending = renderToStaticMarkup(
        React.createElement(mod.WoStatusBanners, {
          hasCheckin: false,
          checkinStatus: 'CHECKIN_PENDING',
          locked: false,
          revision: false,
          statusLabel: 'On Progress',
          queuedReport: null,
          feedback: null,
        }),
      );
      assert.equal(bannerPending.includes('Check-In Menunggu Konfirmasi'), true);

      const bannerFailed = renderToStaticMarkup(
        React.createElement(mod.WoStatusBanners, {
          hasCheckin: false,
          checkinStatus: 'CHECKIN_FAILED',
          locked: false,
          revision: false,
          statusLabel: 'On Progress',
          queuedReport: null,
          feedback: null,
        }),
      );
      assert.equal(bannerFailed.includes('Check-In Gagal'), true);
    });

    await testCase('Edge 5: Error timeout terdeteksi sebagai network-like & status reconciling menjaga CHECKIN_PENDING sampai terkonfirmasi', () => {
      assert.equal(mod.isNetworkLikeError('Request timed out'), true);
      assert.equal(mod.isNetworkLikeError('AbortError: signal aborted'), true);
      assert.equal(mod.isNetworkLikeError('Permission denied 42501'), false);

      const reconciling = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [],
        queuedUploads: [],
        reconciling: true,
      });
      assert.equal(reconciling.status, 'CHECKIN_PENDING');
      assert.equal(reconciling.confirmed, false);
    });

    await testCase('Edge 6, 7 & 8: Check-in terkonfirmasi membuka UNSUCCESS hanya untuk WO tersebut, WO lain tetap NOT_CHECKED_IN', () => {
      const wo1Confirmed = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-1',
        remoteEvidence: [makeRemoteCheckin('wo-1')],
        queuedUploads: [],
      });
      assert.equal(wo1Confirmed.status, 'CHECKIN_CONFIRMED');
      assert.equal(wo1Confirmed.confirmed, true);

      const wo2Unchecked = mod.resolveCheckinWorkflowStatus({
        woId: 'wo-2',
        remoteEvidence: [makeRemoteCheckin('wo-1')],
        queuedUploads: [makeQueuedCheckin('wo-1', 'pending')],
      });
      assert.equal(wo2Unchecked.status, 'NOT_CHECKED_IN');
      assert.equal(wo2Unchecked.confirmed, false);

      const footerConfirmed = renderToStaticMarkup(
        React.createElement(mod.WoActionFooter, {
          ...baseFooter,
          hasCheckin: true,
          checkinStatus: 'CHECKIN_CONFIRMED',
        }),
      );
      assert.equal(footerConfirmed.includes('UNSUCCESS'), true);
      assert.equal(footerConfirmed.includes('COMPLETED'), true);
      assert.equal(footerConfirmed.includes('Scan barcode SN ONT'), true);
    });

    await testCase('Edge 3 & 9 (queue): submitOrQueueReport dan WoUnsuccessModal menolak Unsuccess bila Check-in hanya ada di antrean offline', async () => {
      let savedCount = 0;
      const queuedCheckin = makeQueuedCheckin('wo-1', 'pending');
      const queuedFatPole = { ...makeQueuedCheckin('wo-1', 'pending'), id: 'q-fp', kind: 'evidence' as const, slot: 'fat_pole' };
      const queuedFatAtt = { ...makeQueuedCheckin('wo-1', 'pending'), id: 'q-fa', kind: 'evidence' as const, slot: 'fat_attenuation' };

      const blocked = await mod.submitOrQueueReport(
        {
          woId: 'wo-1',
          woNumber: 'WO-1',
          pResult: 'pending',
          pNote: 'Rumah tutup',
          pDate: null,
          reasonId: 'r1',
          materials: null,
          opmDbm: null,
          snOnt: null,
          signatureBlob: null,
          pendingUploadIdsForWo: [],
          hasCheckin: false,
          hasFatPole: true,
          hasFatAttenuation: true,
        },
        {
          getAllQueuedUploads: async () => [queuedCheckin, queuedFatPole, queuedFatAtt],
          putQueuedReport: async () => { savedCount += 1; },
          emitSyncSnapshot: async () => {},
          deleteDraft: async () => {},
          isOnline: false,
          isConfigured: true,
        },
      );
      assert.equal(blocked.ok, false);
      assert.equal(blocked.queuedOffline, false);
      assert.equal(savedCount, 0);
      assert.match(blocked.error ?? '', /Check-in wajib dikonfirmasi/i);

      const modalHtml = renderToStaticMarkup(
        React.createElement(mod.WoUnsuccessModal, {
          open: true,
          order: makeOrder('wo-1'),
          draft: makeDraft('wo-1'),
          hasCheckin: false,
          hasFatPole: true,
          hasFatAttenuation: true,
          checkinEntries: [{ source: 'queue', item: queuedCheckin }],
          fatPoleEntries: [],
          fatAttenuationEntries: [],
          locked: false,
          hasQueuedReport: false,
          isOnline: true,
          submitting: false,
          droplists: [{ id: 'r1', result: 'pending', reason: 'Tunggu pelanggan', remark: '', active: true }],
          filteredDroplists: [],
          droplistFromCache: false,
          selectedReason: null,
          onUpdateDraft: () => {},
          onSubmit: () => {},
          onClose: () => {},
        }),
      );
      const saveBtnMatch = modalHtml.match(/<button\b[^>]*data-testid="unsuccess-modal-save-btn"[^>]*>/);
      assert.ok(saveBtnMatch, 'Tombol Simpan Unsuccess tidak ditemukan');
      assert.equal(hasDisabledAttribute(saveBtnMatch[0]), true);
      assert.equal(modalHtml.includes('Wajib 2/3'), true);
    });

    await testCase('Wiring statis: SQL RPC guard, InstallerWoFlow read-only, dan tidak ada bocor state', async () => {
      const [sqlSrc, flowSrc] = await Promise.all([
        fs.readFile(path.resolve('supabase/migrations/20261227_installer_mandatory_checkin_submit_report.sql'), 'utf8'),
        fs.readFile(path.resolve('src/components/installer/InstallerWoFlow.tsx'), 'utf8'),
      ]);
      assert.ok(sqlSrc.includes('assert_installer_checkin_before_unsuccess'));
      assert.ok(sqlSrc.includes("v_role <> 'installer'"));
      assert.ok(sqlSrc.includes('v_installer_id <> v_uid'));
      assert.ok(sqlSrc.includes("ERRCODE = '42501'"));
      assert.ok(sqlSrc.includes("lower(btrim(e.kind::text)) = 'checkin'"));
      assert.ok(sqlSrc.includes('SET search_path = public, pg_temp'));
      assert.ok(sqlSrc.includes('SECURITY INVOKER'));
      assert.ok(sqlSrc.includes('REVOKE ALL ON FUNCTION public.assert_installer_checkin_before_unsuccess(uuid, text) FROM PUBLIC, anon;'));
      assert.ok(flowSrc.includes('const postCheckinReadOnly = statusMeta.locked || !state.hasCheckin;'));
      assert.ok(flowSrc.includes("state.checkinStatus !== 'CHECKIN_CONFIRMED'"));
    });
  });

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
