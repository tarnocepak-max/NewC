import assert from 'node:assert/strict';
import {
  canRolePickChatCategory,
  CHAT_MESSAGE_CATEGORIES,
  isCategoryRequiredForRole,
  normalizeChatCategory,
} from '../src/lib/chatCategories.js';
import {
  buildOlderCursorFilter,
  CHAT_PAGE_SIZE,
  getOldestMessageCursor,
  mergeChatMessages,
  recomputeMessagesReadState,
} from '../src/lib/chatPagination.js';
import {
  applyTypingEvent,
  canRoleBroadcastTyping,
  formatTypingIndicatorText,
  normalizeIncomingTypingPayload,
  pruneExpiredTypers,
  TYPING_EXPIRE_MS,
} from '../src/lib/chatTyping.js';
import {
  countUnreadMessagesForWo,
  getLatestMessageCreatedAt,
  shouldAdvanceLastReadAt,
  type ReadStatusProfile,
} from '../src/lib/messageReads.js';
import type { ChatMessageItem } from '../src/types/app.js';

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

function testCase(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

function makeMsg(id: string, createdAt: string, overrides: Partial<ChatMessageItem> = {}): ChatMessageItem {
  return {
    id,
    woId: 'wo-1',
    senderId: 'u-me',
    senderName: 'Saya',
    senderRole: 'installer',
    body: `Pesan ${id}`,
    createdAt,
    deliveryState: 'sent',
    readByIds: [],
    ...overrides,
  };
}

testCase('Konstanta kategori tunggal berisi tepat 4 nilai Stage 3', () => {
  assert.deepEqual([...CHAT_MESSAGE_CATEGORIES], ['PROGRESS', 'KONFIRMASI', 'PROVISIONING', 'KENDALA']);
  assert.equal(normalizeChatCategory('provisioning'), 'PROVISIONING');
  assert.equal(normalizeChatCategory('invalid'), null);
  assert.equal(isCategoryRequiredForRole('installer'), true);
  assert.equal(canRolePickChatCategory('installer'), true);
  assert.equal(canRolePickChatCategory('dispatch'), false);
  assert.equal(canRolePickChatCategory('superadmin'), false);
  assert.equal(canRolePickChatCategory('leader'), false);
});

testCase('Paginasi keyset memakai 50 pesan & filter cursor tie-breaker ID', () => {
  assert.equal(CHAT_PAGE_SIZE, 50);
  const items = [
    makeMsg('m-b', '2026-12-22T10:00:00.000Z'),
    makeMsg('m-a', '2026-12-22T10:00:00.000Z'),
    makeMsg('tmp_99', '2026-12-22T08:00:00.000Z'),
  ];
  const cursor = getOldestMessageCursor(items);
  assert.deepEqual(cursor, { createdAt: '2026-12-22T10:00:00.000Z', id: 'm-a' });
  assert.equal(
    buildOlderCursorFilter(cursor!),
    'created_at.lt.2026-12-22T10:00:00.000Z,and(created_at.eq.2026-12-22T10:00:00.000Z,id.lt.m-a)',
  );
});

testCase('Realtime merge bersifat idempoten & TIDAK menghapus riwayat lama yang sudah dimuat', () => {
  const loadedHistory = [
    makeMsg('m1', '2026-12-22T09:00:00.000Z', { category: 'PROGRESS' }),
    makeMsg('m2', '2026-12-22T09:05:00.000Z', { category: 'KONFIRMASI' }),
  ];
  const realtimeLatest = [
    makeMsg('m2', '2026-12-22T09:05:00.000Z', { category: 'KONFIRMASI', deliveryState: 'read', readByIds: ['u-dispatch'] }),
    makeMsg('m3', '2026-12-22T09:10:00.000Z', { senderId: 'u-dispatch', senderName: 'Dispatch', senderRole: 'dispatch' }),
  ];
  const merged = mergeChatMessages(loadedHistory, realtimeLatest);
  assert.deepEqual(merged.map((m) => m.id), ['m1', 'm2', 'm3']);
  assert.equal(merged[0].category, 'PROGRESS');
  assert.equal(merged[1].deliveryState, 'read');
  assert.equal(merged[2].senderName, 'Dispatch');
});

testCase('Status dibaca & belum dibaca tetap akurat lintas halaman lama dan baru', () => {
  const profiles = new Map<string, ReadStatusProfile>([
    ['u-me', { fullName: 'Teknisi', role: 'installer' }],
    ['u-dispatch', { fullName: 'Dispatch', role: 'dispatch' }],
    ['u-leader', { fullName: 'Leader', role: 'leader' }],
  ]);
  const allLoaded = [
    makeMsg('m-old', '2026-12-22T08:00:00.000Z'),
    makeMsg('m-new', '2026-12-22T10:00:00.000Z'),
    makeMsg('m-other', '2026-12-22T10:05:00.000Z', { senderId: 'u-dispatch', senderRole: 'dispatch' }),
  ];
  const updated = recomputeMessagesReadState(
    allLoaded,
    [
      { woId: 'wo-1', userId: 'u-dispatch', lastReadAt: '2026-12-22T09:00:00.000Z' },
      { woId: 'wo-1', userId: 'u-leader', lastReadAt: '2026-12-22T12:00:00.000Z' },
    ],
    profiles,
    'u-me',
  );
  assert.equal(updated[0].deliveryState, 'read');
  assert.equal(updated[1].deliveryState, 'sent'); // Leader read tidak mengubah status
  assert.equal(getLatestMessageCreatedAt(allLoaded), '2026-12-22T10:05:00.000Z');
  assert.equal(shouldAdvanceLastReadAt('2026-12-22T10:00:00.000Z', '2026-12-22T08:00:00.000Z'), false);
  assert.equal(countUnreadMessagesForWo(allLoaded, 'u-me', '2026-12-22T10:00:00.000Z'), 1);
});

testCase('Typing broadcast: leader tidak boleh kirim, self diabaikan, auto-expire bekerja', () => {
  assert.equal(canRoleBroadcastTyping('leader'), false);
  assert.equal(canRoleBroadcastTyping('installer'), true);
  assert.equal(canRoleBroadcastTyping('dispatch'), true);
  assert.equal(canRoleBroadcastTyping('superadmin'), true);

  assert.equal(normalizeIncomingTypingPayload({ userId: 'u-me', fullName: 'Saya', role: 'installer', isTyping: true }, 'u-me'), null);
  assert.equal(normalizeIncomingTypingPayload({ userId: 'u-lead', fullName: 'Leader', role: 'leader', isTyping: true }, 'u-me'), null);

  const incoming = normalizeIncomingTypingPayload({ userId: 'u-disp', fullName: 'Ani', role: 'dispatch', isTyping: true }, 'u-me');
  assert.ok(incoming);
  const t0 = 10000;
  let state = applyTypingEvent({}, incoming!, t0);
  assert.equal(formatTypingIndicatorText(Object.values(state)), 'Ani sedang mengetik...');

  const incoming2 = normalizeIncomingTypingPayload({ userId: 'u-adm', fullName: 'Budi', role: 'superadmin', isTyping: true }, 'u-me');
  state = applyTypingEvent(state, incoming2!, t0 + 1000);
  assert.equal(formatTypingIndicatorText(Object.values(state)), 'Ani dan Budi sedang mengetik...');

  // Setelah TYPING_EXPIRE_MS dari t0, Ani kedaluwarsa tapi Budi masih aktif
  state = pruneExpiredTypers(state, t0 + TYPING_EXPIRE_MS + 10);
  assert.equal(formatTypingIndicatorText(Object.values(state)), 'Budi sedang mengetik...');

  // Kirim isTyping: false langsung menghapus
  state = applyTypingEvent(state, { ...incoming2!, isTyping: false }, t0 + TYPING_EXPIRE_MS + 20);
  assert.equal(formatTypingIndicatorText(Object.values(state)), '');
});

let failed = 0;
for (const r of results) {
  console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
  if (r.status === 'FAIL') failed += 1;
}
console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
if (failed > 0) process.exit(1);
