import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import type { ApiRequest, ApiResponse } from '../api/_lib/authGuard.js';

interface TestProfile {
  id: string;
  role: string;
  active: boolean;
  full_name: string;
  email: string;
  contractor_id: string | null;
  area: string | null;
}

interface TestWo {
  id: string;
  installer_id: string | null;
  installer: string | null;
  deleted_at?: string | null;
}

const IDS = {
  superadmin: '11111111-1111-4111-8111-111111111111',
  dispatch: '22222222-2222-4222-8222-222222222222',
  leader: '33333333-3333-4333-8333-333333333333',
  installerOwner: '44444444-4444-4444-8444-444444444444',
  installerOther: '55555555-5555-4555-8555-555555555555',
  inactiveUser: '66666666-6666-4666-8666-666666666666',
  noProfileUser: '77777777-7777-4777-8777-777777777777',
  woActive: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woDeleted: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  woMissing: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  woNullInstallerNameMatch: '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woNullInstallerEmailMatch: '22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woNullInstallerUuidTextMatch: '33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woInvalidInstallerId: '44444444-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woMismatchIdWithNameMatch: '55555555-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  woUppercaseInstallerId: '66666666-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  msgSaved: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
};

const PROFILES = new Map<string, TestProfile>([
  [IDS.superadmin, { id: IDS.superadmin, role: 'superadmin', active: true, full_name: 'Admin Utama', email: 'admin@test.local', contractor_id: null, area: null }],
  [IDS.dispatch, { id: IDS.dispatch, role: 'dispatch', active: true, full_name: 'Dispatch Satu', email: 'dispatch@test.local', contractor_id: null, area: null }],
  [IDS.leader, { id: IDS.leader, role: 'leader', active: true, full_name: 'Leader Area', email: 'leader@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.installerOwner, { id: IDS.installerOwner, role: 'installer', active: true, full_name: 'Installer Pemilik', email: 'owner@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.installerOther, { id: IDS.installerOther, role: 'installer', active: true, full_name: 'Installer Lain', email: 'other@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.inactiveUser, { id: IDS.inactiveUser, role: 'dispatch', active: false, full_name: 'Akun Nonaktif', email: 'inactive@test.local', contractor_id: null, area: null }],
]);

const WORK_ORDERS = new Map<string, TestWo>([
  [IDS.woActive, { id: IDS.woActive, installer_id: IDS.installerOwner, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woDeleted, { id: IDS.woDeleted, installer_id: IDS.installerOwner, installer: 'Installer Pemilik', deleted_at: '2026-12-01T00:00:00.000Z' }],
  [IDS.woNullInstallerNameMatch, { id: IDS.woNullInstallerNameMatch, installer_id: null, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woNullInstallerEmailMatch, { id: IDS.woNullInstallerEmailMatch, installer_id: null, installer: 'owner@test.local', deleted_at: null }],
  [IDS.woNullInstallerUuidTextMatch, { id: IDS.woNullInstallerUuidTextMatch, installer_id: null, installer: IDS.installerOwner, deleted_at: null }],
  [IDS.woInvalidInstallerId, { id: IDS.woInvalidInstallerId, installer_id: 'not-a-valid-uuid', installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woMismatchIdWithNameMatch, { id: IDS.woMismatchIdWithNameMatch, installer_id: IDS.installerOther, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woUppercaseInstallerId, { id: IDS.woUppercaseInstallerId, installer_id: IDS.installerOwner.toUpperCase(), installer: null, deleted_at: null }],
]);

const TOKENS = new Map<string, string>([
  ['tok-superadmin', IDS.superadmin],
  ['tok-dispatch', IDS.dispatch],
  ['tok-leader', IDS.leader],
  ['tok-installer-owner', IDS.installerOwner],
  ['tok-installer-other', IDS.installerOther],
  ['tok-inactive', IDS.inactiveUser],
  ['tok-no-profile', IDS.noProfileUser],
]);

let simulateMissingDeletedAtColumn = false;
let simulateDbInsertError: { code: string; message: string } | null = null;
const recordedInserts: Array<{ table: string; payload: Record<string, unknown> }> = [];
const recordedWoSelects: string[] = [];

function startMockSupabase(): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        const send = (status: number, data: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(data));
        };

        // Auth endpoint: GET /auth/v1/user
        if (reqUrl.pathname === '/auth/v1/user' && req.method === 'GET') {
          const authHeader = req.headers.authorization || '';
          const token = authHeader.replace(/^Bearer\s+/i, '').trim();
          const userId = TOKENS.get(token);
          if (!userId) {
            send(401, { message: token === 'tok-expired' ? 'JWT expired' : 'invalid JWT' });
            return;
          }
          const profile = PROFILES.get(userId);
          send(200, {
            id: userId,
            aud: 'authenticated',
            role: 'authenticated',
            email: profile?.email || 'noprofile@test.local',
            app_metadata: {},
            user_metadata: {},
          });
          return;
        }

        // Profiles lookup: GET /rest/v1/profiles
        if (reqUrl.pathname === '/rest/v1/profiles' && req.method === 'GET') {
          const eqId = reqUrl.searchParams.get('id') || '';
          const targetId = eqId.replace(/^eq\./, '');
          const profile = PROFILES.get(targetId);
          const accept = req.headers.accept || '';
          if (accept.includes('vnd.pgrst.object')) {
            if (!profile) {
              res.writeHead(406, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ code: 'PGRST116', message: '0 rows' }));
              return;
            }
            send(200, profile);
            return;
          }
          send(200, profile ? [profile] : []);
          return;
        }

        // Work orders lookup: GET /rest/v1/work_orders
        if (reqUrl.pathname === '/rest/v1/work_orders' && req.method === 'GET') {
          const selectParam = reqUrl.searchParams.get('select') || '';
          recordedWoSelects.push(selectParam);
          if (simulateMissingDeletedAtColumn && selectParam.includes('deleted_at')) {
            send(400, {
              code: '42703',
              message: 'column work_orders.deleted_at does not exist',
            });
            return;
          }
          const targetId = (reqUrl.searchParams.get('id') || '').replace(/^eq\./, '');
          const wo = WORK_ORDERS.get(targetId);
          send(200, wo ? [wo] : []);
          return;
        }

        // Messages insert: POST /rest/v1/messages
        if (reqUrl.pathname === '/rest/v1/messages' && req.method === 'POST') {
          const payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
          recordedInserts.push({ table: 'messages', payload });

          if (simulateDbInsertError) {
            send(500, simulateDbInsertError);
            return;
          }

          send(201, {
            id: IDS.msgSaved,
            wo_id: payload.wo_id,
            sender_id: payload.sender_id,
            body: payload.body,
            created_at: '2026-12-22T09:00:00.000Z',
          });
          return;
        }

        // Any insert to wo_messages must fail loudly
        if (reqUrl.pathname === '/rest/v1/wo_messages') {
          recordedInserts.push({ table: 'wo_messages', payload: {} });
          send(404, { code: 'PGRST205', message: 'Could not find table public.wo_messages' });
          return;
        }

        send(404, { error: `Unexpected route ${req.method} ${reqUrl.pathname}` });
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Failed to bind mock Supabase port');
      }
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

async function invokeHandler(
  handler: (req: ApiRequest, res: ApiResponse) => Promise<void>,
  opts: {
    method?: string;
    token?: string | null;
    body?: Record<string, unknown>;
  },
): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = Readable.from(opts.body ? [JSON.stringify(opts.body)] : []) as unknown as ApiRequest;
  req.method = opts.method ?? 'POST';
  req.url = '/api/chat-messages';
  req.headers = {
    'content-type': 'application/json',
    ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
  };
  req.body = opts.body;

  let statusCode = 200;
  let responseBody = '';
  const headers = new Map<string, string>();

  const res = {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), String(value));
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      responseBody = JSON.stringify(payload);
      return res;
    },
    end(chunk?: string) {
      if (chunk) responseBody += chunk;
    },
  } as unknown as ApiResponse;

  Object.defineProperty(res, 'statusCode', {
    get: () => statusCode,
    set: (v: number) => {
      statusCode = v;
    },
  });

  await handler(req, res);
  return {
    status: statusCode,
    json: responseBody ? (JSON.parse(responseBody) as Record<string, unknown>) : {},
  };
}

