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

  const { default: handler } = await import('../api/chat-messages.js');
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

  await testCase('Superadmin mengirim foto saja tanpa teks -> 201 & tanpa kolom category', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: '', attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.file1}`, fileName: 'tiang.jpg' }] },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(state.recordedInserts[0].payload).sort(), ['attachments', 'body', 'sender_id', 'wo_id']);
    assert.equal(state.recordedInserts[0].payload.body, '');
  });

  await testCase('Dispatch mengirim foto + teks -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: { woId: IDS.woActive, body: 'Foto terbaru FAT', attachments: [{ path: `${IDS.woActive}/${IDS.dispatch}/${IDS.file1}`, fileName: 'fat.jpg' }] },
    });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.body, 'Foto terbaru FAT');
  });

  await testCase('Teks kosong dan tanpa foto -> HTTP 400 EMPTY_MESSAGE', async () => {
    const res = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [] } });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'EMPTY_MESSAGE');
  });

  await testCase('Installer pemilik mengirim foto + kategori pada WO aktif -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woActive, body: 'Teknisi foto', category: 'PROGRESS', attachments: [{ path: `${IDS.woActive}/${IDS.installerOwner}/${IDS.file1}`, fileName: 'kamera.jpg' }] },
    });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.category, 'PROGRESS');
    assert.equal(state.recordedInserts[0].payload.sender_id, IDS.installerOwner);
  });

  await testCase('Installer pemilik mengirim foto saja + kategori (uppercase installer_id) -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woUppercaseInstallerId, body: '', category: 'KONFIRMASI', attachments: [{ path: `${IDS.woUppercaseInstallerId}/${IDS.installerOwner}/${IDS.file1}` }] },
    });
    assert.equal(res.status, 201);
    assert.equal(state.recordedInserts[0].payload.body, '');
  });

  await testCase('Installer kirim foto tanpa kategori -> HTTP 400 CATEGORY_REQUIRED', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woActive, body: '', attachments: [{ path: `${IDS.woActive}/${IDS.installerOwner}/${IDS.file1}` }] },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'CATEGORY_REQUIRED');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Installer kirim foto ke WO orang lain / installer_id NULL / deleted -> ditolak', async () => {
    const otherRes = await invokeHandler(handler, {
      token: 'tok-installer-other',
      body: { woId: IDS.woActive, category: 'PROGRESS', attachments: [{ path: `${IDS.woActive}/${IDS.installerOther}/${IDS.file1}` }] },
    });
    assert.equal(otherRes.status, 403);
    assert.equal(otherRes.json.code, 'OUT_OF_SCOPE');

    const nullRes = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woNullInstallerNameMatch, category: 'PROGRESS', attachments: [{ path: `${IDS.woNullInstallerNameMatch}/${IDS.installerOwner}/${IDS.file1}` }] },
    });
    assert.equal(nullRes.status, 403);
    assert.equal(nullRes.json.code, 'OUT_OF_SCOPE');

    const delRes = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woDeleted, category: 'PROGRESS', attachments: [{ path: `${IDS.woDeleted}/${IDS.installerOwner}/${IDS.file1}` }] },
    });
    assert.equal(delRes.status, 410);
    assert.equal(delRes.json.code, 'WO_SOFT_DELETED');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Lebih dari 5 foto -> HTTP 400 TOO_MANY_ATTACHMENTS', async () => {
    const tooMany = Array.from({ length: 6 }, (_, i) => ({ path: `${IDS.woActive}/${IDS.superadmin}/e1111111-1111-4111-8111-11111111111${i}.jpg` }));
    const res = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: tooMany } });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'TOO_MANY_ATTACHMENTS');
  });

  await testCase('Path WO lain / user lain / traversal -> HTTP 400 INVALID_ATTACHMENT_PATH', async () => {
    for (const p of [`${IDS.woDeleted}/${IDS.superadmin}/${IDS.file1}`, `${IDS.woActive}/${IDS.dispatch}/${IDS.file1}`, `${IDS.woActive}/${IDS.superadmin}/../${IDS.file1}`]) {
      const res = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: p }] } });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'INVALID_ATTACHMENT_PATH');
    }
  });

  await testCase('Duplikat path / file hilang / >5MB / MIME dilarang ditolak HTTP 400', async () => {
    const dup = `${IDS.woActive}/${IDS.superadmin}/${IDS.file1}`;
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: dup }, { path: dup }] } })).json.code, 'DUPLICATE_ATTACHMENT');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.fileMissing}` }] } })).json.code, 'ATTACHMENT_NOT_FOUND');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.fileBig}` }] } })).json.code, 'ATTACHMENT_TOO_LARGE');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.fileSvg}` }] } })).json.code, 'ATTACHMENT_TYPE_NOT_ALLOWED');
  });

  await testCase('Bucket belum ada / kolom attachments belum ada -> HTTP 503 aman', async () => {
    state.simulateMissingChatBucket = true;
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.file1}` }] } })).json.code, 'ATTACHMENTS_STORAGE_UNAVAILABLE');
    resetMockChatState(state);
    state.simulateMissingAttachmentsColumn = true;
    const photoRes = await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, attachments: [{ path: `${IDS.woActive}/${IDS.superadmin}/${IDS.file1}` }] } });
    assert.equal(photoRes.status, 503);
    assert.equal(photoRes.json.code, 'ATTACHMENTS_SCHEMA_UNAVAILABLE');
    assert.equal((await invokeHandler(handler, { token: 'tok-superadmin', body: { woId: IDS.woActive, body: 'Teks tetap aman' } })).status, 201);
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
