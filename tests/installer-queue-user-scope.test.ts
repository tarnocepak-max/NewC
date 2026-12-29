import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import {
  LEGACY_OWNER_USER_ID,
  claimLegacyItemsForWo,
  closeInstallerDb,
  deleteDraft,
  deleteQueuedReport,
  deleteQueuedUpload,
  getAllDrafts,
  getAllQueuedReports,
  getAllQueuedUploads,
  getCachedDroplists,
  getDraftByWoId,
  getLegacyOfflineData,
  getQueuedUploadsForWo,
  putQueuedReport,
  putQueuedUpload,
  saveDraft,
} from '../src/lib/installerDb.ts';
import type {
  DroplistItem,
  InstallerWoDraft,
  QueuedReportItem,
  QueuedUploadItem,
} from '../src/types/app.ts';

interface FakeStoreState {
  keyPath: string | string[];
  entries: Map<string, unknown>;
}

function serializeKey(key: unknown): string {
  if (Array.isArray(key)) return JSON.stringify(key);
  return JSON.stringify(String(key ?? ''));
}

function extractKey(keyPath: string | string[], value: Record<string, unknown>): string {
  if (Array.isArray(keyPath)) {
    const tuple = keyPath.map((part) => value[part]);
    for (const seg of tuple) {
      if (seg === undefined || seg === null) {
        throw new Error(`Invalid composite key segment: ${String(seg)}`);
      }
    }
    return serializeKey(tuple);
  }
  const single = value[keyPath];
  if (single === undefined || single === null) {
    throw new Error(`Invalid keyPath value for ${keyPath}`);
  }
  return serializeKey(single);
}

function cloneSnapshot(stores: Map<string, FakeStoreState>): Map<string, FakeStoreState> {
  const next = new Map<string, FakeStoreState>();
  for (const [name, state] of stores.entries()) {
    const entries = new Map<string, unknown>();
    for (const [k, v] of state.entries.entries()) {
      entries.set(k, structuredClone(v));
    }
    next.set(name, {
      keyPath: Array.isArray(state.keyPath) ? [...state.keyPath] : state.keyPath,
      entries,
    });
  }
  return next;
}

