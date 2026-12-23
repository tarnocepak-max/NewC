import assert from 'node:assert/strict';
import {
  computeMessageReadByIds,
  countUnreadMessagesForWo,
  getLatestMessageCreatedAt,
  getNewerTimestamp,
  isMissingTableError,
  isOwnMessageRead,
  shouldAdvanceLastReadAt,
  type MessageReadRow,
  type ReadStatusProfile,
} from '../src/lib/messageReads.js';

const USERS = {
  me: '11111111-1111-4111-8111-111111111111',
  superadmin: '22222222-2222-4222-8222-222222222222',
  dispatch: '33333333-3333-4333-8333-333333333333',
  installer: '44444444-4444-4444-8444-444444444444',
  leader: '55555555-5555-4555-8555-555555555555',
  unknown: '66666666-6666-4666-8666-666666666666',
};

const WO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const PROFILES = new Map<string, ReadStatusProfile>([
  [USERS.me, { fullName: 'Saya Dispatch', role: 'dispatch' }],
  [USERS.superadmin, { fullName: 'Admin Utama', role: 'superadmin' }],
  [USERS.dispatch, { fullName: 'Dispatch Dua', role: 'dispatch' }],
  [USERS.installer, { fullName: 'Teknisi Satu', role: 'installer' }],
  [USERS.leader, { fullName: 'Leader Area', role: 'leader' }],
]);

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

function testCase(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

// ---- Poin 2: Status "Dibaca" pada pesan saya ----

testCase('Poin 2: superadmin/dispatch/installer dengan last_read_at === created_at -> Dibaca', () => {
  const createdAt = '2026-12-22T10:00:00.000Z';
  for (const readerId of [USERS.superadmin, USERS.dispatch, USERS.installer]) {
    const reads: MessageReadRow[] = [{ woId: WO_A, userId: readerId, lastReadAt: createdAt }];
    assert.equal(isOwnMessageRead({ senderId: USERS.me, createdAt }, USERS.me, reads, PROFILES), true);
  }
});

testCase('Poin 2: reader lain dengan last_read_at > created_at -> Dibaca', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.installer, lastReadAt: '2026-12-22T10:05:00.000Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    true,
  );
});

testCase('Poin 2: reader lain dengan last_read_at < created_at -> belum Dibaca', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.installer, lastReadAt: '2026-12-22T09:59:59.999Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    false,
  );
});

testCase('Poin 2: bacaan diri sendiri diabaikan', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.me, lastReadAt: '2026-12-22T12:00:00.000Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    false,
  );
});

testCase('Poin 2: bacaan leader TIDAK mengubah status pesan menjadi Dibaca', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.leader, lastReadAt: '2026-12-22T12:00:00.000Z' },
  ];
  const msg = { senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' };
  assert.deepEqual(computeMessageReadByIds(msg, reads, PROFILES), []);
  assert.equal(isOwnMessageRead(msg, USERS.me, reads, PROFILES), false);
});

testCase('Poin 2: kombinasi leader (sudah baca) + installer (belum baca) -> belum Dibaca', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.leader, lastReadAt: '2026-12-22T12:00:00.000Z' },
    { woId: WO_A, userId: USERS.installer, lastReadAt: '2026-12-22T09:59:00.000Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    false,
  );
});

testCase('Poin 2: kombinasi leader + dispatch (sudah baca) -> Dibaca, hanya dispatch di readByIds', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.leader, lastReadAt: '2026-12-22T12:00:00.000Z' },
    { woId: WO_A, userId: USERS.dispatch, lastReadAt: '2026-12-22T10:00:00.000Z' },
  ];
  const msg = { senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' };
  assert.deepEqual(computeMessageReadByIds(msg, reads, PROFILES), [USERS.dispatch]);
  assert.equal(isOwnMessageRead(msg, USERS.me, reads, PROFILES), true);
});

testCase('Poin 2: reader tanpa profil / role tidak dikenal diabaikan', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.unknown, lastReadAt: '2026-12-22T12:00:00.000Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    false,
  );
});

testCase('Poin 2: pesan orang lain atau created_at tidak valid -> false', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.superadmin, lastReadAt: '2026-12-22T12:00:00.000Z' },
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.installer, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    false,
  );
  assert.equal(isOwnMessageRead({ senderId: USERS.me, createdAt: null }, USERS.me, reads, PROFILES), false);
  assert.equal(isOwnMessageRead({ senderId: USERS.me, createdAt: 'invalid-date' }, USERS.me, reads, PROFILES), false);
});

testCase('Poin 2: perbandingan offset timezone (+07:00 vs Z) akurat', () => {
  const reads: MessageReadRow[] = [
    { woId: WO_A, userId: USERS.installer, lastReadAt: '2026-12-22T17:00:00+07:00' }, // sama dengan 10:00:00Z
  ];
  assert.equal(
    isOwnMessageRead({ senderId: USERS.me, createdAt: '2026-12-22T10:00:00.000Z' }, USERS.me, reads, PROFILES),
    true,
  );
});

// ---- Poin 3: Jumlah belum dibaca ----

