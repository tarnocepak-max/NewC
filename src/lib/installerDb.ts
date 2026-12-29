import type {
  DroplistItem,
  InstallerWoDraft,
  QueuedReportItem,
  QueuedUploadItem,
} from '../types/app';

const DB_NAME = 'morajaws_installer_v1';
const DB_VERSION = 2;

const STORE_DRAFTS = 'drafts';
const STORE_UPLOADS = 'upload_queue';
const STORE_REPORTS = 'report_queue';
const STORE_DROPLISTS = 'droplists_cache';

export const LEGACY_OWNER_USER_ID = '';

export type LegacyDraftResolution = 'abort_on_conflict' | 'keep_existing' | 'replace_with_legacy';

export interface LegacyOfflineData {
  drafts: InstallerWoDraft[];
  uploads: QueuedUploadItem[];
  reports: QueuedReportItem[];
}

export interface LegacyOfflineSummary {
  totalCount: number;
  draftCount: number;
  uploadCount: number;
  reportCount: number;
  woIds: string[];
  data: LegacyOfflineData;
}

export interface ClaimLegacyResult {
  ok: boolean;
  claimedDrafts: number;
  claimedUploads: number;
  claimedReports: number;
  conflict: boolean;
  existingDraft?: InstallerWoDraft;
  legacyDraft?: InstallerWoDraft;
  error: string | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let openDbInstance: IDBDatabase | null = null;

function isCompositeDraftKeyPath(keyPath: string | string[] | null | undefined): boolean {
  return (
    Array.isArray(keyPath) &&
    keyPath.length === 2 &&
    keyPath[0] === 'userId' &&
    keyPath[1] === 'woId'
  );
}

function normalizeOwnerId(userId: unknown): string {
  return typeof userId === 'string' && userId.trim() ? userId.trim() : LEGACY_OWNER_USER_ID;
}

export function isLegacyOwner(item: { userId?: string } | null | undefined): boolean {
  return Boolean(item && normalizeOwnerId(item.userId) === LEGACY_OWNER_USER_ID);
}

function createDraftStoreV2(db: IDBDatabase): IDBObjectStore {
  const draftStore = db.createObjectStore(STORE_DRAFTS, { keyPath: ['userId', 'woId'] });
  draftStore.createIndex('by_user', 'userId', { unique: false });
  draftStore.createIndex('by_wo', 'woId', { unique: false });
  return draftStore;
}

function createBaseStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORE_UPLOADS)) {
    const uploadStore = db.createObjectStore(STORE_UPLOADS, { keyPath: 'id' });
    uploadStore.createIndex('by_wo', 'woId', { unique: false });
    uploadStore.createIndex('by_created', 'createdAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORE_REPORTS)) {
    const reportStore = db.createObjectStore(STORE_REPORTS, { keyPath: 'id' });
    reportStore.createIndex('by_wo', 'woId', { unique: false });
    reportStore.createIndex('by_created', 'createdAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORE_DROPLISTS)) {
    db.createObjectStore(STORE_DROPLISTS, { keyPath: 'key' });
  }
}

function migrateDraftsToCompositeKey(
  db: IDBDatabase,
  tx: IDBTransaction,
  onFailure: (err: Error) => void,
): void {
  const oldStore = tx.objectStore(STORE_DRAFTS);
  const getAllReq = oldStore.getAll();

  getAllReq.onerror = () => {
    onFailure(
      getAllReq.error ?? new Error('Gagal membaca draft lama saat migrasi IndexedDB ke v2.'),
    );
    try {
      tx.abort();
    } catch {
      // Abaikan jika transaksi sudah dibatalkan
    }
  };

  getAllReq.onsuccess = () => {
    const rawRecords = (getAllReq.result ?? []) as Array<Record<string, unknown>>;
    const migrated: InstallerWoDraft[] = [];
    const seenKeys = new Set<string>();

    for (const raw of rawRecords) {
      const woId = typeof raw?.woId === 'string' ? raw.woId.trim() : '';
      if (!woId) {
        onFailure(new Error('Ditemukan draft lama tanpa woId valid. Migrasi dibatalkan agar data v1 tetap utuh.'));
        try {
          tx.abort();
        } catch {
          // Abaikan jika transaksi sudah dibatalkan
        }
        return;
      }
      const userId = normalizeOwnerId(raw.userId);
      const key = `${userId}\0${woId}`;
      if (seenKeys.has(key)) {
        onFailure(new Error('Ditemukan kunci draft duplikat saat migrasi. Migrasi dibatalkan agar data v1 tetap utuh.'));
        try {
          tx.abort();
        } catch {
          // Abaikan jika transaksi sudah dibatalkan
        }
        return;
      }
      seenKeys.add(key);
      migrated.push({
        ...(raw as unknown as InstallerWoDraft),
        woId,
        userId,
      });
    }

    try {
      db.deleteObjectStore(STORE_DRAFTS);
      const nextStore = createDraftStoreV2(db);

      if (migrated.length === 0) return;

      let written = 0;
      let aborted = false;

      for (const record of migrated) {
        const putReq = nextStore.put(record);
        putReq.onerror = () => {
          if (aborted) return;
          aborted = true;
          onFailure(
            putReq.error ?? new Error('Gagal menyalin draft ke skema v2. Migrasi dibatalkan agar data v1 tetap utuh.'),
          );
          try {
            tx.abort();
          } catch {
            // Abaikan jika transaksi sudah dibatalkan
          }
        };
        putReq.onsuccess = () => {
          written += 1;
          if (written === migrated.length && !aborted) {
            const countReq = nextStore.count();
            countReq.onerror = () => {
              if (aborted) return;
              aborted = true;
              onFailure(countReq.error ?? new Error('Gagal memverifikasi jumlah draft v2.'));
              try {
                tx.abort();
              } catch {
                // Abaikan jika transaksi sudah dibatalkan
              }
            };
            countReq.onsuccess = () => {
              if (countReq.result !== migrated.length && !aborted) {
                aborted = true;
                onFailure(
                  new Error(
                    `Jumlah draft setelah migrasi tidak sesuai (${countReq.result}/${migrated.length}). Data v1 dipertahankan.`,
                  ),
                );
                try {
                  tx.abort();
                } catch {
                  // Abaikan jika transaksi sudah dibatalkan
                }
              }
            };
          }
        };
      }
    } catch (err) {
      onFailure(
        err instanceof Error
          ? err
          : new Error('Gagal memigrasi struktur draft IndexedDB ke v2.'),
      );
      try {
        tx.abort();
      } catch {
        // Abaikan jika transaksi sudah dibatalkan
      }
    }
  };
}

export function closeInstallerDb(): void {
  if (openDbInstance) {
    try {
      openDbInstance.close();
    } catch {
      // Abaikan saat menutup koneksi
    }
    openDbInstance = null;
  }
  dbPromise = null;
}

function openInstallerDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB tidak tersedia di browser ini.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    let upgradeError: Error | null = null;

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      openDbInstance = null;
      dbPromise = null;
      reject(err instanceof Error ? err : new Error('Gagal membuka IndexedDB.'));
    };

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onblocked = () => {
      fail(
        new Error(
          'Upgrade penyimpanan offline tertahan oleh tab MoraJaws lama. Tutup tab lama lalu muat ulang halaman ini.',
        ),
      );
    };

    request.onupgradeneeded = () => {
      const db = request.result;
      const tx = request.transaction;

      createBaseStores(db);

      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        createDraftStoreV2(db);
        return;
      }

      if (!tx) {
        upgradeError = new Error('Transaksi upgrade IndexedDB tidak tersedia.');
        return;
      }

      const existingDraftStore = tx.objectStore(STORE_DRAFTS);
      if (!isCompositeDraftKeyPath(existingDraftStore.keyPath)) {
        migrateDraftsToCompositeKey(db, tx, (err) => {
          upgradeError = err;
        });
      }
    };

    request.onsuccess = () => {
      if (settled) {
        try {
          request.result.close();
        } catch {
          // Abaikan jika sudah tertutup
        }
        return;
      }
      const db = request.result;
      // Lepas koneksi bila tab lain meminta upgrade versi agar tidak memblokir
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // Abaikan
        }
        if (openDbInstance === db) {
          openDbInstance = null;
          dbPromise = null;
        }
      };
      settled = true;
      openDbInstance = db;
      resolve(db);
    };

    request.onerror = () => {
      fail(upgradeError ?? request.error ?? new Error('Gagal membuka IndexedDB.'));
    };
  });

  return dbPromise;
}

function wrapRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Operasi IndexedDB gagal.'));
  });
}

function wrapTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
  });
}

function belongsToUser(
  item: { userId?: string } | null | undefined,
  userId: string | null | undefined,
): boolean {
  const owner = normalizeOwnerId(userId);
  return Boolean(item && owner && normalizeOwnerId(item.userId) === owner);
}

function requireOwnerUserId(
  itemUserId: string | null | undefined,
  fallbackUserId?: string | null,
): string {
  const owner = normalizeOwnerId(itemUserId ?? fallbackUserId);
  if (!owner) {
    throw new Error('userId wajib diisi untuk menyimpan antrean offline.');
  }
  return owner;
}

// ---------- Drafts (composite key [userId, woId]) ----------

export async function getDraftByWoId(
  woId: string,
  userId: string | null | undefined,
): Promise<InstallerWoDraft | null> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return null;
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_DRAFTS).get([owner, woId]))) as
      | InstallerWoDraft
      | undefined;
    return belongsToUser(result, owner) ? (result as InstallerWoDraft) : null;
  } catch {
    return null;
  }
}

export async function getAllDrafts(
  userId: string | null | undefined,
): Promise<InstallerWoDraft[]> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_DRAFTS).getAll())) as
      | InstallerWoDraft[]
      | undefined;
    return (result ?? []).filter((d) => belongsToUser(d, owner));
  } catch {
    return [];
  }
}