function createFakeIndexedDb(options?: {
  initialVersion?: number;
  initialStores?: Map<string, FakeStoreState>;
  simulateBlocked?: boolean;
  failPutOnDraftStoreV2?: boolean;
}) {
  let version = options?.initialVersion ?? 0;
  let stores = options?.initialStores ? cloneSnapshot(options.initialStores) : new Map<string, FakeStoreState>();
  let failPutArmed = Boolean(options?.failPutOnDraftStoreV2);

  const makeStoreHandle = (
    name: string,
    getCurrentStores: () => Map<string, FakeStoreState>,
    scheduleOp: (exec: () => unknown) => FakeRequest,
    isUpgrade: boolean,
  ) => ({
    get keyPath() {
      return getCurrentStores().get(name)!.keyPath;
    },
    createIndex() {
      return {};
    },
    get: (key: unknown) =>
      scheduleOp(() => {
        const val = getCurrentStores().get(name)!.entries.get(serializeKey(key));
        return val === undefined ? undefined : structuredClone(val);
      }),
    getAll: () =>
      scheduleOp(() =>
        Array.from(getCurrentStores().get(name)!.entries.values()).map((v) => structuredClone(v)),
      ),
    count: () => scheduleOp(() => getCurrentStores().get(name)!.entries.size),
    put: (value: Record<string, unknown>) =>
      scheduleOp(() => {
        const store = getCurrentStores().get(name)!;
        if (isUpgrade && name === 'drafts' && failPutArmed) {
          failPutArmed = false;
          throw new Error('QuotaExceededError: simulated write failure during migration');
        }
        const k = extractKey(store.keyPath, value);
        store.entries.set(k, structuredClone(value));
        return k;
      }),
    delete: (key: unknown) =>
      scheduleOp(() => {
        getCurrentStores().get(name)!.entries.delete(serializeKey(key));
        return undefined;
      }),
  });

  type FakeRequest = {
    result?: unknown;
    error?: unknown;
    transaction?: FakeTx | null;
    onsuccess?: (() => void) | null;
    onerror?: (() => void) | null;
  };

  type FakeTx = {
    oncomplete?: (() => void) | null;
    onerror?: (() => void) | null;
    onabort?: (() => void) | null;
    error?: unknown;
    aborted: boolean;
    abort: () => void;
    objectStore: (storeName: string) => ReturnType<typeof makeStoreHandle>;
  };

  const makeTx = (
    targetStores: Map<string, FakeStoreState>,
    isUpgrade: boolean,
    onAbort?: () => void,
    onDone?: () => void,
  ): FakeTx => {
    const backup = cloneSnapshot(targetStores);
    let pending = 0;
    let finishScheduled = false;
    let finished = false;

    const finalize = () => {
      if (finished || tx.aborted || pending > 0) return;
      finished = true;
      onDone?.();
      tx.oncomplete?.();
    };

    const maybeFinish = () => {
      if (finished || tx.aborted || pending > 0 || finishScheduled) return;
      finishScheduled = true;
      queueMicrotask(() => {
        finishScheduled = false;
        finalize();
      });
    };

    const scheduleOp = (exec: () => unknown): FakeRequest => {
      pending += 1;
      const req: FakeRequest = {};
      queueMicrotask(() => {
        if (tx.aborted) {
          pending -= 1;
          return;
        }
        try {
          req.result = exec();
          req.onsuccess?.();
        } catch (err) {
          req.error = err;
          req.onerror?.();
        } finally {
          pending -= 1;
          maybeFinish();
        }
      });
      return req;
    };

    const tx: FakeTx = {
      aborted: false,
      abort() {
        if (tx.aborted || finished) return;
        tx.aborted = true;
        // Roll back ALL mutations in this transaction (exact IndexedDB atomicity)
        targetStores.clear();
        for (const [k, v] of backup.entries()) {
          targetStores.set(k, v);
        }
        queueMicrotask(() => {
          onAbort?.();
          tx.onabort?.();
        });
      },
      objectStore(storeName: string) {
        if (!targetStores.has(storeName)) {
          throw new Error(`ObjectStore not found: ${storeName}`);
        }
        return makeStoreHandle(storeName, () => targetStores, scheduleOp, isUpgrade);
      },
    };

    return tx;
  };

  let closedCount = 0;
  let activeUpgradeTx: FakeTx | null = null;

  const db = {
    onversionchange: null as (() => void) | null,
    close() {
      closedCount += 1;
    },
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore(name: string, opts: { keyPath: string | string[] }) {
      const store: FakeStoreState = {
        keyPath: Array.isArray(opts.keyPath) ? [...opts.keyPath] : opts.keyPath,
        entries: new Map(),
      };
      stores.set(name, store);
      if (activeUpgradeTx) {
        return activeUpgradeTx.objectStore(name);
      }
      return { createIndex() {} };
    },
    deleteObjectStore(name: string) {
      stores.delete(name);
    },
    transaction(storeNames: string | string[]) {
      void storeNames;
      return makeTx(stores, false);
    },
  };

  return {
    getVersion: () => version,
    getStores: () => stores,
    getClosedCount: () => closedCount,
    triggerVersionChange: () => db.onversionchange?.(),
    indexedDB: {
      open(_name: string, requestedVersion?: number) {
        const nextVersion = requestedVersion ?? Math.max(version, 1);
        const req: {
          result?: unknown;
          error?: unknown;
          transaction?: FakeTx | null;
          onupgradeneeded?: (() => void) | null;
          onblocked?: (() => void) | null;
          onsuccess?: (() => void) | null;
          onerror?: (() => void) | null;
        } = {};
        queueMicrotask(() => {
          if (options?.simulateBlocked) {
            req.onblocked?.();
            return;
          }
          if (nextVersion > version) {
            const prevVersion = version;
            const tx = makeTx(
              stores,
              true,
              () => {
                if (activeUpgradeTx === tx) activeUpgradeTx = null;
                // Upgrade aborted -> keep previous version intact
                version = prevVersion;
                req.error = new Error('AbortError: upgrade transaction aborted');
                req.onerror?.();
              },
              () => {
                if (activeUpgradeTx === tx) activeUpgradeTx = null;
                version = nextVersion;
                req.result = db;
                req.onsuccess?.();
              },
            );
            req.result = db;
            req.transaction = tx;
            activeUpgradeTx = tx;
            req.onupgradeneeded?.();
            // Flush empty upgrade (e.g. fresh DB v0 -> v2 with no getAll/put)
            queueMicrotask(() => {
              const s = stores.get('drafts');
              if (s && prevVersion === 0 && !tx.aborted) {
                if (activeUpgradeTx === tx) activeUpgradeTx = null;
                version = nextVersion;
                req.result = db;
                req.onsuccess?.();
              }
            });
            return;
          }
          req.result = db;
          req.onsuccess?.();
        });
        return req;
      },
    },
  };
}

