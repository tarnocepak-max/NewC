import assert from 'node:assert/strict';
import http from 'node:http';
import { invokeHandler } from './helpers/mockChatSupabase.js';

const IDS = {
  superadmin: '11111111-1111-4111-8111-111111111111',
  dispatch: '22222222-2222-4222-8222-222222222222',
  leader: '33333333-3333-4333-8333-333333333333',
  leaderEmpty: '33333333-4444-4333-8333-333333333333',
  installer: '44444444-4444-4444-8444-444444444444',
  inactive: '55555555-5555-4555-8555-555555555555',
  woInScope: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woOtherArea: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  woOtherContractor: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  woNoArea: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  woDeleted: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  woMissing: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  woZeroUpdate: '99999999-9999-4999-8999-999999999999',
};

const PROFILES = new Map<string, Record<string, unknown>>([
  [IDS.superadmin, { id: IDS.superadmin, role: 'superadmin', active: true, full_name: 'Admin', email: 'a@t.local' }],
  [IDS.dispatch, { id: IDS.dispatch, role: 'dispatch', active: true, full_name: 'Dispatch', email: 'd@t.local' }],
  [IDS.leader, { id: IDS.leader, role: 'leader', active: true, full_name: 'Leader', email: 'l@t.local', contractor_id: 'ctr-1', area: 'Depok' }],
  [IDS.leaderEmpty, { id: IDS.leaderEmpty, role: 'leader', active: true, full_name: 'Leader Kosong', email: 'le@t.local' }],
  [IDS.installer, { id: IDS.installer, role: 'installer', active: true, full_name: 'Installer', email: 'i@t.local', contractor_id: 'ctr-1', area: 'Depok' }],
  [IDS.inactive, { id: IDS.inactive, role: 'dispatch', active: false, full_name: 'Nonaktif', email: 'n@t.local' }],
]);

const LEADER_SCOPES = new Map<string, Array<{ leader_id: string; contractor_id: string; area: string }>>([
  [IDS.leader, [{ leader_id: IDS.leader, contractor_id: 'ctr-1', area: 'Depok' }]],
  [IDS.leaderEmpty, []],
]);

const WORK_ORDERS = new Map<string, Record<string, unknown>>([
  [IDS.woInScope, { id: IDS.woInScope, wo_number: 'WO-1', contractor_id: 'ctr-1', area: '  depok ', street: 'Jl. Utama 1', street_alt: 'Lama', deleted_at: null }],
  [IDS.woOtherArea, { id: IDS.woOtherArea, wo_number: 'WO-2', contractor_id: 'ctr-1', area: 'Bogor', street: 'Jl. Bogor', street_alt: 'Lama Bogor', deleted_at: null }],
  [IDS.woOtherContractor, { id: IDS.woOtherContractor, wo_number: 'WO-3', contractor_id: 'ctr-2', area: 'Depok', street: 'Jl. Ctr2', street_alt: 'Lama Ctr2', deleted_at: null }],
  [IDS.woNoArea, { id: IDS.woNoArea, wo_number: 'WO-4', contractor_id: 'ctr-1', area: null, street: 'Jl. Null', street_alt: 'Lama Null', deleted_at: null }],
  [IDS.woDeleted, { id: IDS.woDeleted, wo_number: 'WO-DEL', contractor_id: 'ctr-1', area: 'Depok', street: 'Jl. Del', street_alt: 'Lama Del', deleted_at: '2026-12-01T00:00:00Z' }],
  [IDS.woZeroUpdate, { id: IDS.woZeroUpdate, wo_number: 'WO-ZERO', contractor_id: 'ctr-1', area: 'Depok', street: 'Jl. Zero', street_alt: 'Lama Zero', deleted_at: null }],
]);

const TOKENS = new Map<string, string>([
  ['tok-superadmin', IDS.superadmin],
  ['tok-dispatch', IDS.dispatch],
  ['tok-leader', IDS.leader],
  ['tok-leader-empty', IDS.leaderEmpty],
  ['tok-installer', IDS.installer],
  ['tok-inactive', IDS.inactive],
]);

