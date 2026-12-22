/**
 * Direct RLS Verification Script — public.messages (PostgREST + authenticated user JWT)
 *
 * SAFETY & SCOPE:
 *   * Uses ONLY SUPABASE_URL, SUPABASE_ANON_KEY, and authenticated user JWTs.
 *   * NEVER reads, requires, or uses SUPABASE_SERVICE_ROLE_KEY.
 *   * NEVER modifies or deletes existing Work Orders or messages.
 *   * Writes ONLY to a dedicated test Work Order explicitly confirmed via env flags.
 *   * Exits with status BLOCKED (exit code 2) if dedicated test WO or confirmation is missing.
 *
 * Required env vars:
 *   SUPABASE_URL
 *   SUPABASE_ANON_KEY
 *   TEST_WO_ID_OWNED_BY_INSTALLER   (UUID of a dedicated test WO, NOT a production WO)
 *   CONFIRM_DEDICATED_TEST_WO=YES   (Explicit attestation that the WO is dedicated for testing)
 *   TEST_ALLOW_RLS_WRITES=YES       (Explicit opt-in allowing test INSERT probes to that test WO)
 *   TEST_JWT_SUPERADMIN
 *   TEST_JWT_DISPATCH
 *   TEST_JWT_LEADER
 *   TEST_JWT_INSTALLER_OWNER
 *   TEST_JWT_INSTALLER_OTHER
 *   TEST_JWT_INACTIVE
 *   TEST_JWT_NO_PROFILE
 *
 * Usage:
 *   node scripts/verify-livechat-rls.mjs
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const anonKey = process.env.SUPABASE_ANON_KEY || '';
const woId = (process.env.TEST_WO_ID_OWNED_BY_INSTALLER || '').trim();
const confirmDedicatedTestWo = (process.env.CONFIRM_DEDICATED_TEST_WO || '').trim();
const allowRlsWrites = (process.env.TEST_ALLOW_RLS_WRITES || '').trim();

const cases = [
  { label: 'Superadmin INSERT', jwtEnv: 'TEST_JWT_SUPERADMIN', expectAllowed: true },
  { label: 'Dispatch INSERT', jwtEnv: 'TEST_JWT_DISPATCH', expectAllowed: true },
  { label: 'Leader INSERT', jwtEnv: 'TEST_JWT_LEADER', expectAllowed: false },
  { label: 'Installer INSERT (WO sendiri)', jwtEnv: 'TEST_JWT_INSTALLER_OWNER', expectAllowed: true },
  { label: 'Installer INSERT (WO orang lain)', jwtEnv: 'TEST_JWT_INSTALLER_OTHER', expectAllowed: false },
  { label: 'Akun nonaktif INSERT', jwtEnv: 'TEST_JWT_INACTIVE', expectAllowed: false },
  { label: 'Akun tanpa profil valid INSERT', jwtEnv: 'TEST_JWT_NO_PROFILE', expectAllowed: false },
];

function blockAndExit(reason) {
  console.log(`[BLOCKED] ${reason}`);
  console.log('No database requests were sent. No service_role key is ever used by this script.');
  console.log(`\nSummary — PASS: 0, FAIL: 0, BLOCKED: ${cases.length}`);
  process.exit(2);
}

if (!url || !anonKey) {
  blockAndExit('Missing SUPABASE_URL or SUPABASE_ANON_KEY.');
}

if (!woId || !UUID_RE.test(woId)) {
  blockAndExit('Missing or invalid TEST_WO_ID_OWNED_BY_INSTALLER (dedicated test Work Order UUID required).');
}

if (confirmDedicatedTestWo !== 'YES') {
  blockAndExit('Missing CONFIRM_DEDICATED_TEST_WO=YES attestation. Refusing to run against an unconfirmed Work Order.');
}

if (allowRlsWrites !== 'YES') {
  blockAndExit('Missing TEST_ALLOW_RLS_WRITES=YES opt-in. Refusing to perform INSERT probes.');
}

function decodeJwtSub(jwt) {
  try {
    const part = jwt.split('.')[1];
    if (!part) return null;
    const json = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return typeof json.sub === 'string' ? json.sub : null;
  } catch {
    return null;
  }
}

let passed = 0;
let blocked = 0;
let failed = 0;

for (const tc of cases) {
  const jwt = process.env[tc.jwtEnv] || '';
  if (!jwt) {
    console.log(`[BLOCKED] ${tc.label} — env ${tc.jwtEnv} belum tersedia.`);
    blocked += 1;
    continue;
  }

  const sub = decodeJwtSub(jwt);
  if (!sub) {
    console.log(`[BLOCKED] ${tc.label} — gagal membaca claim sub dari ${tc.jwtEnv}.`);
    blocked += 1;
    continue;
  }

  const res = await fetch(`${url}/rest/v1/messages`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      wo_id: woId,
      sender_id: sub,
      body: `[RLS-TEST] ${tc.label} ${new Date().toISOString()}`,
    }),
  });

  const allowed = res.ok;
  if (allowed === tc.expectAllowed) {
    console.log(`[PASS] ${tc.label} (HTTP ${res.status}, expected ${tc.expectAllowed ? 'ALLOWED' : 'DENIED'})`);
    passed += 1;
  } else {
    console.log(`[FAIL] ${tc.label} (HTTP ${res.status}, expected ${tc.expectAllowed ? 'ALLOWED' : 'DENIED'})`);
    failed += 1;
  }
}

console.log(`\nSummary — PASS: ${passed}, FAIL: ${failed}, BLOCKED: ${blocked}`);
if (failed > 0) process.exit(1);
if (blocked > 0) process.exit(2);