function makeDraft(
  woId: string,
  userId?: string,
  overrides: Partial<InstallerWoDraft> = {},
): InstallerWoDraft {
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
    ...overrides,
  };
}

function makeUpload(id: string, woId: string, userId?: string, content = 'img'): QueuedUploadItem {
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
    blob: new Blob([content], { type: 'image/jpeg' }),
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

function buildPopulatedV1Stores(): Map<string, FakeStoreState> {
  const sigBlob = new Blob(['sig-bytes-v1'], { type: 'image/png' });
  const droplists: DroplistItem[] = [
    { id: 'd1', result: 'done', reason: 'Aktif', remark: 'OK', active: true },
  ];

  const drafts = new Map<string, unknown>();
  drafts.set(
    serializeKey('wo-legacy-shared'),
    makeDraft('wo-legacy-shared', undefined, {
      snOnt: 'SN-LEGACY-OLD',
      note: 'Catatan legacy',
      signatureBlob: sigBlob,
      signatureUpdatedAt: '2026-12-28T10:00:00.000Z',
    }),
  );
  drafts.set(
    serializeKey('wo-legacy-other'),
    makeDraft('wo-legacy-other', undefined, { snOnt: 'SN-OTHER-USER' }),
  );
  drafts.set(
    serializeKey('wo-owned-v1'),
    makeDraft('wo-owned-v1', 'user-a', { snOnt: 'SN-OWNED-A' }),
  );

  const uploads = new Map<string, unknown>();
  uploads.set(serializeKey('up-legacy-1'), makeUpload('up-legacy-1', 'wo-legacy-shared', undefined, 'photo-legacy-1'));
  uploads.set(serializeKey('up-legacy-other'), makeUpload('up-legacy-other', 'wo-legacy-other', undefined, 'photo-other'));
  uploads.set(serializeKey('up-owned-a'), makeUpload('up-owned-a', 'wo-owned-v1', 'user-a', 'photo-a'));

  const reports = new Map<string, unknown>();
  reports.set(serializeKey('rep-legacy-1'), makeReport('rep-legacy-1', 'wo-legacy-shared'));
  reports.set(serializeKey('rep-legacy-other'), makeReport('rep-legacy-other', 'wo-legacy-other'));

  const cache = new Map<string, unknown>();
  cache.set(serializeKey('active_droplists'), {
    key: 'active_droplists',
    items: droplists,
    cachedAt: '2026-12-28T00:00:00.000Z',
  });

  const stores = new Map<string, FakeStoreState>();
  stores.set('drafts', { keyPath: 'woId', entries: drafts });
  stores.set('upload_queue', { keyPath: 'id', entries: uploads });
  stores.set('report_queue', { keyPath: 'id', entries: reports });
  stores.set('droplists_cache', { keyPath: 'key', entries: cache });
  return stores;
}

async function runMigrationAndClaimTests(): Promise<void> {
  // TEST 1: Migrasi v1 -> v2 gagal -> data v1 & versi tetap utuh (rollback)
  {
    closeInstallerDb();
    const failFake = createFakeIndexedDb({
      initialVersion: 1,
      initialStores: buildPopulatedV1Stores(),
      failPutOnDraftStoreV2: true,
    });
    (globalThis as Record<string, unknown>).indexedDB = failFake.indexedDB;

    await assert.rejects(() => getLegacyOfflineData());
    assert.equal(failFake.getVersion(), 1, 'Versi DB harus tetap v1 saat migrasi gagal');
    const v1Drafts = failFake.getStores().get('drafts')!;
    assert.equal(v1Drafts.keyPath, 'woId', 'keyPath v1 harus tetap woId setelah rollback');
    assert.equal(v1Drafts.entries.size, 3, 'Semua 3 draft v1 harus tetap utuh');
    const preservedSig = (v1Drafts.entries.get(serializeKey('wo-legacy-shared')) as InstallerWoDraft)
      .signatureBlob;
    assert.equal(await preservedSig!.text(), 'sig-bytes-v1');
    assert.equal(failFake.getStores().get('upload_queue')!.entries.size, 3);
    assert.equal(failFake.getStores().get('report_queue')!.entries.size, 2);
  }

  // TEST 2: Tab lama menahan upgrade (onblocked) -> pesan jelas & DB tidak rusak
  {
    closeInstallerDb();
    const blockedFake = createFakeIndexedDb({
      initialVersion: 1,
      initialStores: buildPopulatedV1Stores(),
      simulateBlocked: true,
    });
    (globalThis as Record<string, unknown>).indexedDB = blockedFake.indexedDB;

    await assert.rejects(
      () => getLegacyOfflineData(),
      /tab MoraJaws lama/i,
    );
    assert.equal(blockedFake.getVersion(), 1);
    assert.equal(blockedFake.getStores().get('drafts')!.entries.size, 3);
  }

  // TEST 3: Migrasi v1 -> v2 sukses tanpa kehilangan 1 record atau Blob pun + onversionchange
  const fake = createFakeIndexedDb({
    initialVersion: 1,
    initialStores: buildPopulatedV1Stores(),
  });
  closeInstallerDb();
  (globalThis as Record<string, unknown>).indexedDB = fake.indexedDB;

  const legacyBefore = await getLegacyOfflineData();
  assert.equal(fake.getVersion(), 2, 'DB harus ter-upgrade ke v2');
  assert.deepEqual(
    fake.getStores().get('drafts')!.keyPath,
    ['userId', 'woId'],
    'drafts keyPath v2 harus [userId, woId]',
  );

  // Semua 3 draft v1 utuh (2 legacy dengan userId='', 1 owned user-a)
  assert.equal(fake.getStores().get('drafts')!.entries.size, 3);
  assert.equal(legacyBefore.draftCount, 2);
  assert.equal(legacyBefore.uploadCount, 2);
  assert.equal(legacyBefore.reportCount, 2);
  assert.equal(legacyBefore.totalCount, 6);
  for (const d of legacyBefore.data.drafts) {
    assert.equal(d.userId, LEGACY_OWNER_USER_ID);
  }
  const migratedLegacyDraft = legacyBefore.data.drafts.find((d) => d.woId === 'wo-legacy-shared')!;
  assert.equal(await migratedLegacyDraft.signatureBlob!.text(), 'sig-bytes-v1');
  const migratedLegacyUpload = legacyBefore.data.uploads.find((u) => u.id === 'up-legacy-1')!;
  assert.equal(await migratedLegacyUpload.blob.text(), 'photo-legacy-1');

  // Owned v1 draft & upload tetap milik user-a, droplist cache utuh
  const ownedDraft = await getDraftByWoId('wo-owned-v1', 'user-a');
  assert.equal(ownedDraft?.snOnt, 'SN-OWNED-A');
  assert.equal((await getAllQueuedUploads('user-a')).length, 1);
  assert.equal((await getCachedDroplists()).length, 1);

  // onversionchange menutup koneksi tab ini supaya tidak memblokir tab lain
  fake.triggerVersionChange();
  assert.equal(fake.getClosedCount(), 1);
  // Koneksi baru harus tetap bisa dibuka normal setelah ditutup
  assert.equal((await getAllDrafts('user-a')).length, 1);

  // TEST 4: Draft baru pada woId yang SAMA dengan draft lama tidak diblokir dan tidak menimpa
  await saveDraft(
    makeDraft('wo-legacy-shared', 'user-a', {
      snOnt: 'SN-NEW-USER-A',
      note: 'Catatan baru user A',
    }),
  );
  const newUserADraft = await getDraftByWoId('wo-legacy-shared', 'user-a');
  assert.equal(newUserADraft?.snOnt, 'SN-NEW-USER-A');
  const legacyAfterNewSave = await getLegacyOfflineData();
  assert.equal(legacyAfterNewSave.draftCount, 2, 'Draft lama tidak boleh terhapus/tertimpa draft baru');
  assert.equal(
    legacyAfterNewSave.data.drafts.find((d) => d.woId === 'wo-legacy-shared')?.snOnt,
    'SN-LEGACY-OLD',
  );

  // Isolasi antar akun tetap ketat di v2
  assert.equal(await getDraftByWoId('wo-legacy-shared', 'user-b'), null);
  assert.deepEqual((await getQueuedUploadsForWo('wo-legacy-shared', 'user-a')).map((u) => u.id), []);
  await assert.rejects(() => saveDraft(makeDraft('wo-no-owner')));

  // Delete scoped tidak menghapus draft legacy atau draft akun lain
  await deleteDraft('wo-legacy-shared', 'user-b');
  await deleteQueuedUpload('up-legacy-1', 'user-a');
  await deleteQueuedReport('rep-legacy-1', 'user-a');
  assert.equal((await getDraftByWoId('wo-legacy-shared', 'user-a'))?.snOnt, 'SN-NEW-USER-A');
  assert.equal((await getLegacyOfflineData()).totalCount, 6);

  // TEST 5: Klaim oleh akun yang SALAH ditolak & data tetap utuh
  const wrongClaim = await claimLegacyItemsForWo({
    woId: 'wo-legacy-other',
    targetUserId: 'user-a',
    verifiedAssignedWoIds: new Set(['wo-legacy-shared']), // wo-legacy-other TIDAK ada!
  });
  assert.equal(wrongClaim.ok, false);
  assert.equal((await getLegacyOfflineData()).totalCount, 6);

  // TEST 6: Tabrakan draft lama vs draft baru tidak menimpa diam-diam
  const conflictClaim = await claimLegacyItemsForWo({
    woId: 'wo-legacy-shared',
    targetUserId: 'user-a',
    verifiedAssignedWoIds: new Set(['wo-legacy-shared']),
    draftResolution: 'abort_on_conflict',
  });
  assert.equal(conflictClaim.ok, false);
  assert.equal(conflictClaim.conflict, true);
  assert.equal(conflictClaim.existingDraft?.snOnt, 'SN-NEW-USER-A');
  assert.equal(conflictClaim.legacyDraft?.snOnt, 'SN-LEGACY-OLD');
  // Tidak ada satu record pun yang termutasi saat abort_on_conflict
  assert.equal((await getDraftByWoId('wo-legacy-shared', 'user-a'))?.snOnt, 'SN-NEW-USER-A');
  assert.equal((await getLegacyOfflineData()).totalCount, 6);

  // TEST 7: Resolusi keep_existing -> draft baru dipertahankan, draft lama tetap disimpan, upload/report diklaim
  const keepClaim = await claimLegacyItemsForWo({
    woId: 'wo-legacy-shared',
    targetUserId: 'user-a',
    verifiedAssignedWoIds: new Set(['wo-legacy-shared']),
    draftResolution: 'keep_existing',
  });
  assert.equal(keepClaim.ok, true);
  assert.equal(keepClaim.claimedDrafts, 0);
  assert.equal(keepClaim.claimedUploads, 1);
  assert.equal(keepClaim.claimedReports, 1);
  assert.equal((await getDraftByWoId('wo-legacy-shared', 'user-a'))?.snOnt, 'SN-NEW-USER-A');
  const claimedUpload = (await getQueuedUploadsForWo('wo-legacy-shared', 'user-a'))[0];
  assert.equal(await claimedUpload.blob.text(), 'photo-legacy-1');
  assert.equal((await getAllQueuedReports('user-a')).map((r) => r.id).join(','), 'rep-legacy-1');
  assert.equal((await getLegacyOfflineData()).draftCount, 2, 'Draft lama harus tetap tersimpan saat keep_existing');

  // TEST 8: Klaim eksplisit replace_with_legacy memindahkan draft lama & mempertahankan Blob
  const replaceClaim = await claimLegacyItemsForWo({
    woId: 'wo-legacy-shared',
    targetUserId: 'user-a',
    verifiedAssignedWoIds: new Set(['wo-legacy-shared']),
    draftResolution: 'replace_with_legacy',
  });
  assert.equal(replaceClaim.ok, true);
  assert.equal(replaceClaim.claimedDrafts, 1);
  const replacedDraft = await getDraftByWoId('wo-legacy-shared', 'user-a');
  assert.equal(replacedDraft?.snOnt, 'SN-LEGACY-OLD');
  assert.equal(await replacedDraft!.signatureBlob!.text(), 'sig-bytes-v1');
  // Data wo-legacy-other yang bukan milik user-a tetap utuh tanpa pemilik
  const remainingLegacy = await getLegacyOfflineData();
  assert.equal(remainingLegacy.draftCount, 1);
  assert.equal(remainingLegacy.uploadCount, 1);
  assert.equal(remainingLegacy.reportCount, 1);
  assert.deepEqual(remainingLegacy.woIds, ['wo-legacy-other']);

  // TEST 9: Pemilik dapat menghapus record miliknya sendiri tanpa menyentuh data legacy
  await putQueuedUpload(makeUpload('up-a-own', 'wo-a', 'user-a'));
  await putQueuedReport(makeReport('rep-a-own', 'wo-a', 'user-a'));
  await deleteQueuedUpload('up-a-own', 'user-a');
  await deleteQueuedReport('rep-a-own', 'user-a');
  await deleteDraft('wo-owned-v1', 'user-a');
  assert.equal(await getDraftByWoId('wo-owned-v1', 'user-a'), null);
  assert.equal((await getLegacyOfflineData()).totalCount, 3);

  // TEST 10: Verifikasi server via installerOps (offline, akun salah, akun benar)
  const opsBuild = await build({
    entryPoints: [path.resolve('src/lib/installerOps.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    define: { 'import.meta.env': '{}' },
  });
  const opsUrl = `data:text/javascript;base64,${Buffer.from(opsBuild.outputFiles[0].text, 'utf8').toString('base64')}`;
  const ops = (await import(opsUrl)) as {
    verifyLegacyWoAssignments: (
      woIds: string[],
      activeUserId: string,
      deps?: { supabase?: unknown; isOnline?: boolean },
    ) => Promise<{ status: string; assignedWoNumbers: Map<string, string>; error: string | null }>;
    claimLegacyWoWithServerCheck: (params: {
      woId: string;
      targetUserId: string;
      deps?: { supabase?: unknown; isOnline?: boolean };
    }) => Promise<{ ok: boolean; claimedDrafts: number; error: string | null }>;
  };

  const makeMockSupabase = (rows: Array<{ id: string; wo_number: string; installer_id: string }>) => ({
    from: () => ({
      select: () => ({
        in: (_col: string, ids: string[]) => ({
          eq: (_ownerCol: string, ownerId: string) =>
            Promise.resolve({
              data: rows.filter((r) => ids.includes(r.id) && r.installer_id === ownerId),
              error: null,
            }),
        }),
      }),
    }),
  });

  const serverRows = [
    { id: 'wo-legacy-other', wo_number: 'WO-OTHER-01', installer_id: 'user-b' },
  ];

  // Offline: status offline, tidak boleh klaim
  const offlineVerify = await ops.verifyLegacyWoAssignments(['wo-legacy-other'], 'user-b', {
    supabase: makeMockSupabase(serverRows),
    isOnline: false,
  });
  assert.equal(offlineVerify.status, 'offline');
  assert.equal(offlineVerify.assignedWoNumbers.size, 0);

  // Akun salah (user-a): server mengembalikan kosong -> ditolak & data tetap utuh
  const wrongServerClaim = await ops.claimLegacyWoWithServerCheck({
    woId: 'wo-legacy-other',
    targetUserId: 'user-a',
    deps: { supabase: makeMockSupabase(serverRows), isOnline: true },
  });
  assert.equal(wrongServerClaim.ok, false);
  assert.equal((await getLegacyOfflineData()).totalCount, 3);

  // Akun benar (user-b): server memverifikasi kepemilikan -> klaim berhasil (Blob tetap utuh)
  const rightServerVerify = await ops.verifyLegacyWoAssignments(['wo-legacy-other'], 'user-b', {
    supabase: makeMockSupabase(serverRows),
    isOnline: true,
  });
  assert.equal(rightServerVerify.status, 'ok');
  assert.equal(rightServerVerify.assignedWoNumbers.get('wo-legacy-other'), 'WO-OTHER-01');

  const rightServerClaim = await ops.claimLegacyWoWithServerCheck({
    woId: 'wo-legacy-other',
    targetUserId: 'user-b',
    deps: { supabase: makeMockSupabase(serverRows), isOnline: true },
  });
  assert.equal(rightServerClaim.ok, true);
  assert.equal(rightServerClaim.claimedDrafts, 1);
  assert.equal((await getLegacyOfflineData()).totalCount, 0);
  const bUploads = await getQueuedUploadsForWo('wo-legacy-other', 'user-b');
  assert.equal(bUploads.length, 1);
  assert.equal(await bUploads[0].blob.text(), 'photo-other');

  console.log('installer-queue-user-scope.test.ts: PASS');
}

await runMigrationAndClaimTests();
