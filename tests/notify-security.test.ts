import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const UUID_WO = '11111111-1111-4111-8111-111111111111';
const UUID_INST = '22222222-2222-4222-8222-222222222222';
const UUID_LEADER = '33333333-3333-4333-8333-333333333333';
const UUID_DISPATCH = '44444444-4444-4444-8444-444444444444';
const UUID_SUPER = '55555555-5555-4555-8555-555555555555';
const UUID_CT_A = '66666666-6666-4666-8666-666666666666';
const UUID_CT_B = '77777777-7777-4777-8777-777777777777';

interface FakeDbState {
  caller: {
    userId: string;
    role: 'superadmin' | 'dispatch' | 'leader' | 'installer';
    email: string;
    fullName: string;
  };
  settings: { enabled: boolean; onAssign: boolean; onRevision: boolean; replyTo: string };
  woRow: Record<string, unknown> | null;
  woError: { message: string } | null;
  profileRow: Record<string, unknown> | null;
  profileError: { message: string } | null;
  authEmail: string | null;
  authError: { message: string } | null;
  contractorRow: Record<string, unknown> | null;
  contractorError: { message: string } | null;
  leaderScopes: Array<{ contractor_id: string; area: string }>;
  leaderScopesError: { message: string } | null;
  fetchCalls: Array<{ url: string; body: Record<string, unknown> }>;
}

function makeFakeReq(body: Record<string, unknown>) {
  return {
    method: 'POST',
    headers: { authorization: 'Bearer valid-token' },
    body,
    on: () => {},
  };
}

function makeFakeRes() {
  const state: { statusCode: number; payload: unknown; headers: Record<string, string> } = {
    statusCode: 200,
    payload: null,
    headers: {},
  };
  return {
    state,
    setHeader(key: string, val: string) {
      state.headers[key.toLowerCase()] = val;
    },
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.payload = payload;
      return this;
    },
    end(raw: string) {
      state.payload = JSON.parse(raw);
    },
  };
}

