import assert from 'node:assert/strict';
import {
  deleteDraft,
  deleteQueuedReport,
  deleteQueuedUpload,
  getAllDrafts,
  getAllQueuedReports,
  getAllQueuedUploads,
  getDraftByWoId,
  getQueuedUploadsForWo,
  putQueuedReport,
  putQueuedUpload,
  saveDraft,
} from '../src/lib/installerDb.ts';
import type { InstallerWoDraft, QueuedReportItem, QueuedUploadItem } from '../src/types/app.ts';

function createFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const keyPaths = new Map<string, string>();

  const makeRequest = (exec: () => unknown) => {
    const req: {
      result?: unknown;
      error?: unknown;
      onsuccess?: (() => void) | null;
      onerror?: (() => void) | null;
    } = {};
    queueMicrotask(() => {
      try {
        req.result = exec();
        req.onsuccess?.();
      } catch (err) {
        req.error = err;
        req.onerror?.();
      }
    });
    return req;
  };

  const makeDb = () => ({
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore(name: string, opts: { keyPath: string }) {
      const storeMap = new Map<string, unknown>();
      stores.set(name, storeMap);
      keyPaths.set(name, opts.keyPath);
      return { createIndex() {} };
    },
    transaction(storeName: string) {
      const map = stores.get(storeName)!;
      const kp = keyPaths.get(storeName)!;
      let pending = 0;
      let aborted = false;
      let finishScheduled = false;
      const maybeFinish = () => {
        if (aborted || pending > 0 || finishScheduled) return;
        finishScheduled = true;
        queueMicrotask(() => {
          if (!aborted && pending === 0) tx.oncomplete?.();
        });
      };
      const trackRequest = (exec: () => unknown) => {
        pending++;
        const req: {
          result?: unknown;
          error?: unknown;
          onsuccess?: (() => void) | null;
          onerror?: (() => void) | null;
        } = {};
        queueMicrotask(() => {
          if (aborted) {
            pending--;
            return;
          }
          try {
            req.result = exec();
            req.onsuccess?.();
          } catch (err) {
            req.error = err;
            req.onerror?.();
          } finally {
            pending--;
            finishScheduled = false;
            maybeFinish();
          }
        });
        return req;
      };
      const tx: {
        oncomplete?: (() => void) | null;
        onerror?: (() => void) | null;
        onabort?: (() => void) | null;
        error?: unknown;
        abort: () => void;
        objectStore: () => unknown;
      } = {
        abort() {
          if (aborted) return;
          aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
        objectStore: () => ({
          get: (key: string) => trackRequest(() => map.get(key)),
          getAll: () => trackRequest(() => Array.from(map.values())),
          put: (value: Record<string, unknown>) =>
            trackRequest(() => {
              map.set(String(value[kp]), structuredClone(value));
              return value[kp];
            }),
          delete: (key: string) =>
            trackRequest(() => {
              map.delete(key);
              return undefined;
            }),
        }),
      };
      void makeRequest;
      return tx;
    },
  });

  const db = makeDb();
  return {
    stores,
    indexedDB: {
      open() {
        const req: {
          result?: unknown;
          error?: unknown;
          onupgradeneeded?: (() => void) | null;
          onsuccess?: (() => void) | null;
          onerror?: (() => void) | null;
        } = {};
        queueMicrotask(() => {
          req.result = db;
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
    },
  };
}

function makeDraft(woId: string, userId?: string): InstallerWoDraft {
  return {
    woId,
    ...(userId !== undefined ? { userId } : {}),
    step: 'detail',
    snOnt: 'SN-1',
    opmDbm: '-19',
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
    updatedAt: '2026-12-29T01:00:00.000Z',
  };
}

function makeUpload(id: string, woId: string, userId?: string): QueuedUploadItem {
  return {
    id,
    woId,
    ...(userId !== undefined ? { userId } : {}),
    woNumber: `WO-${woId}`,
    itemType: 'evidence',
    kind: 'evidence',
    slot: 'fat_pole',
    storagePath: `${woId}/${id}.jpg`,
    contentType: 'image/jpeg',
    blob: new Blob(['img'], { type: 'image/jpeg' }),
    lat: null,
    lng: null,
    accuracyM: null,
    meta: {},
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: '2026-12-29T01:00:00.000Z',
  };
}

function makeReport(id: string, woId: string, userId?: string): QueuedReportItem {
  return {
    id,
    woId,
    ...(userId !== undefined ? { userId } : {}),
    woNumber: `WO-${woId}`,
    pWo: woId,
    pResult: 'done',
    pNote: 'ok',
    pDate: null,
    pExtra: { reason_id: null, materials: null, opm_dbm: null, sn_ont: null, signature_path: null },
    dependsOnUploadIds: [],
    signatureQueueId: null,
    capturedAtIso: '2026-12-29T01:00:00.000Z',
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: '2026-12-29T01:00:00.000Z',
  };
}

async function runTests(): Promise<void> {
  const fake = createFakeIndexedDb();
  (globalThis as Record<string, unknown>).indexedDB = fake.indexedDB;

  // Seed legacy unscoped records directly into IndexedDB stores
  const legacyDraft = makeDraft('wo-legacy');
  const legacyUpload = makeUpload('up-legacy', 'wo-legacy');
  const legacyReport = makeReport('rep-legacy', 'wo-legacy');

  // Ensure DB is opened & stores created
  assert.deepEqual(await getAllDrafts('user-a'), []);
  fake.stores.get('drafts')!.set('wo-legacy', legacyDraft);
  fake.stores.get('upload_queue')!.set('up-legacy', legacyUpload);
  fake.stores.get('report_queue')!.set('rep-legacy', legacyReport);

  // Save records for user-a and user-b
  await saveDraft(makeDraft('wo-a', 'user-a'));
  await saveDraft(makeDraft('wo-b', 'user-b'));
  await putQueuedUpload(makeUpload('up-a', 'wo-a', 'user-a'));
  await putQueuedUpload(makeUpload('up-b', 'wo-b', 'user-b'));
  await putQueuedReport(makeReport('rep-a', 'wo-a', 'user-a'));
  await putQueuedReport(makeReport('rep-b', 'wo-b', 'user-b'));

  // 1. Scoped reads return ONLY active user's items (never other users, never legacy)
  assert.deepEqual((await getAllDrafts('user-a')).map((d) => d.woId), ['wo-a']);
  assert.deepEqual((await getAllDrafts('user-b')).map((d) => d.woId), ['wo-b']);
  assert.equal(await getDraftByWoId('wo-a', 'user-b'), null);
  assert.equal(await getDraftByWoId('wo-legacy', 'user-a'), null);

  assert.deepEqual((await getAllQueuedUploads('user-a')).map((u) => u.id), ['up-a']);
  assert.deepEqual((await getAllQueuedUploads('user-b')).map((u) => u.id), ['up-b']);
  assert.deepEqual((await getQueuedUploadsForWo('wo-legacy', 'user-a')).map((u) => u.id), []);

  assert.deepEqual((await getAllQueuedReports('user-a')).map((r) => r.id), ['rep-a']);
  assert.deepEqual((await getAllQueuedReports('user-b')).map((r) => r.id), ['rep-b']);

  // 2. Empty/logged-out userId sees nothing and leaves IndexedDB untouched
  assert.deepEqual(await getAllDrafts(null), []);
  assert.deepEqual(await getAllQueuedUploads(null), []);
  assert.deepEqual(await getAllQueuedReports(null), []);
  assert.equal(fake.stores.get('drafts')!.size, 3);
  assert.equal(fake.stores.get('upload_queue')!.size, 3);
  assert.equal(fake.stores.get('report_queue')!.size, 3);

  // 3. Writes without userId must be rejected
  await assert.rejects(() => saveDraft(makeDraft('wo-no-owner')));
  await assert.rejects(() => putQueuedUpload(makeUpload('up-no-owner', 'wo-no-owner')));
  await assert.rejects(() => putQueuedReport(makeReport('rep-no-owner', 'wo-no-owner')));

  // 4. Cannot overwrite legacy or another user's draft with same woId
  await assert.rejects(() => saveDraft(makeDraft('wo-legacy', 'user-a')));
  await assert.rejects(() => saveDraft(makeDraft('wo-a', 'user-b')));

  // 5. Deletes scoped by userId must NOT delete legacy or another user's records
  await deleteDraft('wo-legacy', 'user-a');
  await deleteDraft('wo-a', 'user-b');
  await deleteQueuedUpload('up-legacy', 'user-a');
  await deleteQueuedUpload('up-a', 'user-b');
  await deleteQueuedReport('rep-legacy', 'user-a');
  await deleteQueuedReport('rep-a', 'user-b');
  assert.equal(fake.stores.get('drafts')!.has('wo-legacy'), true);
  assert.equal(fake.stores.get('drafts')!.has('wo-a'), true);
  assert.equal(fake.stores.get('upload_queue')!.has('up-legacy'), true);
  assert.equal(fake.stores.get('upload_queue')!.has('up-a'), true);
  assert.equal(fake.stores.get('report_queue')!.has('rep-legacy'), true);
  assert.equal(fake.stores.get('report_queue')!.has('rep-a'), true);

  // 6. Owner can delete their own records
  await deleteDraft('wo-a', 'user-a');
  await deleteQueuedUpload('up-a', 'user-a');
  await deleteQueuedReport('rep-a', 'user-a');
  assert.equal(fake.stores.get('drafts')!.has('wo-a'), false);
  assert.equal(fake.stores.get('upload_queue')!.has('up-a'), false);
  assert.equal(fake.stores.get('report_queue')!.has('rep-a'), false);
  // Legacy & user-b remain untouched
  assert.equal(fake.stores.get('drafts')!.has('wo-legacy'), true);
  assert.equal(fake.stores.get('drafts')!.has('wo-b'), true);

  console.log('installer-queue-user-scope.test.ts: PASS');
}

await runTests();
