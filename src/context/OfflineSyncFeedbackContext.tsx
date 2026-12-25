import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useInstallerRuntime } from './InstallerRuntimeContext';
import { useToast } from './ToastContext';
import type { QueueItemStatus } from '../types/app';

export type QueueDisplayStatus = 'pending' | 'uploading' | 'sent' | 'error';

export function getQueueStatusLabel(status: QueueItemStatus | 'sent'): string {
  switch (status) {
    case 'uploading':
      return 'Mengirim';
    case 'sent':
      return 'Terkirim';
    case 'error':
      return 'Gagal';
    case 'pending':
    default:
      return 'Menunggu';
  }
}

export interface RecentlySentQueueItem {
  id: string;
  label: string;
  itemType: 'upload' | 'report';
  woNumber: string;
  sentAt: string;
}

interface TrackedQueueEntry {
  id: string;
  label: string;
  itemType: 'upload' | 'report';
  woNumber: string;
}

interface OfflineSyncFeedbackValue {
  recentlySent: RecentlySentQueueItem[];
  markDiscarded: (id: string) => void;
}

const SENT_BADGE_TTL_MS = 4500;
const OfflineSyncFeedbackContext = createContext<OfflineSyncFeedbackValue>({
  recentlySent: [],
  markDiscarded: () => {},
});

/**
 * Provider baca-saja yang mengamati perubahan syncSnapshot untuk menampilkan
 * status sementara "Terkirim" dan toast saat item antrean selesai disinkronkan.
 * Tidak mengubah logika antrean offline / IndexedDB sama sekali.
 */
export function OfflineSyncFeedbackProvider({ children }: { children: ReactNode }) {
  const { syncSnapshot } = useInstallerRuntime();
  const { showToast } = useToast();

  const [recentlySent, setRecentlySent] = useState<RecentlySentQueueItem[]>([]);
  const prevEntriesRef = useRef<Map<string, TrackedQueueEntry>>(new Map());
  const discardedIdsRef = useRef<Set<string>>(new Set());
  const lastSyncAtRef = useRef<string | null>(syncSnapshot.lastSyncAt);
  const cleanupTimersRef = useRef<Map<string, number>>(new Map());

  const markDiscarded = useCallback((id: string) => {
    discardedIdsRef.current.add(id);
  }, []);

  useEffect(() => {
    const currentEntries = new Map<string, TrackedQueueEntry>();
    for (const u of syncSnapshot.uploads) {
      currentEntries.set(u.id, {
        id: u.id,
        itemType: 'upload',
        woNumber: u.woNumber,
        label:
          u.itemType === 'signature'
            ? `Tanda Tangan · WO ${u.woNumber}`
            : `${u.slot || 'Foto'} · WO ${u.woNumber}`,
      });
    }
    for (const r of syncSnapshot.reports) {
      currentEntries.set(r.id, {
        id: r.id,
        itemType: 'report',
        woNumber: r.woNumber,
        label: `Laporan (${r.pResult}) · WO ${r.woNumber}`,
      });
    }

    const syncProgressed =
      syncSnapshot.lastSyncAt !== null && syncSnapshot.lastSyncAt !== lastSyncAtRef.current;
    const prevEntries = prevEntriesRef.current;
    const newlySent: RecentlySentQueueItem[] = [];

    if (prevEntries.size > 0) {
      for (const [id, entry] of prevEntries.entries()) {
        if (currentEntries.has(id)) continue;
        if (discardedIdsRef.current.has(id)) {
          discardedIdsRef.current.delete(id);
          continue;
        }
        if (syncProgressed || !syncSnapshot.lastError) {
          newlySent.push({
            id: entry.id,
            label: entry.label,
            itemType: entry.itemType,
            woNumber: entry.woNumber,
            sentAt: new Date().toISOString(),
          });
        }
      }
    }

    prevEntriesRef.current = currentEntries;
    lastSyncAtRef.current = syncSnapshot.lastSyncAt;

    if (newlySent.length > 0) {
      setRecentlySent((prev) => {
        const map = new Map(prev.map((item) => [item.id, item]));
        for (const item of newlySent) {
          map.set(item.id, item);
        }
        return Array.from(map.values()).slice(-5);
      });

      for (const item of newlySent) {
        const existingTimer = cleanupTimersRef.current.get(item.id);
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
        }
        const timer = window.setTimeout(() => {
          cleanupTimersRef.current.delete(item.id);
          setRecentlySent((prev) => prev.filter((row) => row.id !== item.id));
        }, SENT_BADGE_TTL_MS);
        cleanupTimersRef.current.set(item.id, timer);
      }

      if (newlySent.length === 1) {
        showToast({
          type: 'success',
          title: 'Terkirim ke server',
          description: newlySent[0].label,
        });
      } else {
        showToast({
          type: 'success',
          title: `${newlySent.length} item terkirim ke server`,
          description: 'Antrean offline berhasil disinkronkan.',
        });
      }
    }
  }, [showToast, syncSnapshot]);

  useEffect(() => {
    return () => {
      for (const timer of cleanupTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      cleanupTimersRef.current.clear();
    };
  }, []);

  const value = useMemo<OfflineSyncFeedbackValue>(
    () => ({ recentlySent, markDiscarded }),
    [markDiscarded, recentlySent],
  );

  return (
    <OfflineSyncFeedbackContext.Provider value={value}>
      {children}
    </OfflineSyncFeedbackContext.Provider>
  );
}

export function useOfflineSyncFeedback(): OfflineSyncFeedbackValue {
  return useContext(OfflineSyncFeedbackContext);
}