function makeDefaultDb(): FakeDbState {
  return {
    caller: {
      userId: UUID_DISPATCH,
      role: 'dispatch',
      email: 'dispatch@db.local',
      fullName: 'Dispatch DB',
    },
    settings: { enabled: true, onAssign: true, onRevision: true, replyTo: '' },
    woRow: {
      id: UUID_WO,
      wo_number: 'WO-DB-001',
      customer_name: 'Pelanggan DB',
      contractor_id: UUID_CT_A,
      area: 'Jakarta Selatan',
      appointment_date: '2026-12-30',
      deleted_at: null,
    },
    woError: null,
    profileRow: {
      id: UUID_INST,
      full_name: 'Installer DB',
      contractor_id: UUID_CT_A,
      area: 'Jakarta Selatan',
    },
    profileError: null,
    authEmail: 'installer-db@morajaws.local',
    authError: null,
    contractorRow: { id: UUID_CT_A, name: 'Kontraktor DB' },
    contractorError: null,
    leaderScopes: [{ contractor_id: UUID_CT_A, area: 'Jakarta Selatan' }],
    leaderScopesError: null,
    fetchCalls: [],
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.notify-security.tmp.mjs');
  await build({
    stdin: {
      contents: `export { default as handler } from ${JSON.stringify(path.resolve('api/notify.ts'))};`,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    plugins: [
      {
        name: 'notify-stubs',
        setup(b) {
          b.onResolve({ filter: /authGuard\.js$/ }, () => ({ path: 'authGuard', namespace: 'stub' }));
          b.onResolve({ filter: /supabaseAdmin\.js$/ }, () => ({ path: 'supabaseAdmin', namespace: 'stub' }));
          b.onLoad({ filter: /^authGuard$/, namespace: 'stub' }, () => ({
            loader: 'ts',
            contents: `
              export function requireMethod(req, res, allowed) {
                if (!allowed.includes((req.method || 'GET').toUpperCase())) {
                  res.status(405).json({ error: 'Method not allowed' });
                  return false;
                }
                return true;
              }
              export function sendJson(res, status, payload) {
                res.status(status).json(payload);
              }
              export async function requireAuth(_req, res, allowedRoles) {
                const c = globalThis.__notifyDb.caller;
                if (!allowedRoles.includes(c.role)) {
                  res.status(403).json({ error: 'Forbidden' });
                  return null;
                }
                return c;
              }
            `,
          }));
          b.onLoad({ filter: /^supabaseAdmin$/, namespace: 'stub' }, () => ({
            loader: 'ts',
            contents: `
              export function isAdminConfigured() { return true; }
              export function getServerSchemaConfig() {
                return {
                  profilesTable: 'profiles',
                  nameColumn: 'full_name',
                  contractorIdColumn: 'contractor_id',
                  areaColumn: 'area',
                  contractorsTable: 'contractors',
                  leaderScopesTable: 'leader_scopes',
                  auditLogsTable: 'audit_logs',
                  woTable: 'work_orders',
                };
              }
              export function getSupabaseAdmin() {
                return {
                  auth: {
                    admin: {
                      async getUserById() {
                        const db = globalThis.__notifyDb;
                        if (db.authError) return { data: null, error: db.authError };
                        if (!db.authEmail) return { data: { user: null }, error: null };
                        return { data: { user: { email: db.authEmail } }, error: null };
                      },
                    },
                  },
                  from(table) {
                    const db = globalThis.__notifyDb;
                    const filters = {};
                    const builder = {
                      select() { return builder; },
                      eq(k, v) { filters[k] = v; return builder; },
                      async insert() { return { error: null }; },
                      async maybeSingle() {
                        if (table === 'settings') return { data: { value: db.settings }, error: null };
                        if (table === 'work_orders') return { data: db.woRow, error: db.woError };
                        if (table === 'profiles') return { data: db.profileRow, error: db.profileError };
                        if (table === 'contractors') return { data: db.contractorRow, error: db.contractorError };
                        return { data: null, error: null };
                      },
                      then(resolve) {
                        if (table === 'leader_scopes') {
                          return resolve({ data: db.leaderScopes, error: db.leaderScopesError });
                        }
                        return resolve({ data: [], error: null });
                      },
                    };
                    return builder;
                  },
                };
              }
            `,
          }));
        },
      },
    ],
  });

  const g = globalThis as typeof globalThis & { __notifyDb?: FakeDbState };
  const origKey = process.env.RESEND_API_KEY;
  const origFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = 're_test_key';

  try {
    const { handler } = (await import(pathToFileURL(outFile).href)) as {
      handler: (req: unknown, res: unknown) => Promise<void>;
    };

    const installFetchStub = (db: FakeDbState) => {
      globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
        db.fetchCalls.push({
          url: String(url),
          body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
        });
        return new Response(JSON.stringify({ id: 'email-123' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch;
    };

    // 1. assign without woId / recipientUserId must be rejected (400), never use body email
    {
      const db = makeDefaultDb();
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(
        makeFakeReq({
          event: 'assign',
          recipientEmail: 'attacker@evil.example',
          woNumber: 'FAKE-WO',
        }),
        res,
      );
      assert.equal(res.state.statusCode, 400, 'assign tanpa woId & recipientUserId harus ditolak 400');
      assert.equal(db.fetchCalls.length, 0);
    }

    // 2. assign with spoofed body fields must strictly use DB email & DB WO data
    {
      const db = makeDefaultDb();
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(
        makeFakeReq({
          event: 'assign',
          woId: UUID_WO,
          recipientUserId: UUID_INST,
          recipientEmail: 'attacker@evil.example',
          recipientName: 'Fake Name',
          woNumber: 'WO-SPOOFED',
          customerName: 'Fake Customer',
          contractor: 'Fake Contractor',
          area: 'Fake Area',
          appointmentDate: '1999-01-01',
          actorName: 'Fake Actor',
          note: 'Tolong cek kabel',
        }),
        res,
      );
      assert.equal(res.state.statusCode, 200);
      assert.equal(db.fetchCalls.length, 1);
      const sent = db.fetchCalls[0].body;
      assert.deepEqual(sent.to, ['installer-db@morajaws.local']);
      assert.match(String(sent.subject), /WO-DB-001/);
      assert.doesNotMatch(String(sent.text), /WO-SPOOFED|Fake Customer|Fake Contractor|Fake Area|Fake Name|Fake Actor|1999-01-01|attacker@evil\.example/);
      assert.match(String(sent.text), /Pelanggan DB/);
      assert.match(String(sent.text), /Kontraktor DB/);
      assert.match(String(sent.text), /Jakarta Selatan/);
      assert.match(String(sent.text), /2026-12-30/);
      assert.match(String(sent.text), /Dispatch DB/);
      assert.match(String(sent.text), /Tolong cek kabel/);
    }

    // 3. Lookup failure (auth error) must reject, never fall back to client email
    {
      const db = makeDefaultDb();
      db.authError = { message: 'auth unavailable' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(
        makeFakeReq({
          event: 'revision',
          woId: UUID_WO,
          recipientUserId: UUID_INST,
          recipientEmail: 'fallback@evil.example',
        }),
        res,
      );
      assert.ok(res.state.statusCode >= 400, 'auth lookup gagal harus ditolak 4xx/5xx');
      assert.equal(db.fetchCalls.length, 0);
    }

    // 4. Lookup failure (WO not found or deleted) must reject
    {
      const db = makeDefaultDb();
      db.woRow = { ...(db.woRow as Record<string, unknown>), deleted_at: '2026-12-29T00:00:00Z' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'assign', woId: UUID_WO, recipientUserId: UUID_INST }), res);
      assert.equal(res.state.statusCode, 404);
      assert.equal(db.fetchCalls.length, 0);
    }

    // 5. Contractor lookup error must reject (no client fallback)
    {
      const db = makeDefaultDb();
      db.contractorError = { message: 'contractors down' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(
        makeFakeReq({ event: 'assign', woId: UUID_WO, recipientUserId: UUID_INST, contractor: 'Client Fallback' }),
        res,
      );
      assert.equal(res.state.statusCode, 500);
      assert.equal(db.fetchCalls.length, 0);
    }

    // 6. Leader scope check: WO outside leader_scopes -> 403
    {
      const db = makeDefaultDb();
      db.caller = { userId: UUID_LEADER, role: 'leader', email: 'leader@db.local', fullName: 'Leader A' };
      db.woRow = { ...(db.woRow as Record<string, unknown>), contractor_id: UUID_CT_B };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'assign', woId: UUID_WO, recipientUserId: UUID_INST }), res);
      assert.equal(res.state.statusCode, 403);
      assert.equal(db.fetchCalls.length, 0);
    }

    // 7. Leader scope check: recipient outside leader_scopes -> 403
    {
      const db = makeDefaultDb();
      db.caller = { userId: UUID_LEADER, role: 'leader', email: 'leader@db.local', fullName: 'Leader A' };
      db.profileRow = { ...(db.profileRow as Record<string, unknown>), area: 'Jakarta Utara' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'assign', woId: UUID_WO, recipientUserId: UUID_INST }), res);
      assert.equal(res.state.statusCode, 403);
      assert.equal(db.fetchCalls.length, 0);
    }

    // 8. Leader scope check: leader_scopes query error -> 500
    {
      const db = makeDefaultDb();
      db.caller = { userId: UUID_LEADER, role: 'leader', email: 'leader@db.local', fullName: 'Leader A' };
      db.leaderScopesError = { message: 'db error' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'assign', woId: UUID_WO, recipientUserId: UUID_INST }), res);
      assert.equal(res.state.statusCode, 500);
      assert.equal(db.fetchCalls.length, 0);
    }

    // 9. Leader scope check: BOTH WO and recipient in scope -> 200
    {
      const db = makeDefaultDb();
      db.caller = { userId: UUID_LEADER, role: 'leader', email: 'leader@db.local', fullName: 'Leader A' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'revision', woId: UUID_WO, recipientUserId: UUID_INST }), res);
      assert.equal(res.state.statusCode, 200);
      assert.equal(db.fetchCalls.length, 1);
    }

    // 10. Event test remains strictly superadmin only
    {
      const db = makeDefaultDb();
      db.caller = { userId: UUID_DISPATCH, role: 'dispatch', email: 'dispatch@db.local', fullName: 'Dispatch' };
      g.__notifyDb = db;
      installFetchStub(db);
      const res = makeFakeRes();
      await handler(makeFakeReq({ event: 'test', recipientEmail: 'a@b.com' }), res);
      assert.equal(res.state.statusCode, 403);
      assert.equal(db.fetchCalls.length, 0);

      db.caller = { userId: UUID_SUPER, role: 'superadmin', email: 'admin@db.local', fullName: 'Superadmin' };
      const resOk = makeFakeRes();
      await handler(makeFakeReq({ event: 'test', recipientEmail: 'uji@morajaws.local' }), resOk);
      assert.equal(resOk.state.statusCode, 200);
      assert.equal(db.fetchCalls.length, 1);
      assert.deepEqual(db.fetchCalls[0].body.to, ['uji@morajaws.local']);
    }

    // 11. Client callers must NOT send spoofable email/WO fields for assign/revision
    const [assignModalSrc, assignExcelSrc, verifSrc] = await Promise.all([
      fs.readFile(path.resolve('src/components/AssignConfirmModal.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/AssignExcelPanel.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/VerificationPage.tsx'), 'utf8'),
    ]);
    for (const [name, src] of [
      ['AssignConfirmModal', assignModalSrc],
      ['AssignExcelPanel', assignExcelSrc],
      ['VerificationPage', verifSrc],
    ] as const) {
      const match = src.match(/sendWoEmailNotification\([\s\S]*?\}\);/);
      assert.ok(match, `${name} harus memanggil sendWoEmailNotification`);
      assert.equal(/recipientEmail|customerName|appointmentDate|actorName/.test(match[0]), false, `${name} tidak boleh mengirim metadata WO/email dari klien`);
    }
    assert.match(verifSrc, /selectedItem\.order\.installerId\s*&&/, 'VerificationPage hanya memanggil notify bila installerId tersedia');

    console.log('notify-security.test.ts: PASS');
  } finally {
    process.env.RESEND_API_KEY = origKey;
    globalThis.fetch = origFetch;
    delete g.__notifyDb;
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