interface MockState {
  simulateMissingDeletedAt: boolean;
  updates: Array<{ id: string; payload: Record<string, unknown> }>;
  audits: Array<Record<string, unknown>>;
}

function startMockServer(state: MockState): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const send = (status: number, body: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(body));
        };

        if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
          const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
          const uid = TOKENS.get(token);
          if (!uid) {
            send(401, { message: 'invalid JWT' });
            return;
          }
          send(200, { id: uid, aud: 'authenticated', role: 'authenticated', email: 'u@t.local', app_metadata: {}, user_metadata: {} });
          return;
        }
        if (url.pathname === '/rest/v1/profiles' && req.method === 'GET') {
          const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
          const profile = PROFILES.get(id);
          send(200, profile ? [profile] : []);
          return;
        }
        if (url.pathname === '/rest/v1/leader_scopes' && req.method === 'GET') {
          const lid = (url.searchParams.get('leader_id') || '').replace(/^eq\./, '');
          send(200, LEADER_SCOPES.get(lid) ?? []);
          return;
        }
        if (url.pathname === '/rest/v1/work_orders' && req.method === 'GET') {
          const sel = url.searchParams.get('select') || '';
          if (state.simulateMissingDeletedAt && sel.includes('deleted_at')) {
            send(400, { code: '42703', message: 'column work_orders.deleted_at does not exist' });
            return;
          }
          const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
          const row = WORK_ORDERS.get(id);
          send(200, row ? [row] : []);
          return;
        }
        if (url.pathname === '/rest/v1/work_orders' && req.method === 'PATCH') {
          const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
          const payload = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
          state.updates.push({ id, payload });
          if (id === IDS.woZeroUpdate) {
            send(200, []);
            return;
          }
          const current = WORK_ORDERS.get(id);
          if (!current) {
            send(200, []);
            return;
          }
          const next = { ...current, ...payload };
          WORK_ORDERS.set(id, next);
          send(200, [next]);
          return;
        }
        if (url.pathname === '/rest/v1/audit_logs' && req.method === 'POST') {
          state.audits.push(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
          send(201, {});
          return;
        }
        send(404, { error: `Unexpected ${req.method} ${url.pathname}` });
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Bind failed');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

async function run(): Promise<void> {
  const state: MockState = { simulateMissingDeletedAt: false, updates: [], audits: [] };
  const mock = await startMockServer(state);
  process.env.SUPABASE_URL = mock.url;
  process.env.VITE_SUPABASE_URL = mock.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test-stub-key-not-a-secret';

  const { default: handler, isWoInLeaderScopes } = await import('../api/wo-admin.js');

  const reset = () => {
    state.simulateMissingDeletedAt = false;
    state.updates.length = 0;
    state.audits.length = 0;
  };

  try {
    // Unit check ketat untuk helper leader scope (wajib cocok contractor_id + area).
    assert.equal(isWoInLeaderScopes([{ contractor_id: 'ctr-1', area: 'Depok' }], 'ctr-1', '  DEPOK '), true);
    assert.equal(isWoInLeaderScopes([{ contractor_id: 'ctr-1', area: 'Depok' }], 'ctr-1', 'Bogor'), false);
    assert.equal(isWoInLeaderScopes([{ contractor_id: 'ctr-1', area: 'Depok' }], 'ctr-2', 'Depok'), false);
    assert.equal(isWoInLeaderScopes([{ contractor_id: 'ctr-1', area: 'Depok' }], 'ctr-1', ''), false);
    assert.equal(isWoInLeaderScopes([], 'ctr-1', 'Depok'), false);

    // Superadmin dapat mengedit, dan payload UPDATE hanya berisi street_alt.
    reset();
    const superRes = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: {
        action: 'update_street_alt',
        woId: IDS.woInScope,
        streetAlt: '  Seberang masjid\nPagar hijau  ',
        street: 'SPOOF STREET',
        status: 'cancelled',
      },
    });
    assert.equal(superRes.status, 200);
    assert.equal(superRes.json.ok, true);
    assert.equal(superRes.json.streetAlt, 'Seberang masjid\nPagar hijau');
    assert.deepEqual(state.updates, [
      { id: IDS.woInScope, payload: { street_alt: 'Seberang masjid\nPagar hijau' } },
    ]);
    assert.equal(state.audits.length, 1);

    // Dispatch dapat mengedit; whitespace-only dinormalisasi ke null.
    reset();
    const dispatchRes = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: { action: 'update_street_alt', woId: IDS.woOtherArea, streetAlt: '   \n\t  ' },
    });
    assert.equal(dispatchRes.status, 200);
    assert.equal(dispatchRes.json.streetAlt, '');
    assert.deepEqual(state.updates, [{ id: IDS.woOtherArea, payload: { street_alt: null } }]);

    // Leader dalam scope contractor + area dapat mengedit.
    reset();
    const leaderOk = await invokeHandler(handler, {
      token: 'tok-leader',
      body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'Masuk gang 5' },
    });
    assert.equal(leaderOk.status, 200);
    assert.equal(leaderOk.json.streetAlt, 'Masuk gang 5');

    // Leader ditolak pada area lain, kontraktor lain, WO tanpa area, atau scope kosong meski memanipulasi request.
    reset();
    for (const woId of [IDS.woOtherArea, IDS.woOtherContractor, IDS.woNoArea]) {
      const denied = await invokeHandler(handler, {
        token: 'tok-leader',
        body: {
          action: 'update_street_alt',
          woId,
          streetAlt: 'Coba bypass',
          role: 'superadmin',
          contractor_id: 'ctr-1',
          area: 'Depok',
        },
      });
      assert.equal(denied.status, 403);
    }
    const emptyScopeRes = await invokeHandler(handler, {
      token: 'tok-leader-empty',
      body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'Bypass scope' },
    });
    assert.equal(emptyScopeRes.status, 403);
    assert.equal(state.updates.length, 0);

    // Installer, akun nonaktif, dan tanpa token / token tidak valid ditolak.
    reset();
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-installer', body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'x', role: 'superadmin' } })).status,
      403,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-inactive', body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'x' } })).status,
      403,
    );
    assert.equal(
      (await invokeHandler(handler, { token: null, body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'x' } })).status,
      401,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-invalid', body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'x' } })).status,
      401,
    );
    assert.equal(state.updates.length, 0);

    // Dispatch dan Leader tetap tidak boleh memanggil permanent_delete_wo.
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-dispatch', body: { action: 'permanent_delete_wo', woId: IDS.woInScope, confirmWoNumber: 'WO-1' } })).status,
      403,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-leader', body: { action: 'permanent_delete_wo', woId: IDS.woInScope, confirmWoNumber: 'WO-1' } })).status,
      403,
    );

    // Validasi payload, WO hilang, soft-deleted, fallback missing deleted_at, dan 0-row update (bukan sukses palsu).
    reset();
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: 'not-uuid', streetAlt: 'x' } })).status,
      400,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: IDS.woInScope } })).status,
      400,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 123 } })).status,
      400,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'a'.repeat(1001) } })).status,
      400,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: IDS.woMissing, streetAlt: 'x' } })).status,
      404,
    );
    assert.equal(
      (await invokeHandler(handler, { token: 'tok-superadmin', body: { action: 'update_street_alt', woId: IDS.woDeleted, streetAlt: 'x' } })).status,
      410,
    );
    const zeroRes = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { action: 'update_street_alt', woId: IDS.woZeroUpdate, streetAlt: 'x' },
    });
    assert.equal(zeroRes.status, 404);

    state.simulateMissingDeletedAt = true;
    const fallbackRes = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { action: 'update_street_alt', woId: IDS.woInScope, streetAlt: 'Fallback OK' },
    });
    assert.equal(fallbackRes.status, 200);
    assert.equal(fallbackRes.json.streetAlt, 'Fallback OK');

    console.log('wo-street-alt-auth OK');
  } finally {
    await mock.close();
  }
}

void run();
