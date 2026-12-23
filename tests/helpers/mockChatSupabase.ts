import http from 'node:http';
import { Readable } from 'node:stream';
import type { ApiRequest, ApiResponse } from '../../api/_lib/authGuard.js';

export const IDS = {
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
  file1: 'e1111111-1111-4111-8111-111111111111.jpg',
  file2: 'e2222222-2222-4222-8222-222222222222.png',
  fileBig: 'e3333333-3333-4333-8333-333333333333.jpg',
  fileSvg: 'e4444444-4444-4444-8444-444444444444.webp',
  fileMissing: 'e5555555-5555-4555-8555-555555555555.jpg',
};

const PROFILES = new Map([
  [IDS.superadmin, { id: IDS.superadmin, role: 'superadmin', active: true, full_name: 'Admin Utama', email: 'admin@test.local', contractor_id: null, area: null }],
  [IDS.dispatch, { id: IDS.dispatch, role: 'dispatch', active: true, full_name: 'Dispatch Satu', email: 'dispatch@test.local', contractor_id: null, area: null }],
  [IDS.leader, { id: IDS.leader, role: 'leader', active: true, full_name: 'Leader Area', email: 'leader@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.installerOwner, { id: IDS.installerOwner, role: 'installer', active: true, full_name: 'Installer Pemilik', email: 'owner@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.installerOther, { id: IDS.installerOther, role: 'installer', active: true, full_name: 'Installer Lain', email: 'other@test.local', contractor_id: 'ctr-1', area: 'Area A' }],
  [IDS.inactiveUser, { id: IDS.inactiveUser, role: 'dispatch', active: false, full_name: 'Akun Nonaktif', email: 'inactive@test.local', contractor_id: null, area: null }],
]);

const WORK_ORDERS = new Map([
  [IDS.woActive, { id: IDS.woActive, installer_id: IDS.installerOwner, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woDeleted, { id: IDS.woDeleted, installer_id: IDS.installerOwner, installer: 'Installer Pemilik', deleted_at: '2026-12-01T00:00:00.000Z' }],
  [IDS.woNullInstallerNameMatch, { id: IDS.woNullInstallerNameMatch, installer_id: null, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woNullInstallerEmailMatch, { id: IDS.woNullInstallerEmailMatch, installer_id: null, installer: 'owner@test.local', deleted_at: null }],
  [IDS.woNullInstallerUuidTextMatch, { id: IDS.woNullInstallerUuidTextMatch, installer_id: null, installer: IDS.installerOwner, deleted_at: null }],
  [IDS.woInvalidInstallerId, { id: IDS.woInvalidInstallerId, installer_id: 'not-a-valid-uuid', installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woMismatchIdWithNameMatch, { id: IDS.woMismatchIdWithNameMatch, installer_id: IDS.installerOther, installer: 'Installer Pemilik', deleted_at: null }],
  [IDS.woUppercaseInstallerId, { id: IDS.woUppercaseInstallerId, installer_id: IDS.installerOwner.toUpperCase(), installer: null, deleted_at: null }],
]);

const TOKENS = new Map([
  ['tok-superadmin', IDS.superadmin],
  ['tok-dispatch', IDS.dispatch],
  ['tok-leader', IDS.leader],
  ['tok-installer-owner', IDS.installerOwner],
  ['tok-installer-other', IDS.installerOther],
  ['tok-inactive', IDS.inactiveUser],
  ['tok-no-profile', IDS.noProfileUser],
]);

const MOCK_STORAGE_OBJECTS = new Map([
  [
    `${IDS.woActive}/${IDS.superadmin}`,
    [
      { name: IDS.file1, metadata: { size: 245000, mimetype: 'image/jpeg' } },
      { name: IDS.file2, metadata: { size: 512000, mimetype: 'image/png' } },
      { name: IDS.fileBig, metadata: { size: 5 * 1024 * 1024 + 1, mimetype: 'image/jpeg' } },
      { name: IDS.fileSvg, metadata: { size: 1200, mimetype: 'image/svg+xml' } },
    ],
  ],
  [`${IDS.woActive}/${IDS.dispatch}`, [{ name: IDS.file1, metadata: { size: 180000, mimetype: 'image/jpeg' } }]],
  [
    `${IDS.woActive}/${IDS.installerOwner}`,
    [
      { name: IDS.file1, metadata: { size: 210000, mimetype: 'image/jpeg' } },
      { name: IDS.file2, metadata: { size: 320000, mimetype: 'image/png' } },
      { name: IDS.fileBig, metadata: { size: 5 * 1024 * 1024 + 1, mimetype: 'image/jpeg' } },
      { name: IDS.fileSvg, metadata: { size: 1200, mimetype: 'image/svg+xml' } },
    ],
  ],
  [`${IDS.woUppercaseInstallerId}/${IDS.installerOwner}`, [{ name: IDS.file1, metadata: { size: 190000, mimetype: 'image/jpeg' } }]],
  [`${IDS.woDeleted}/${IDS.installerOwner}`, [{ name: IDS.file1, metadata: { size: 190000, mimetype: 'image/jpeg' } }]],
  [`${IDS.woNullInstallerNameMatch}/${IDS.installerOwner}`, [{ name: IDS.file1, metadata: { size: 190000, mimetype: 'image/jpeg' } }]],
  [`${IDS.woActive}/${IDS.installerOther}`, [{ name: IDS.file1, metadata: { size: 190000, mimetype: 'image/jpeg' } }]],
]);

export interface MockChatState {
  simulateMissingDeletedAtColumn: boolean;
  simulateMissingAttachmentsColumn: boolean;
  simulateMissingCategoryColumn: boolean;
  simulateMissingChatBucket: boolean;
  simulateDbInsertError: { code: string; message: string } | null;
  recordedInserts: Array<{ table: string; payload: Record<string, unknown> }>;
  recordedWoSelects: string[];
}

export function createMockChatState(): MockChatState {
  return {
    simulateMissingDeletedAtColumn: false,
    simulateMissingAttachmentsColumn: false,
    simulateMissingCategoryColumn: false,
    simulateMissingChatBucket: false,
    simulateDbInsertError: null,
    recordedInserts: [],
    recordedWoSelects: [],
  };
}

export function resetMockChatState(state: MockChatState): void {
  state.simulateMissingDeletedAtColumn = false;
  state.simulateMissingAttachmentsColumn = false;
  state.simulateMissingCategoryColumn = false;
  state.simulateMissingChatBucket = false;
  state.simulateDbInsertError = null;
  state.recordedInserts.length = 0;
  state.recordedWoSelects.length = 0;
}

export function startMockSupabase(state: MockChatState): Promise<{ url: string; close: () => Promise<void> }> {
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

        if (reqUrl.pathname === '/auth/v1/user' && req.method === 'GET') {
          const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
          const userId = TOKENS.get(token);
          if (!userId) { send(401, { message: token === 'tok-expired' ? 'JWT expired' : 'invalid JWT' }); return; }
          const profile = PROFILES.get(userId);
          send(200, { id: userId, aud: 'authenticated', role: 'authenticated', email: profile?.email || 'noprofile@test.local', app_metadata: {}, user_metadata: {} });
          return;
        }
        if (reqUrl.pathname === '/rest/v1/profiles' && req.method === 'GET') {
          const profile = PROFILES.get((reqUrl.searchParams.get('id') || '').replace(/^eq\./, ''));
          if ((req.headers.accept || '').includes('vnd.pgrst.object')) {
            if (!profile) { send(406, { code: 'PGRST116', message: '0 rows' }); return; }
            send(200, profile); return;
          }
          send(200, profile ? [profile] : []);
          return;
        }
        if (reqUrl.pathname === '/rest/v1/work_orders' && req.method === 'GET') {
          const selectParam = reqUrl.searchParams.get('select') || '';
          state.recordedWoSelects.push(selectParam);
          if (state.simulateMissingDeletedAtColumn && selectParam.includes('deleted_at')) {
            send(400, { code: '42703', message: 'column work_orders.deleted_at does not exist' }); return;
          }
          const wo = WORK_ORDERS.get((reqUrl.searchParams.get('id') || '').replace(/^eq\./, ''));
          send(200, wo ? [wo] : []);
          return;
        }
        if (reqUrl.pathname === '/storage/v1/object/list/chat-attachments' && req.method === 'POST') {
          if (state.simulateMissingChatBucket) { send(404, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' }); return; }
          const body = rawBody ? (JSON.parse(rawBody) as { prefix?: string; search?: string }) : {};
          const entries = MOCK_STORAGE_OBJECTS.get((body.prefix || '').replace(/\/+$/, '')) ?? [];
          send(200, body.search ? entries.filter((e) => e.name.includes(body.search!)) : entries);
          return;
        }
        if (reqUrl.pathname === '/rest/v1/messages' && req.method === 'POST') {
          const payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
          state.recordedInserts.push({ table: 'messages', payload });
          if (state.simulateMissingAttachmentsColumn && 'attachments' in payload) {
            send(400, { code: 'PGRST204', message: "Could not find the 'attachments' column of 'messages' in the schema cache" }); return;
          }
          if (state.simulateMissingCategoryColumn && 'category' in payload) {
            send(400, { code: 'PGRST204', message: "Could not find the 'category' column of 'messages' in the schema cache" }); return;
          }
          if (state.simulateDbInsertError) { send(500, state.simulateDbInsertError); return; }
          send(201, {
            id: IDS.msgSaved,
            wo_id: payload.wo_id,
            sender_id: payload.sender_id,
            body: payload.body,
            ...('attachments' in payload ? { attachments: payload.attachments } : {}),
            ...('category' in payload ? { category: payload.category } : {}),
            created_at: '2026-12-22T09:00:00.000Z',
          });
          return;
        }
        send(404, { error: `Unexpected route ${req.method} ${reqUrl.pathname}` });
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Failed to bind mock Supabase port');
      resolve({ url: `http://127.0.0.1:${addr.port}`, close: () => new Promise<void>((r) => server.close(() => r())) });
    });
  });
}

export async function invokeHandler(
  handler: (req: ApiRequest, res: ApiResponse) => Promise<void>,
  opts: { method?: string; token?: string | null; body?: Record<string, unknown> },
): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = Readable.from(opts.body ? [JSON.stringify(opts.body)] : []) as unknown as ApiRequest;
  req.method = opts.method ?? 'POST';
  req.url = '/api/chat-messages';
  req.headers = { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) };
  req.body = opts.body;
  let statusCode = 200;
  let responseBody = '';
  const headers = new Map<string, string>();
  const res = {
    setHeader(name: string, value: string) { headers.set(name.toLowerCase(), String(value)); },
    getHeader(name: string) { return headers.get(name.toLowerCase()); },
    status(code: number) { statusCode = code; return res; },
    json(payload: unknown) { responseBody = JSON.stringify(payload); return res; },
    end(chunk?: string) { if (chunk) responseBody += chunk; },
  } as unknown as ApiResponse;
  Object.defineProperty(res, 'statusCode', { get: () => statusCode, set: (v: number) => { statusCode = v; } });
  await handler(req, res);
  return { status: statusCode, json: responseBody ? (JSON.parse(responseBody) as Record<string, unknown>) : {} };
}
