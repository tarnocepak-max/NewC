/**
 * Direct RLS Verification Script — public.messages (PostgREST + authenticated user JWT)
 *
 * IMPORTANT:
 *   * Uses ONLY SUPABASE_URL, SUPABASE_ANON_KEY, and authenticated user JWTs.
 *   * NEVER uses or requests SUPABASE_SERVICE_ROLE_KEY.
 *   * Do NOT run in production without dedicated test Work Order IDs & cleanup plan.
 *
 * Required env vars:
 *   SUPABASE_URL
 *   SUPABASE_ANON_KEY
 *   TEST_WO_ID_OWNED_BY_INSTALLER
 *   TEST_JWT_SUPERADMIN
 *   TEST_JWT_DISPATCH
 *   TEST_JWT_LEADER
 *   TEST_JWT_INSTALLER_OWNER
 *   TEST_JWT_INSTALLER_OTHER
 *   TEST_JWT_NO_PROFILE
 *
 * Usage:
 *   node scripts/verify-livechat-rls.mjs
 */

const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const anonKey = process.env.SUPABASE_ANON_KEY || '';
const woId = process.env.TEST_WO_ID_OWNED_BY_INSTALLER || '';

const cases = [
  { label: 'Superadmin INSERT', jwtEnv: 'TEST_JWT_SUPERADMIN', expectAllowed: true },
  { label: 'Dispatch INSERT', jwtEnv: 'TEST_JWT_DISPATCH', expectAllowed: true },
  { label: 'Leader INSERT', jwtEnv: 'TEST_JWT_LEADER', expectAllowed: false },
  { label: 'Installer INSERT (WO sendiri)', jwtEnv: 'TEST_JWT_INSTALLER_OWNER', expectAllowed: true },
  { label: 'Installer INSERT (WO orang lain)', jwtEnv: 'TEST_JWT_INSTALLER_OTHER', expectAllowed: false },
  { label: 'Akun tanpa profil valid INSERT', jwtEnv: 'TEST_JWT_NO_PROFILE', expectAllowed: false },
];

if (!url || !anonKey || !woId) {
  console.log('[BLOCKED] Missing SUPABASE_URL, SUPABASE_ANON_KEY, or TEST_WO_ID_OWNED_BY_INSTALLER.');
  console.log('Provide test environment variables and authenticated JWTs to execute direct RLS checks.');
  process.exit(2);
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
  } else {
    console.log(`[FAIL] ${tc.label} (HTTP ${res.status}, expected ${tc.expectAllowed ? 'ALLOWED' : 'DENIED'})`);
    failed += 1;
  }
}

if (failed > 0) process.exit(1);
if (blocked > 0) process.exit(2);