export async function saveDraft(
  draft: InstallerWoDraft,
  activeUserId?: string | null,
): Promise<void> {
  const ownerId = requireOwnerUserId(draft.userId, activeUserId);
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_DRAFTS, 'readwrite');
  tx.objectStore(STORE_DRAFTS).put({ ...draft, userId: ownerId });
  await wrapTransaction(tx);
}

export async function deleteDraft(
  woId: string,
  userId?: string | null,
): Promise<void> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return;
  try {
    const db = await openInstallerDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      const store = tx.objectStore(STORE_DRAFTS);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
      const getReq = store.get([owner, woId]);
      getReq.onsuccess = () => {
        const existing = getReq.result as InstallerWoDraft | undefined;
        if (belongsToUser(existing, owner)) {
          store.delete([owner, woId]);
        }
      };
    });
  } catch {
    // Abaikan jika draft tidak ditemukan
  }
}

// ---------- Upload Queue (photos, signatures, attendance selfie) ----------

export async function getAllQueuedUploads(
  userId: string | null | undefined,
): Promise<QueuedUploadItem[]> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_UPLOADS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_UPLOADS).getAll())) as
      | QueuedUploadItem[]
      | undefined;
    return (result ?? [])
      .filter((item) => belongsToUser(item, owner))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getQueuedUploadsForWo(
  woId: string,
  userId: string | null | undefined,
): Promise<QueuedUploadItem[]> {
  const all = await getAllQueuedUploads(userId);
  return all.filter((item) => item.woId === woId);
}

export async function putQueuedUpload(item: QueuedUploadItem): Promise<void> {
  const ownerId = requireOwnerUserId(item.userId);
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_UPLOADS, 'readwrite');
  tx.objectStore(STORE_UPLOADS).put({ ...item, userId: ownerId });
  await wrapTransaction(tx);
}

export async function deleteQueuedUpload(
  id: string,
  userId?: string | null,
): Promise<void> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return;
  try {
    const db = await openInstallerDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_UPLOADS, 'readwrite');
      const store = tx.objectStore(STORE_UPLOADS);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as QueuedUploadItem | undefined;
        if (belongsToUser(existing, owner)) {
          store.delete(id);
        }
      };
    });
  } catch {
    // Abaikan jika sudah terhapus
  }
}

// ---------- Report Queue (submit_report RPC) ----------

export async function getAllQueuedReports(
  userId: string | null | undefined,
): Promise<QueuedReportItem[]> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_REPORTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_REPORTS).getAll())) as
      | QueuedReportItem[]
      | undefined;
    return (result ?? [])
      .filter((item) => belongsToUser(item, owner))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function putQueuedReport(item: QueuedReportItem): Promise<void> {
  const ownerId = requireOwnerUserId(item.userId);
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_REPORTS, 'readwrite');
  tx.objectStore(STORE_REPORTS).put({ ...item, userId: ownerId });
  await wrapTransaction(tx);
}

