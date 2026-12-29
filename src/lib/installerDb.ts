import type {
  DroplistItem,
  InstallerWoDraft,
  QueuedReportItem,
  QueuedUploadItem,
} from '../types/app';

const DB_NAME = 'morajaws_installer_v1';
const DB_VERSION = 1;

const STORE_DRAFTS = 'drafts';
const STORE_UPLOADS = 'upload_queue';
const STORE_REPORTS = 'report_queue';
const STORE_DROPLISTS = 'droplists_cache';

let dbPromise: Promise<IDBDatabase> | null = null;

function openInstallerDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB tidak tersedia di browser ini.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: 'woId' });
      }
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
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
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
  const owner = typeof userId === 'string' ? userId.trim() : '';
  return Boolean(item && owner && item.userId === owner);
}

function requireOwnerUserId(
  itemUserId: string | null | undefined,
  fallbackUserId?: string | null,
): string {
  const owner = (itemUserId ?? fallbackUserId ?? '').trim();
  if (!owner) {
    throw new Error('userId wajib diisi untuk menyimpan antrean offline.');
  }
  return owner;
}

// ---------- Drafts ----------

export async function getDraftByWoId(
  woId: string,
  userId: string | null | undefined,
): Promise<InstallerWoDraft | null> {
  if (!userId || !userId.trim()) return null;
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_DRAFTS).get(woId))) as
      | InstallerWoDraft
      | undefined;
    return belongsToUser(result, userId) ? (result as InstallerWoDraft) : null;
  } catch {
    return null;
  }
}

export async function getAllDrafts(
  userId: string | null | undefined,
): Promise<InstallerWoDraft[]> {
  if (!userId || !userId.trim()) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_DRAFTS).getAll())) as
      | InstallerWoDraft[]
      | undefined;
    return (result ?? []).filter((d) => belongsToUser(d, userId));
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
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    const store = tx.objectStore(STORE_DRAFTS);
    let rejection: Error | null = null;
    tx.oncomplete = () => (rejection ? reject(rejection) : resolve());
    tx.onerror = () => reject(rejection ?? tx.error ?? new Error('Transaksi IndexedDB gagal.'));
    tx.onabort = () => reject(rejection ?? tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
    // shortcut: drafts keyPath is woId in v1; refuse overwrite of other-user/legacy draft until user approves composite key migration
    const getReq = store.get(draft.woId);
    getReq.onerror = () => {
      rejection = getReq.error ?? new Error('Operasi IndexedDB gagal.');
    };
    getReq.onsuccess = () => {
      const existing = getReq.result as InstallerWoDraft | undefined;
      if (existing && existing.userId !== ownerId) {
        rejection = new Error('Draft untuk WO ini dimiliki akun lain atau data lama tanpa pemilik.');
        tx.abort();
        return;
      }
      store.put({ ...draft, userId: ownerId });
    };
  });
}

export async function deleteDraft(
  woId: string,
  userId?: string | null,
): Promise<void> {
  if (!userId || !userId.trim()) return;
  try {
    const db = await openInstallerDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      const store = tx.objectStore(STORE_DRAFTS);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
      const getReq = store.get(woId);
      getReq.onsuccess = () => {
        const existing = getReq.result as InstallerWoDraft | undefined;
        if (belongsToUser(existing, userId)) {
          store.delete(woId);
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
  if (!userId || !userId.trim()) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_UPLOADS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_UPLOADS).getAll())) as
      | QueuedUploadItem[]
      | undefined;
    return (result ?? [])
      .filter((item) => belongsToUser(item, userId))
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
  if (!userId || !userId.trim()) return;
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
        if (belongsToUser(existing, userId)) {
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
  if (!userId || !userId.trim()) return [];
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_REPORTS, 'readonly');
    const result = (await wrapRequest(tx.objectStore(STORE_REPORTS).getAll())) as
      | QueuedReportItem[]
      | undefined;
    return (result ?? [])
      .filter((item) => belongsToUser(item, userId))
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
  if (!userId || !userId.trim()) return;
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
        if (belongsToUser(existing, userId)) {
          store.delete(id);
        }
      };
    });
  } catch {
    // Abaikan jika sudah terhapus
  }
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
