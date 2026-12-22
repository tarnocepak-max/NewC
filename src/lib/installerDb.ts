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

// ---------- Drafts ----------

export async function getDraftByWoId(woId: string): Promise<InstallerWoDraft | null> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = await wrapRequest(tx.objectStore(STORE_DRAFTS).get(woId));
    return (result as InstallerWoDraft | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function getAllDrafts(): Promise<InstallerWoDraft[]> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readonly');
    const result = await wrapRequest(tx.objectStore(STORE_DRAFTS).getAll());
    return (result as InstallerWoDraft[]) ?? [];
  } catch {
    return [];
  }
}

export async function saveDraft(draft: InstallerWoDraft): Promise<void> {
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_DRAFTS, 'readwrite');
  tx.objectStore(STORE_DRAFTS).put(draft);
  await wrapTransaction(tx);
}

export async function deleteDraft(woId: string): Promise<void> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).delete(woId);
    await wrapTransaction(tx);
  } catch {
    // Abaikan jika draft tidak ditemukan
  }
}

// ---------- Upload Queue (photos, signatures, attendance selfie) ----------

export async function getAllQueuedUploads(): Promise<QueuedUploadItem[]> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_UPLOADS, 'readonly');
    const result = await wrapRequest(tx.objectStore(STORE_UPLOADS).getAll());
    const items = (result as QueuedUploadItem[]) ?? [];
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getQueuedUploadsForWo(woId: string): Promise<QueuedUploadItem[]> {
  const all = await getAllQueuedUploads();
  return all.filter((item) => item.woId === woId);
}

export async function putQueuedUpload(item: QueuedUploadItem): Promise<void> {
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_UPLOADS, 'readwrite');
  tx.objectStore(STORE_UPLOADS).put(item);
  await wrapTransaction(tx);
}

export async function deleteQueuedUpload(id: string): Promise<void> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_UPLOADS, 'readwrite');
    tx.objectStore(STORE_UPLOADS).delete(id);
    await wrapTransaction(tx);
  } catch {
    // Abaikan jika sudah terhapus
  }
}

// ---------- Report Queue (submit_report RPC) ----------

export async function getAllQueuedReports(): Promise<QueuedReportItem[]> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_REPORTS, 'readonly');
    const result = await wrapRequest(tx.objectStore(STORE_REPORTS).getAll());
    const items = (result as QueuedReportItem[]) ?? [];
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function putQueuedReport(item: QueuedReportItem): Promise<void> {
  const db = await openInstallerDb();
  const tx = db.transaction(STORE_REPORTS, 'readwrite');
  tx.objectStore(STORE_REPORTS).put(item);
  await wrapTransaction(tx);
}

export async function deleteQueuedReport(id: string): Promise<void> {
  try {
    const db = await openInstallerDb();
    const tx = db.transaction(STORE_REPORTS, 'readwrite');
    tx.objectStore(STORE_REPORTS).delete(id);
    await wrapTransaction(tx);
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