export async function deleteQueuedReport(
  id: string,
  userId?: string | null,
): Promise<void> {
  const owner = normalizeOwnerId(userId);
  if (!owner) return;
  try {
    const db = await openInstallerDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_REPORTS, 'readwrite');
      const store = tx.objectStore(STORE_REPORTS);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as QueuedReportItem | undefined;
        if (belongsToUser(existing, owner)) {
          store.delete(id);
        }
      };
    });
  } catch {
    // Abaikan jika sudah terhapus
  }
}

// ---------- Legacy Data Inspection & Explicit Claim ----------

export async function getLegacyOfflineData(): Promise<LegacyOfflineSummary> {
  const db = await openInstallerDb();
  const tx = db.transaction([STORE_DRAFTS, STORE_UPLOADS, STORE_REPORTS], 'readonly');
  const [rawDrafts, rawUploads, rawReports] = await Promise.all([
    wrapRequest(tx.objectStore(STORE_DRAFTS).getAll()) as Promise<InstallerWoDraft[] | undefined>,
    wrapRequest(tx.objectStore(STORE_UPLOADS).getAll()) as Promise<QueuedUploadItem[] | undefined>,
    wrapRequest(tx.objectStore(STORE_REPORTS).getAll()) as Promise<QueuedReportItem[] | undefined>,
  ]);

  const drafts = (rawDrafts ?? []).filter(isLegacyOwner);
  const uploads = (rawUploads ?? []).filter(isLegacyOwner);
  const reports = (rawReports ?? []).filter(isLegacyOwner);
  const woIdSet = new Set<string>();
  for (const d of drafts) if (d.woId) woIdSet.add(d.woId);
  for (const u of uploads) if (u.woId) woIdSet.add(u.woId);
  for (const r of reports) if (r.woId) woIdSet.add(r.woId);

  return {
    totalCount: drafts.length + uploads.length + reports.length,
    draftCount: drafts.length,
    uploadCount: uploads.length,
    reportCount: reports.length,
    woIds: Array.from(woIdSet),
    data: { drafts, uploads, reports },
  };
}

