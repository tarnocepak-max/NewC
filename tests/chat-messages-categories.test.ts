import assert from 'node:assert/strict';
import { CHAT_MESSAGE_CATEGORIES } from '../src/lib/chatCategories.js';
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

  await testCase('Teknisi tanpa kategori -> HTTP 400 CATEGORY_REQUIRED', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woActive, body: 'Update tanpa kategori' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'CATEGORY_REQUIRED');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Teknisi dengan kategori kosong/spasi -> HTTP 400 CATEGORY_REQUIRED', async () => {
    for (const category of ['', '   ', null]) {
      const res = await invokeHandler(handler, {
        token: 'tok-installer-owner',
        body: { woId: IDS.woActive, body: 'Update', category },
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'CATEGORY_REQUIRED');
    }
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Teknisi dengan kategori tidak valid -> HTTP 400 INVALID_CATEGORY', async () => {
    for (const category of ['LAINNYA', 'UMUM', 123, {}]) {
      const res = await invokeHandler(handler, {
        token: 'tok-installer-owner',
        body: { woId: IDS.woActive, body: 'Update', category },
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'INVALID_CATEGORY');
    }
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Teknisi diterima untuk 4 kategori konstanta tunggal & dinormalisasi uppercase', async () => {
    for (const cat of CHAT_MESSAGE_CATEGORIES) {
      resetMockChatState(state);
      const res = await invokeHandler(handler, {
        token: 'tok-installer-owner',
        body: { woId: IDS.woActive, body: `Update ${cat}`, category: cat.toLowerCase() },
      });
      assert.equal(res.status, 201);
      assert.equal(state.recordedInserts[0].payload.category, cat);
      const msg = res.json.message as Record<string, unknown>;
      assert.equal(msg.category, cat);
    }
  });

  await testCase('Dispatch & Superadmin tanpa kategori -> 201 & kolom category tidak disisipkan', async () => {
    for (const token of ['tok-dispatch', 'tok-superadmin']) {
      resetMockChatState(state);
      const res = await invokeHandler(handler, {
        token,
        body: { woId: IDS.woActive, body: 'Pesan dari kantor' },
      });
      assert.equal(res.status, 201);
      assert.equal('category' in state.recordedInserts[0].payload, false);
      const msg = res.json.message as Record<string, unknown>;
      assert.equal(msg.category, null);
    }
  });

  await testCase('Dispatch/Superadmin mengirim kategori tidak valid -> HTTP 400 INVALID_CATEGORY', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: { woId: IDS.woActive, body: 'Tes kategori liar', category: 'INVALID' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'INVALID_CATEGORY');
    assert.equal(state.recordedInserts.length, 0);
  });

  await testCase('Kolom category belum ada -> HTTP 503 CATEGORY_SCHEMA_UNAVAILABLE tanpa bocorkan SQL', async () => {
    state.simulateMissingCategoryColumn = true;
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woActive, body: 'Cek skema', category: 'KENDALA' },
    });
    assert.equal(res.status, 503);
    assert.equal(res.json.code, 'CATEGORY_SCHEMA_UNAVAILABLE');
    assert.equal(JSON.stringify(res.json).toLowerCase().includes('pgrst204'), false);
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