testCase('Poin 3: tanpa baris message_reads -> semua pesan dari orang lain belum dibaca', () => {
  const messages = [
    { senderId: USERS.installer, createdAt: '2026-12-22T09:00:00.000Z' },
    { senderId: USERS.me, createdAt: '2026-12-22T09:05:00.000Z' },
    { senderId: USERS.superadmin, createdAt: '2026-12-22T09:10:00.000Z' },
  ];
  assert.equal(countUnreadMessagesForWo(messages, USERS.me, null), 2);
  assert.equal(countUnreadMessagesForWo(messages, USERS.me, undefined), 2);
  assert.equal(countUnreadMessagesForWo(messages, USERS.me, ''), 2);
});

testCase('Poin 3: created_at > last_read_at dihitung; === dan < tidak dihitung', () => {
  const messages = [
    { senderId: USERS.installer, createdAt: '2026-12-22T09:59:59.000Z' }, // < read
    { senderId: USERS.installer, createdAt: '2026-12-22T10:00:00.000Z' }, // === read
    { senderId: USERS.me, createdAt: '2026-12-22T10:01:00.000Z' }, // sendiri -> skip
    { senderId: USERS.installer, createdAt: '2026-12-22T10:02:00.000Z' }, // > unread
    { senderId: USERS.superadmin, createdAt: '2026-12-22T10:03:00.000Z' }, // > unread
  ];
  assert.equal(countUnreadMessagesForWo(messages, USERS.me, '2026-12-22T10:00:00.000Z'), 2);
});

testCase('Poin 3: WO berbeda dihitung independen & user kosong -> 0', () => {
  const woAMsgs = [{ senderId: USERS.installer, createdAt: '2026-12-22T10:05:00.000Z' }];
  const woBMsgs = [{ senderId: USERS.installer, createdAt: '2026-12-22T10:05:00.000Z' }];
  const myReads = new Map<string, string | null>([
    [WO_A, '2026-12-22T10:05:00.000Z'],
    [WO_B, null],
  ]);
  assert.equal(countUnreadMessagesForWo(woAMsgs, USERS.leader, myReads.get(WO_A)), 0);
  assert.equal(countUnreadMessagesForWo(woBMsgs, USERS.leader, myReads.get(WO_B)), 1);
  assert.equal(countUnreadMessagesForWo(woBMsgs, null, null), 0);
});

testCase('Poin 3: perbandingan offset timezone (+07:00 vs Z) akurat', () => {
  const messages = [
    { senderId: USERS.installer, createdAt: '2026-12-22T17:00:00+07:00' }, // === 10:00:00Z (sudah dibaca)
    { senderId: USERS.installer, createdAt: '2026-12-22T17:00:01+07:00' }, // > 10:00:00Z (belum dibaca)
  ];
  assert.equal(countUnreadMessagesForWo(messages, USERS.me, '2026-12-22T10:00:00.000Z'), 1);
});

// ---- Guard Poin 1 & Poin 5 ----

testCase('Poin 1: getLatestMessageCreatedAt memakai created_at pesan server terbaru (abaikan tmp_)', () => {
  const latest = getLatestMessageCreatedAt([
    { id: 'm1', senderId: USERS.installer, createdAt: '2026-12-22T09:00:00.000Z' },
    { id: 'm2', senderId: USERS.installer, createdAt: '2026-12-22T09:15:30.123Z' },
    { id: 'tmp_123', senderId: USERS.me, createdAt: '2026-12-22T23:59:59.999Z' },
  ]);
  assert.equal(latest, '2026-12-22T09:15:30.123Z');
});

testCase('Poin 1: shouldAdvanceLastReadAt & getNewerTimestamp tidak pernah memundurkan nilai', () => {
  assert.equal(shouldAdvanceLastReadAt(null, '2026-12-22T10:00:00.000Z'), true);
  assert.equal(shouldAdvanceLastReadAt('2026-12-22T10:00:00.000Z', '2026-12-22T10:00:00.000Z'), false);
  assert.equal(shouldAdvanceLastReadAt('2026-12-22T10:00:00.000Z', '2026-12-22T09:59:00.000Z'), false);
  assert.equal(shouldAdvanceLastReadAt('2026-12-22T10:00:00.000Z', '2026-12-22T10:00:01.000Z'), true);
  assert.equal(shouldAdvanceLastReadAt('2026-12-22T10:00:00.000Z', null), false);

  assert.equal(
    getNewerTimestamp('2026-12-22T10:05:00.000Z', '2026-12-22T10:00:00.000Z'),
    '2026-12-22T10:05:00.000Z',
  );
  assert.equal(
    getNewerTimestamp('2026-12-22T10:00:00.000Z', '2026-12-22T10:05:00.000Z'),
    '2026-12-22T10:05:00.000Z',
  );
});

testCase('Poin 5: error "column does not exist" TIDAK dianggap tabel tidak ada', () => {
  assert.equal(
    isMissingTableError({ code: '42703', message: 'column message_reads.message_id does not exist' }),
    false,
  );
  assert.equal(
    isMissingTableError({ code: 'PGRST204', message: "Could not find the 'read_at' column of 'message_reads'" }),
    false,
  );
  assert.equal(
    isMissingTableError({ message: 'column "message_id" of relation "message_reads" does not exist' }),
    false,
  );
  assert.equal(
    isMissingTableError({ code: '42P01', message: 'relation "public.message_reads" does not exist' }),
    true,
  );
  assert.equal(
    isMissingTableError({ code: 'PGRST205', message: "Could not find the table 'public.message_reads' in the schema cache" }),
    true,
  );
});

let failed = 0;
for (const r of results) {
  console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
  if (r.status === 'FAIL') failed += 1;
}
console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
if (failed > 0) process.exit(1);
