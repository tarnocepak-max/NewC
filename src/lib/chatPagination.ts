import type { ChatMessageItem } from '../types/app';
import {
  computeMessageReadByIds,
  parseTimestampMs,
  type MessageReadRow,
  type ReadStatusProfile,
} from './messageReads.js';

export const CHAT_PAGE_SIZE = 50;

export interface ChatMessageCursor {
  createdAt: string;
  id: string;
}

export function buildOlderCursorFilter(cursor: ChatMessageCursor): string {
  const safeIso = cursor.createdAt.trim();
  const safeId = cursor.id.trim();
  return `created_at.lt.${safeIso},and(created_at.eq.${safeIso},id.lt.${safeId})`;
}

export function getOldestMessageCursor(items: ChatMessageItem[]): ChatMessageCursor | null {
  let oldest: ChatMessageItem | null = null;
  let oldestMs = Infinity;

  for (const item of items) {
    if (!item.id || item.id.startsWith('tmp_') || !item.createdAt) continue;
    const ms = parseTimestampMs(item.createdAt);
    if (ms === null) continue;
    if (
      oldest === null ||
      ms < oldestMs ||
      (ms === oldestMs && item.id.localeCompare(oldest.id) < 0)
    ) {
      oldest = item;
      oldestMs = ms;
    }
  }

  if (!oldest || !oldest.createdAt) return null;
  return { createdAt: oldest.createdAt, id: oldest.id };
}

export function compareMessagesChronological(a: ChatMessageItem, b: ChatMessageItem): number {
  const aMs = parseTimestampMs(a.createdAt) ?? 0;
  const bMs = parseTimestampMs(b.createdAt) ?? 0;
  if (aMs !== bMs) return aMs - bMs;
  return a.id.localeCompare(b.id);
}

/**
 * Menggabungkan pesan lama yang sudah dimuat dengan pesan baru/delta dari server
 * secara idempoten berdasarkan ID tanpa menghapus riwayat lama.
 */
export function mergeChatMessages(
  existing: ChatMessageItem[],
  incoming: ChatMessageItem[],
): ChatMessageItem[] {
  const byId = new Map<string, ChatMessageItem>();

  for (const item of existing) {
    if (item.id) byId.set(item.id, item);
  }

  for (const item of incoming) {
    if (!item.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      continue;
    }
    byId.set(item.id, {
      ...prev,
      ...item,
      senderName:
        item.senderName && item.senderName !== 'Pengguna tidak dikenal'
          ? item.senderName
          : prev.senderName,
      senderRole: item.senderRole || prev.senderRole,
      category: item.category !== undefined ? item.category : prev.category,
      attachments: item.attachments ?? prev.attachments,
      readByIds: item.readByIds,
      deliveryState: item.deliveryState,
    });
  }

  return Array.from(byId.values()).sort(compareMessagesChronological);
}

/**
 * Menghitung ulang status Dibaca/Terkirim untuk seluruh pesan yang telah dimuat
 * ketika ada pembaruan di tabel message_reads.
 */
export function recomputeMessagesReadState(
  items: ChatMessageItem[],
  woReads: MessageReadRow[],
  profilesMap: Map<string, ReadStatusProfile>,
  currentUserId: string | null,
): ChatMessageItem[] {
  let changed = false;
  const next = items.map((msg) => {
    if (msg.id.startsWith('tmp_') || msg.deliveryState === 'failed' || msg.deliveryState === 'sending') {
      return msg;
    }
    const readers = computeMessageReadByIds(
      { senderId: msg.senderId, createdAt: msg.createdAt },
      woReads,
      profilesMap,
    );
    const isOwn = Boolean(currentUserId && msg.senderId && msg.senderId === currentUserId);
    const deliveryState: ChatMessageItem['deliveryState'] = isOwn
      ? readers.length > 0
        ? 'read'
        : 'sent'
      : 'sent';

    const sameReaders =
      readers.length === msg.readByIds.length &&
      readers.every((uid, idx) => uid === msg.readByIds[idx]);
    if (sameReaders && deliveryState === msg.deliveryState) {
      return msg;
    }
    changed = true;
    return { ...msg, readByIds: readers, deliveryState };
  });

  return changed ? next : items;
}
