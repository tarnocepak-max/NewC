import assert from 'node:assert/strict';
import {
  createMockChatState,
  IDS,
  invokeHandler,
  resetMockChatState,
  startMockSupabase,
} from './helpers/mockChatSupabase.js';

async function runTests(): Promise<void> {
  const state = createMockChatState();
  const mock = await startMockSupabase(state);
  process.env.SUPABASE_URL = mock.url;
  process.env.VITE_SUPABASE_URL = mock.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test-stub-key-not-a-secret';

  const { default: handler, isCallerAssignedToWorkOrder } = await import('../api/chat-messages.js');
  const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

  async function testCase(name: string, fn: () => Promise<void>): Promise<void> {
    resetMockChatState(state);
    try {
      await fn();
      results.push({ name, status: 'PASS' });
    } catch (err) {
      results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
    }
  }

  await testCase('Superadmin mengirim pesan -> 201 & exact public.messages contract', async () => {
    const res = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: '  Halo tim lapangan  ' } });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts.length, 1);
    assert.deepEqual(Object.keys(state.recordedInserts[0].payload).sort(), ['body', 'sender_id', 'wo_id']);
    assert.equal(state.recordedInserts[0].payload.sender_id, IDS.superadmin);
    assert.equal(state.recordedInserts[0].payload.body, 'Halo tim lapangan');
  });

  await testCase('Dispatch mengirim pesan -> 201', async () => {
    const res = await invokeHandler(handler, { token: 'tok-dispatch', body: { woId: IDS.woActive, body: 'Silakan update progres.' } });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.sender_id, IDS.dispatch);
  });

  await testCase('Leader mengirim pesan -> HTTP 403 LEADER_READ_ONLY', async () => {
    const res = await invokeHandler(handler, { token: 'tok-leader', body: { woId: IDS.woActive, body: 'Percobaan kirim leader' } });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'LEADER_READ_ONLY');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Installer mengirim pesan pada WO sendiri dengan kategori -> 201', async () => {
    const res = await invokeHandler(handler, { token: 'tok-installer-owner', body: { woId: IDS.woActive, body: 'Sudah di lokasi.', category: 'PROGRESS' } });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.sender_id, IDS.installerOwner);
    assert.equal(state.recordedInserts[0].payload.category, 'PROGRESS');
  });

  await testCase('Installer mengirim pesan pada WO orang lain -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, { token: 'tok-installer-other', body: { woId: IDS.woActive, body: 'Coba WO lain', category: 'PROGRESS' } });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Installer ditolak saat installer_id NULL / invalid / mismatch walau nama/email cocok', async () => {
    for (const woId of [IDS.woNullInstallerNameMatch, IDS.woNullInstallerEmailMatch, IDS.woNullInstallerUuidTextMatch, IDS.woInvalidInstallerId, IDS.woMismatchIdWithNameMatch]) {
      const res = await invokeHandler(handler, { token: 'tok-installer-owner', body: { woId, body: 'Fallback harus ditolak', category: 'KENDALA' } });
      assert.equal(res.status, 403);
      assert.equal(res.json.code, 'OUT_OF_SCOPE');
    }
    assert.equal(state.recordedInserts.length, 0);
    assert.deepEqual(state.recordedWoSelects[0].split(',').map((s) => s.trim()).sort(), ['deleted_at', 'id', 'installer_id']);
  });

  await testCase('Installer pemilik diterima saat installer_id UUID uppercase cocok -> 201', async () => {
    const res = await invokeHandler(handler, { token: 'tok-installer-owner', body: { woId: IDS.woUppercaseInstallerId, body: 'Case-insensitive valid.', category: 'KONFIRMASI' } });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.sender_id, IDS.installerOwner);
  });

  await testCase('isCallerAssignedToWorkOrder menolak nilai null/non-string/UUID tidak valid', async () => {
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: null }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: 12345 }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: 'invalid-uuid' }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: 'invalid-caller-id' }, { installer_id: IDS.installerOwner }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: IDS.installerOwner }), true);
  });

  await testCase('Akun nonaktif / tanpa profil / JWT invalid & expired ditolak', async () => {
    assert.equal((await invokeHandler(handler, { token: 'tok-inactive', body: { woId: IDS.woActive, body: 'x' } })).status, 403);
    assert.equal((await invokeHandler(handler, { token: 'tok-no-profile', body: { woId: IDS.woActive, body: 'x' } })).status, 403);
    assert.equal((await invokeHandler(handler, { token: 'tok-invalid', body: { woId: IDS.woActive, body: 'x' } })).status, 401);
    assert.equal((await invokeHandler(handler, { token: 'tok-expired', body: { woId: IDS.woActive, body: 'x' } })).status, 401);
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Validasi WO ID, WO missing, soft-deleted, dan fail-closed deleted_at', async () => {
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: 'bad', body: 'x' } })).json.code, 'INVALID_WO_ID');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woMissing, body: 'x' } })).status, 404);
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woDeleted, body: 'x' } })).status, 410);
    state.simulateMissingDeletedAtColumn = true;
    const failClosed = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: 'x' } });
    assert.equal(failClosed.status, 503);
    assert.equal(failClosed.json.code, 'SOFT_DELETE_UNVERIFIABLE');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Validasi pesan kosong, whitespace, dan melebihi 4000 karakter', async () => {
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: '' } })).json.code, 'EMPTY_MESSAGE');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: ' \n\t ' } })).json.code, 'EMPTY_MESSAGE');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: 'a'.repeat(4001) } })).json.code, 'MESSAGE_TOO_LONG');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Payload memalsukan sender_id/role/sender_name -> tetap ditentukan server', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: { woId: IDS.woActive, body: 'Tes spoof', sender_id: IDS.superadmin, senderId: IDS.superadmin, role: 'superadmin', sender_name: 'Hacker' },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(state.recordedInserts[0].payload).sort(), ['body', 'sender_id', 'wo_id']);
    const msg = res.json.message as Record<string, unknown>;
    assert.equal(msg.senderId, IDS.dispatch);
    assert.equal(msg.senderRole, 'dispatch');
  });

  await testCase('Error database INSERT tidak retry & tidak bocorkan detail SQL', async () => {
    state.simulateDbInsertError = { code: '42703', message: 'column "fake_col" of secret_internal; token=xyz' };
    const res = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: 'Tes error DB' } });
    assert.equal(res.status, 500);
    assert.equal(state.recordedInserts.length, 1);
    const out = JSON.stringify(res.json).toLowerCase();
    assert.equal(out.includes('secret_internal'), false);
    assert.equal(out.includes('token='), false);
  });

  await mock.close();
  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => { console.error(err); process.exit(1); });