export async function claimLegacyItemsForWo(params: {
  woId: string;
  targetUserId: string;
  verifiedAssignedWoIds: Set<string>;
  draftResolution?: LegacyDraftResolution;
}): Promise<ClaimLegacyResult> {
  const woId = (params.woId ?? '').trim();
  const targetUserId = normalizeOwnerId(params.targetUserId);
  const resolution: LegacyDraftResolution = params.draftResolution ?? 'abort_on_conflict';

  if (!woId || !targetUserId) {
    return {
      ok: false,
      claimedDrafts: 0,
      claimedUploads: 0,
      claimedReports: 0,
      conflict: false,
      error: 'woId dan userId akun aktif wajib valid untuk klaim data lama.',
    };
  }

  if (!params.verifiedAssignedWoIds.has(woId)) {
    return {
      ok: false,
      claimedDrafts: 0,
      claimedUploads: 0,
      claimedReports: 0,
      conflict: false,
      error: 'WO tidak terbukti ditugaskan ke akun aktif menurut server.',
    };
  }

  const db = await openInstallerDb();
  return new Promise<ClaimLegacyResult>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS, STORE_UPLOADS, STORE_REPORTS], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const uploadStore = tx.objectStore(STORE_UPLOADS);
    const reportStore = tx.objectStore(STORE_REPORTS);

    let legacyDraft: InstallerWoDraft | undefined;
    let existingDraft: InstallerWoDraft | undefined;
    let legacyUploads: QueuedUploadItem[] = [];
    let legacyReports: QueuedReportItem[] = [];
    let pendingReads = 4;
    let abortedForConflict = false;
    let failure: Error | null = null;

    let claimedDrafts = 0;
    let claimedUploads = 0;
    let claimedReports = 0;

    const failTx = (err: unknown) => {
      if (failure || abortedForConflict) return;
      failure = err instanceof Error ? err : new Error('Gagal mengklaim data offline lama.');
      try {
        tx.abort();
      } catch {
        // Abaikan
      }
    };

    const applyWrites = () => {
      if (failure || abortedForConflict) return;

      const hasAnyLegacy = Boolean(
        legacyDraft || legacyUploads.length > 0 || legacyReports.length > 0,
      );
      if (!hasAnyLegacy) return;

      if (legacyDraft && existingDraft && resolution === 'abort_on_conflict') {
        abortedForConflict = true;
        try {
          tx.abort();
        } catch {
          // Abaikan
        }
        return;
      }

      if (legacyDraft) {
        if (!existingDraft || resolution === 'replace_with_legacy') {
          const putReq = draftStore.put({ ...legacyDraft, userId: targetUserId });
          putReq.onerror = () => failTx(putReq.error);
          const delReq = draftStore.delete([LEGACY_OWNER_USER_ID, woId]);
          delReq.onerror = () => failTx(delReq.error);
          claimedDrafts = 1;
        }
        // keep_existing: draft baru dipertahankan dan draft lama tetap tersimpan utuh
      }

      for (const upload of legacyUploads) {
        const putReq = uploadStore.put({ ...upload, userId: targetUserId });
        putReq.onerror = () => failTx(putReq.error);
        claimedUploads += 1;
      }

      for (const report of legacyReports) {
        const putReq = reportStore.put({ ...report, userId: targetUserId });
        putReq.onerror = () => failTx(putReq.error);
        claimedReports += 1;
      }
    };

    const onReadDone = () => {
      pendingReads -= 1;
      if (pendingReads === 0) applyWrites();
    };

    const legacyDraftReq = draftStore.get([LEGACY_OWNER_USER_ID, woId]);
    legacyDraftReq.onerror = () => failTx(legacyDraftReq.error);
    legacyDraftReq.onsuccess = () => {
      const val = legacyDraftReq.result as InstallerWoDraft | undefined;
      legacyDraft = isLegacyOwner(val) ? val : undefined;
      onReadDone();
    };

    const existingDraftReq = draftStore.get([targetUserId, woId]);
    existingDraftReq.onerror = () => failTx(existingDraftReq.error);
    existingDraftReq.onsuccess = () => {
      const val = existingDraftReq.result as InstallerWoDraft | undefined;
      existingDraft = belongsToUser(val, targetUserId) ? val : undefined;
      onReadDone();
    };

    const uploadsReq = uploadStore.getAll();
    uploadsReq.onerror = () => failTx(uploadsReq.error);
    uploadsReq.onsuccess = () => {
      legacyUploads = ((uploadsReq.result ?? []) as QueuedUploadItem[]).filter(
        (u) => u.woId === woId && isLegacyOwner(u),
      );
      onReadDone();
    };

    const reportsReq = reportStore.getAll();
    reportsReq.onerror = () => failTx(reportsReq.error);
    reportsReq.onsuccess = () => {
      legacyReports = ((reportsReq.result ?? []) as QueuedReportItem[]).filter(
        (r) => r.woId === woId && isLegacyOwner(r),
      );
      onReadDone();
    };

    tx.oncomplete = () => {
      if (failure) {
        reject(failure);
        return;
      }
      resolve({
        ok: true,
        claimedDrafts,
        claimedUploads,
        claimedReports,
        conflict: false,
        error: null,
      });
    };

    tx.onabort = () => {
      if (abortedForConflict) {
        resolve({
          ok: false,
          claimedDrafts: 0,
          claimedUploads: 0,
          claimedReports: 0,
          conflict: true,
          existingDraft,
          legacyDraft,
          error: 'Draft baru untuk WO ini sudah ada. Pilih cara penanganan sebelum mengklaim.',
        });
        return;
      }
      reject(failure ?? tx.error ?? new Error('Transaksi klaim data lama dibatalkan.'));
    };

    tx.onerror = () => {
      if (!abortedForConflict) {
        reject(failure ?? tx.error ?? new Error('Transaksi klaim data lama gagal.'));
      }
    };
  });
}

// ---------- Droplists Cache ----------

export async function saveCachedDroplists(items: DroplistItem[]): Promise<void> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DROPLISTS, 'readwrite');
    tx.objectStore(STORE_DROPLISTS).put({
      key: 'active_droplists',
      items,
      cachedAt: new Date().toISOString(),
    });
    await wrapTransaction(tx);
  } catch {
    // Abaikan jika cache gagal disimpan
  }
}

export async function getCachedDroplists(): Promise<DroplistItem[]> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DROPLISTS, 'readonly');
    const result = await wrapRequest(tx.objectStore(STORE_DROPLISTS).get('active_droplists'));
    const entry = result as { items?: DroplistItem[] } | undefined;
    return Array.isArray(entry?.items) ? entry.items : [];
  } catch {
    return [];
  }
}