async function runTests(): Promise<void> {
  const mock = await startMockSupabase();
  process.env.SUPABASE_URL = mock.url;
  process.env.VITE_SUPABASE_URL = mock.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test-stub-key-not-a-secret';

  const { default: handler, isCallerAssignedToWorkOrder } = await import('../api/chat-messages.js');
  const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

  async function testCase(name: string, fn: () => Promise<void>): Promise<void> {
    simulateMissingDeletedAtColumn = false;
    simulateDbInsertError = null;
    recordedInserts.length = 0;
    recordedWoSelects.length = 0;
    try {
      await fn();
      results.push({ name, status: 'PASS' });
    } catch (err) {
      results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
    }
  }

  await testCase('Superadmin mengirim pesan -> 201 & exact public.messages contract', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: '  Halo tim lapangan  ' },
    });
    assert.equal(res.status, 201);
    assert.equal(recordedInserts.length, 1);
    assert.equal(recordedInserts[0].table, 'messages');
    assert.deepEqual(Object.keys(recordedInserts[0].payload).sort(), ['body', 'sender_id', 'wo_id']);
    assert.equal(recordedInserts[0].payload.sender_id, IDS.superadmin);
    assert.equal(recordedInserts[0].payload.body, 'Halo tim lapangan');
  });

  await testCase('Dispatch mengirim pesan -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: { woId: IDS.woActive, body: 'Silakan update progres.' },
    });
    assert.equal(res.status, 201);
    assert.equal(recordedInserts.length, 1);
    assert.equal(recordedInserts[0].payload.sender_id, IDS.dispatch);
  });

  await testCase('Leader mengirim pesan -> HTTP 403 LEADER_READ_ONLY', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-leader',
      body: { woId: IDS.woActive, body: 'Percobaan kirim leader' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'LEADER_READ_ONLY');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer mengirim pesan pada WO sendiri -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woActive, body: 'Sudah di lokasi.' },
    });
    assert.equal(res.status, 201);
    assert.equal(recordedInserts.length, 1);
    assert.equal(recordedInserts[0].payload.sender_id, IDS.installerOwner);
  });

  await testCase('Installer mengirim pesan pada WO orang lain -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-other',
      body: { woId: IDS.woActive, body: 'Coba kirim ke WO orang lain' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer ditolak saat installer_id NULL walau nama cocok -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woNullInstallerNameMatch, body: 'Fallback nama harus ditolak' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
    assert.equal(recordedWoSelects.length, 1);
    assert.deepEqual(recordedWoSelects[0].split(',').map((s) => s.trim()).sort(), ['deleted_at', 'id', 'installer_id']);
  });

  await testCase('Installer ditolak saat installer_id NULL walau email cocok -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woNullInstallerEmailMatch, body: 'Fallback email harus ditolak' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer ditolak saat installer_id NULL walau UUID tertulis di kolom teks installer -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woNullInstallerUuidTextMatch, body: 'Fallback teks UUID harus ditolak' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer ditolak saat installer_id bukan UUID valid -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woInvalidInstallerId, body: 'installer_id tidak valid harus ditolak' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer ditolak saat installer_id milik orang lain walau nama teks cocok -> HTTP 403 OUT_OF_SCOPE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woMismatchIdWithNameMatch, body: 'Mismatch UUID harus ditolak' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.json.code, 'OUT_OF_SCOPE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Installer pemilik diterima saat installer_id UUID uppercase cocok -> 201', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-installer-owner',
      body: { woId: IDS.woUppercaseInstallerId, body: 'UUID case-insensitive valid.' },
    });
    assert.equal(res.status, 201);
    assert.equal(recordedInserts.length, 1);
    assert.equal(recordedInserts[0].payload.sender_id, IDS.installerOwner);
  });

  await testCase('isCallerAssignedToWorkOrder menolak nilai null/non-string/UUID tidak valid', async () => {
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: null }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: undefined }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: 12345 }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: 'invalid-uuid' }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: 'invalid-caller-id' }, { installer_id: IDS.installerOwner }), false);
    assert.equal(isCallerAssignedToWorkOrder({ userId: IDS.installerOwner }, { installer_id: IDS.installerOwner }), true);
  });

  await testCase('Akun nonaktif mengirim pesan -> HTTP 403', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-inactive',
      body: { woId: IDS.woActive, body: 'Pesan akun nonaktif' },
    });
    assert.equal(res.status, 403);
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Akun tanpa profil valid mengirim pesan -> HTTP 403', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-no-profile',
      body: { woId: IDS.woActive, body: 'Pesan tanpa profil' },
    });
    assert.equal(res.status, 403);
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('JWT invalid -> HTTP 401', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-invalid',
      body: { woId: IDS.woActive, body: 'Halo' },
    });
    assert.equal(res.status, 401);
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('JWT expired -> HTTP 401', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-expired',
      body: { woId: IDS.woActive, body: 'Halo' },
    });
    assert.equal(res.status, 401);
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('WO ID bukan UUID -> HTTP 400 INVALID_WO_ID', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: 'not-a-uuid', body: 'Halo' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'INVALID_WO_ID');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('WO tidak ditemukan -> HTTP 404 WO_NOT_FOUND', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woMissing, body: 'Halo' },
    });
    assert.equal(res.status, 404);
    assert.equal(res.json.code, 'WO_NOT_FOUND');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('WO soft-deleted -> HTTP 410 WO_SOFT_DELETED', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woDeleted, body: 'Halo' },
    });
    assert.equal(res.status, 410);
    assert.equal(res.json.code, 'WO_SOFT_DELETED');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Kolom deleted_at tidak tersedia -> HTTP 503 SOFT_DELETE_UNVERIFIABLE (fail-closed)', async () => {
    simulateMissingDeletedAtColumn = true;
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: 'Halo' },
    });
    assert.equal(res.status, 503);
    assert.equal(res.json.code, 'SOFT_DELETE_UNVERIFIABLE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Pesan kosong -> HTTP 400 EMPTY_MESSAGE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: '' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'EMPTY_MESSAGE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Pesan hanya whitespace -> HTTP 400 EMPTY_MESSAGE', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: '   \n\t  ' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'EMPTY_MESSAGE');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Pesan melebihi 4000 karakter -> HTTP 400 MESSAGE_TOO_LONG', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: 'a'.repeat(4001) },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'MESSAGE_TOO_LONG');
    assert.equal(recordedInserts.length, 0);
  });

  await testCase('Payload memalsukan sender_id/role/sender_name -> tetap ditentukan server', async () => {
    const res = await invokeHandler(handler, {
      token: 'tok-dispatch',
      body: {
        woId: IDS.woActive,
        body: 'Tes spoof',
        sender_id: IDS.superadmin,
        senderId: IDS.superadmin,
        role: 'superadmin',
        sender_name: 'Hacker',
        sender_role: 'superadmin',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(recordedInserts.length, 1);
    assert.deepEqual(Object.keys(recordedInserts[0].payload).sort(), ['body', 'sender_id', 'wo_id']);
    assert.equal(recordedInserts[0].payload.sender_id, IDS.dispatch);
    const msg = res.json.message as Record<string, unknown>;
    assert.equal(msg.senderId, IDS.dispatch);
    assert.equal(msg.senderName, 'Dispatch Satu');
    assert.equal(msg.senderRole, 'dispatch');
  });

  await testCase('Error database INSERT -> tidak retry fallback & tidak bocorkan detail SQL', async () => {
    simulateDbInsertError = {
      code: '42703',
      message: 'column "fake_col" of relation "secret_internal" does not exist; token=xyz',
    };
    const res = await invokeHandler(handler, {
      token: 'tok-superadmin',
      body: { woId: IDS.woActive, body: 'Tes error DB' },
    });
    assert.equal(res.status, 500);
    assert.equal(recordedInserts.length, 1); // Tidak ada fallback INSERT kedua
    const serialized = JSON.stringify(res.json).toLowerCase();
    assert.equal(serialized.includes('secret_internal'), false);
    assert.equal(serialized.includes('fake_col'), false);
    assert.equal(serialized.includes('token='), false);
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

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
