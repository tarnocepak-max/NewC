import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface MockSession {
  access_token: string;
  refresh_token?: string;
  user: {
    id: string;
    email: string;
    app_metadata?: Record<string, unknown>;
    user_metadata?: Record<string, unknown>;
  };
}

interface AuthSnapshot {
  user: { id: string; email: string; fullName?: string | null; role: string; active: boolean } | null;
  accessToken: string | null;
  loading: boolean;
  sessionStage: 'checking_session' | 'verifying_profile' | 'idle';
  authError: string | null;
  isPreviewMode: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error: string | null }>;
  signOut: () => Promise<void>;
  signOutAllDevices: () => Promise<{ ok: boolean; error: string | null }>;
  refreshProfile: () => Promise<void>;
  changeOwnPassword: (newPassword: string, confirmPassword: string) => Promise<{ ok: boolean; error: string | null }>;
}

interface HarnessController {
  emitAuthState: (event: string, session: MockSession | null) => void;
  setGetSessionHandler: (fn: () => Promise<{ data: { session: MockSession | null }; error: { message: string } | null }>) => void;
  setSignInHandler: (fn: () => Promise<{ data: { session: MockSession | null }; error: { message?: string; code?: string; status?: number } | null }>) => void;
  setSignOutHandler: (fn: (opts?: { scope?: string }) => Promise<{ error: { message: string } | null }>) => void;
  setFetchHandler: (fn: (url: string, init?: RequestInit) => Promise<Response>) => void;
  getAuditInserts: () => Array<{ table: string; payload: Record<string, unknown> }>;
  getAuth: () => AuthSnapshot;
  flushEffects: () => void;
  unmount: () => void;
  reset: () => void;
}

const HOOK_REACT_RUNTIME = `
let states = [];
let refs = [];
let memos = [];
let callbacks = [];
let effects = [];
let pendingEffects = [];
let stateIdx = 0;
let refIdx = 0;
let memoIdx = 0;
let cbIdx = 0;
let effectIdx = 0;
let currentRender = null;
let currentValue = null;

function depsChanged(prev, next) {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

export function createContext(defaultValue) {
  return {
    _defaultValue: defaultValue,
    Provider({ value }) {
      currentValue = value;
      return { type: 'Provider', value };
    },
  };
}

export function useContext(ctx) {
  return currentValue ?? ctx._defaultValue;
}

export function useState(initial) {
  const idx = stateIdx++;
  if (!(idx in states)) {
    states[idx] = typeof initial === 'function' ? initial() : initial;
  }
  const setState = (next) => {
    const value = typeof next === 'function' ? next(states[idx]) : next;
    if (!Object.is(states[idx], value)) {
      states[idx] = value;
      if (currentRender) currentRender();
    }
  };
  return [states[idx], setState];
}

export function useRef(initial) {
  const idx = refIdx++;
  if (!(idx in refs)) {
    refs[idx] = { current: initial };
  }
  return refs[idx];
}

export function useMemo(factory, deps) {
  const idx = memoIdx++;
  const prev = memos[idx];
  if (!prev || depsChanged(prev.deps, deps)) {
    const value = factory();
    memos[idx] = { value, deps };
    return value;
  }
  return prev.value;
}

export function useCallback(fn, deps) {
  const idx = cbIdx++;
  const prev = callbacks[idx];
  if (!prev || depsChanged(prev.deps, deps)) {
    callbacks[idx] = { fn, deps };
    return fn;
  }
  return prev.fn;
}

export function useEffect(effect, deps) {
  const idx = effectIdx++;
  const prev = effects[idx];
  if (!prev || depsChanged(prev.deps, deps)) {
    pendingEffects.push({ idx, effect, deps, prevCleanup: prev?.cleanup });
  }
}

export function __mount(component, props) {
  const render = () => {
    stateIdx = 0;
    refIdx = 0;
    memoIdx = 0;
    cbIdx = 0;
    effectIdx = 0;
    pendingEffects = [];
    const el = component(props);
    if (el && el.value) currentValue = el.value;
    const toRun = pendingEffects;
    pendingEffects = [];
    for (const item of toRun) {
      if (typeof item.prevCleanup === 'function') item.prevCleanup();
      const cleanup = item.effect();
      effects[item.idx] = { deps: item.deps, cleanup };
    }
    return currentValue;
  };
  currentRender = render;
  return render();
}

export function __getValue() {
  return currentValue;
}

export function __unmount() {
  currentRender = null;
  for (const e of effects) {
    if (e && typeof e.cleanup === 'function') e.cleanup();
  }
  states = [];
  refs = [];
  memos = [];
  callbacks = [];
  effects = [];
  pendingEffects = [];
  currentValue = null;
}

export function __flush() {
  if (currentRender) currentRender();
}
`;

async function loadAuthHarness(): Promise<{
  mount: () => void;
  ctrl: HarnessController;
}> {
  const outFile = path.resolve('tests/.auth-sequence-guard.tmp.mjs');
  const entry = `
    import { AuthProvider } from ${JSON.stringify(path.resolve('src/context/AuthContext.tsx'))};
    import { __mount, __getValue, __unmount, __flush } from 'react';
    import { __ctrl } from ${JSON.stringify(path.resolve('src/lib/supabase.ts'))};

    export function mount() {
      __mount(AuthProvider, { children: null });
    }
    export const ctrl = {
      ...__ctrl,
      getAuth: () => __getValue(),
      flushEffects: () => __flush(),
      unmount: () => __unmount(),
    };
  `;

  await build({
    stdin: { contents: entry, resolveDir: path.resolve('.'), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    plugins: [
      {
        name: 'stub-react-hooks',
        setup(buildApi) {
          buildApi.onResolve({ filter: /^react$/ }, () => ({
            path: 'react-hook-stub',
            namespace: 'stub-react',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub-react' }, () => ({
            contents: HOOK_REACT_RUNTIME,
            loader: 'js',
          }));
          buildApi.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({
            path: 'react-jsx-stub',
            namespace: 'stub-jsx',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub-jsx' }, () => ({
            contents: `
              export function jsx(type, props) {
                if (typeof type === 'function') return type(props);
                return { type, props };
              }
              export const jsxs = jsx;
              export const Fragment = Symbol('Fragment');
            `,
            loader: 'js',
          }));
          buildApi.onResolve({ filter: /lib\/supabase(\.ts)?$/ }, () => ({
            path: 'supabase-stub',
            namespace: 'stub-supabase',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub-supabase' }, () => ({
            contents: `
              let authListener = null;
              let getSessionHandler = async () => ({ data: { session: null }, error: null });
              let signInHandler = async () => ({ data: { session: null }, error: null });
              let signOutHandler = async () => ({ error: null });
              let auditInserts = [];

              const client = {
                auth: {
                  getSession: () => getSessionHandler(),
                  signInWithPassword: () => signInHandler(),
                  signOut: (opts) => signOutHandler(opts),
                  setSession: async ({ access_token, refresh_token }) => ({
                    data: { session: { access_token, refresh_token, user: { id: 'u-set', email: 'u@test.local' } } },
                    error: null,
                  }),
                  refreshSession: async () => ({ data: { session: null }, error: null }),
                  onAuthStateChange: (cb) => {
                    authListener = cb;
                    return { data: { subscription: { unsubscribe: () => { authListener = null; } } } };
                  },
                },
                from: (table) => ({
                  insert: (payload) => {
                    auditInserts.push({ table, payload });
                    return Promise.resolve({ error: null });
                  },
                  select: () => ({
                    eq: () => ({
                      maybeSingle: async () => ({ data: null, error: null }),
                    }),
                  }),
                }),
                rpc: () => Promise.resolve({ data: null, error: null }),
              };

              export const isSupabaseConfigured = true;
              export function getSupabaseClient() {
                return client;
              }
              export const __ctrl = {
                emitAuthState(event, session) {
                  if (authListener) authListener(event, session);
                },
                setGetSessionHandler(fn) {
                  getSessionHandler = fn;
                },
                setSignInHandler(fn) {
                  signInHandler = fn;
                },
                setSignOutHandler(fn) {
                  signOutHandler = fn;
                },
                setFetchHandler(fn) {
                  globalThis.fetch = fn;
                },
                getAuditInserts() {
                  return [...auditInserts];
                },
                reset() {
                  auditInserts = [];
                  authListener = null;
                  getSessionHandler = async () => ({ data: { session: null }, error: null });
                  signInHandler = async () => ({ data: { session: null }, error: null });
                  signOutHandler = async () => ({ error: null });
                },
              };
            `,
            loader: 'js',
          }));
          buildApi.onResolve({ filter: /lib\/attendanceGate(\.ts)?$/ }, () => ({
            path: 'attendance-gate-stub',
            namespace: 'stub-gate',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub-gate' }, () => ({
            contents: `export function clearAllAttendanceExemptAcks() {}`,
            loader: 'js',
          }));
        },
      },
    ],
    define: { 'import.meta.env': '{}' },
  });

  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
      mount: () => void;
      ctrl: HarnessController;
    };
    return mod;
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function makeSession(userId: string, token: string): MockSession {
  return {
    access_token: token,
    refresh_token: `refresh-${token}`,
    user: { id: userId, email: `${userId}@test.local` },
  };
}

function makeMeResponse(userId: string, fullName: string, role = 'installer'): Response {
  return new Response(
    JSON.stringify({
      userId,
      email: `${userId}@test.local`,
      fullName,
      role,
      active: true,
      mustChangePassword: false,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

async function flushMicrotasks(turns = 20): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({
      name,
      status: 'FAIL',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

// Minimal window timer globals required by AuthContext ping effect
(globalThis as unknown as { window: Record<string, unknown> }).window = {
  setInterval: () => 1,
  clearInterval: () => undefined,
};

async function main() {
  const { mount, ctrl } = await loadAuthHarness();

  await testCase('Login: listener SIGNED_IN yang tertinggal tidak menimpa state atau menggandakan audit login', async () => {
    ctrl.reset();
    const dListener = createDeferred<Response>();
    const dDirect = createDeferred<Response>();
    let fetchCount = 0;

    ctrl.setGetSessionHandler(async () => ({ data: { session: null }, error: null }));
    ctrl.setFetchHandler(async () => {
      fetchCount += 1;
      return fetchCount === 1 ? dListener.promise : dDirect.promise;
    });

    mount();
    await flushMicrotasks();

    const session = makeSession('u-login', 'tok-login-1');
    ctrl.setSignInHandler(async () => {
      // Supabase memicu onAuthStateChange('SIGNED_IN') sebelum signIn memanggil applySession(data.session)
      ctrl.emitAuthState('SIGNED_IN', session);
      return { data: { session }, error: null };
    });

    const signInPromise = ctrl.getAuth().signIn('u-login@test.local', 'secret123');
    await flushMicrotasks();
    assert.equal(fetchCount, 2, 'Harus ada 2 panggilan /api/me (listener + direct applySession)');

    // Panggilan kedua (direct) selesai lebih dulu
    dDirect.resolve(makeMeResponse('u-login', 'Nama Baru'));
    const res = await signInPromise;
    await flushMicrotasks();

    assert.deepEqual(res, { ok: true, error: null });
    assert.equal(ctrl.getAuth().user?.fullName, 'Nama Baru');
    assert.equal(ctrl.getAuth().sessionStage, 'idle');

    // Panggilan pertama (listener lama) selesai belakangan -> harus diabaikan
    dListener.resolve(makeMeResponse('u-login', 'Nama Lama Stale'));
    await flushMicrotasks();

    assert.equal(ctrl.getAuth().user?.fullName, 'Nama Baru', 'Hasil listener lama tidak boleh menimpa state');
    assert.equal(
      ctrl.getAuditInserts().filter((x) => x.payload.action === 'login').length,
      1,
      'Audit login tidak boleh tercatat ganda',
    );
    ctrl.unmount();
  });

  await testCase('Logout (SIGNED_OUT): request profil/refresh in-flight dibuang dan tidak menghidupkan kembali user', async () => {
    ctrl.reset();
    const dInitial = createDeferred<Response>();
    const session = makeSession('u-1', 'tok-1');

    ctrl.setGetSessionHandler(async () => ({ data: { session }, error: null }));
    ctrl.setFetchHandler(async () => dInitial.promise);

    mount();
    await flushMicrotasks();
    assert.equal(ctrl.getAuth().sessionStage, 'verifying_profile');

    // User logout ketika /api/me masih in-flight
    ctrl.emitAuthState('SIGNED_OUT', null);
    assert.equal(ctrl.getAuth().user, null);
    assert.equal(ctrl.getAuth().accessToken, null);
    assert.equal(ctrl.getAuth().sessionStage, 'idle');
    assert.equal(ctrl.getAuth().loading, false);

    // Respon lama akhirnya tiba -> wajib dibuang
    dInitial.resolve(makeMeResponse('u-1', 'User Lama'));
    await flushMicrotasks();

    assert.equal(ctrl.getAuth().user, null, 'User tidak boleh muncul kembali setelah SIGNED_OUT');
    assert.equal(ctrl.getAuth().sessionStage, 'idle');
    ctrl.unmount();
  });

  await testCase('Logout via signOut(): sebelum SIGNED_OUT terpicu, audit log di-await; setelah SIGNED_OUT, refreshProfile lama dibuang', async () => {
    ctrl.reset();
    const dMe = createDeferred<Response>();
    const session = makeSession('u-out', 'tok-out');

    ctrl.setGetSessionHandler(async () => ({ data: { session }, error: null }));
    ctrl.setFetchHandler(async () => dMe.promise);
    ctrl.setSignOutHandler(async () => {
      ctrl.emitAuthState('SIGNED_OUT', null);
      return { error: null };
    });

    mount();
    await flushMicrotasks();

    const refreshPromise = ctrl.getAuth().refreshProfile();
    await flushMicrotasks();
    await ctrl.getAuth().signOut();

    // Perilaku nyata: sequence guard TIDAK membatalkan fetch /api/me yang sedang berjalan;
    // refreshProfile tetap pending sampai /api/me selesai, baru membuang hasil stale.
    let refreshSettledBeforeFetch = false;
    void refreshPromise.then(() => {
      refreshSettledBeforeFetch = true;
    });
    await flushMicrotasks();
    assert.equal(refreshSettledBeforeFetch, false, 'refreshProfile masih menunggu fetch /api/me selesai');
    assert.equal(ctrl.getAuth().user, null);
    assert.equal(ctrl.getAuth().sessionStage, 'idle');

    // Respon /api/me lama yang datang terlambat -> refreshProfile resolve undefined dan hasil dibuang
    dMe.resolve(makeMeResponse('u-out', 'Harusnya Dibuang'));
    const refreshResult = await refreshPromise;
    await flushMicrotasks();

    assert.equal(refreshResult, undefined);
    assert.equal(ctrl.getAuth().user, null);
    assert.equal(ctrl.getAuth().sessionStage, 'idle');
    ctrl.unmount();
  });

  await testCase('Token refresh: TOKEN_REFRESHED membatalkan refreshProfile lama dan memperbarui accessToken', async () => {
    ctrl.reset();
    const dOldRefresh = createDeferred<Response>();
    const dTokenRefresh = createDeferred<Response>();
    let fetchCall = 0;

    ctrl.setGetSessionHandler(async () => ({ data: { session: null }, error: null }));
    ctrl.setFetchHandler(async () => {
      fetchCall += 1;
      return fetchCall === 1 ? dOldRefresh.promise : dTokenRefresh.promise;
    });

    mount();
    await flushMicrotasks();

    // Mulai refreshProfile() dengan sesi token lama
    ctrl.setGetSessionHandler(async () => ({ data: { session: makeSession('u-tok', 'tok-old') }, error: null }));
    const oldRefreshPromise = ctrl.getAuth().refreshProfile();
    await flushMicrotasks();
    assert.equal(fetchCall, 1);

    // TOKEN_REFRESHED tiba saat refreshProfile lama masih menunggu /api/me
    ctrl.emitAuthState('TOKEN_REFRESHED', makeSession('u-tok', 'tok-new'));
    await flushMicrotasks();
    assert.equal(ctrl.getAuth().accessToken, 'tok-new');
    assert.equal(ctrl.getAuth().sessionStage, 'verifying_profile');
    assert.equal(fetchCall, 2);

    // Respon refreshProfile lama datang -> resolve undefined lebih cepat, tapi hasil diabaikan
    let oldResolved = false;
    void oldRefreshPromise.then(() => {
      oldResolved = true;
    });
    dOldRefresh.resolve(makeMeResponse('u-tok', 'Profil Stale'));
    await flushMicrotasks();

    assert.equal(oldResolved, true, 'Caller refreshProfile lama harus resolve lebih awal');
    assert.equal(ctrl.getAuth().user, null, 'Profil stale dari refreshProfile lama tidak boleh diterapkan');
    assert.equal(ctrl.getAuth().sessionStage, 'verifying_profile', 'Stage tetap verifying_profile sampai TOKEN_REFRESHED selesai');

    // Respon TOKEN_REFRESHED tiba -> diterapkan
    dTokenRefresh.resolve(makeMeResponse('u-tok', 'Profil Baru', 'dispatch'));
    await flushMicrotasks();

    assert.equal(ctrl.getAuth().user?.fullName, 'Profil Baru');
    assert.equal(ctrl.getAuth().user?.role, 'dispatch');
    assert.equal(ctrl.getAuth().accessToken, 'tok-new');
    assert.equal(ctrl.getAuth().sessionStage, 'idle');
    ctrl.unmount();
  });

  await testCase('Dua refreshProfile() paralel: panggilan pertama lambat diabaikan & tetap resolve undefined tanpa sinyal superseded', async () => {
    ctrl.reset();
    const dFirst = createDeferred<Response>();
    const dSecond = createDeferred<Response>();
    let fetchCall = 0;

    ctrl.setGetSessionHandler(async () => ({ data: { session: null }, error: null }));
    ctrl.setFetchHandler(async () => {
      fetchCall += 1;
      return fetchCall === 1 ? dFirst.promise : dSecond.promise;
    });

    mount();
    await flushMicrotasks();

    ctrl.setGetSessionHandler(async () => ({ data: { session: makeSession('u-rp', 'tok-rp') }, error: null }));
    const p1 = ctrl.getAuth().refreshProfile();
    await flushMicrotasks();
    const p2 = ctrl.getAuth().refreshProfile();
    await flushMicrotasks();

    // Panggilan ke-2 selesai duluan
    dSecond.resolve(makeMeResponse('u-rp', 'Hasil Terbaru'));
    const r2 = await p2;
    await flushMicrotasks();

    assert.equal(r2, undefined);
    assert.equal(ctrl.getAuth().user?.fullName, 'Hasil Terbaru');

    // Panggilan ke-1 selesai belakangan -> tetap resolve undefined, tidak menimpa state
    dFirst.resolve(makeMeResponse('u-rp', 'Hasil Lama'));
    const r1 = await p1;
    await flushMicrotasks();

    assert.equal(r1, undefined);
    assert.equal(ctrl.getAuth().user?.fullName, 'Hasil Terbaru', 'Panggilan pertama tidak boleh menimpa panggilan kedua');
    ctrl.unmount();
  });

  await testCase('signIn() saat SIGNED_OUT terjadi di tengah verifikasi profil tetap mengembalikan ok: true namun user null', async () => {
    ctrl.reset();
    const dMe = createDeferred<Response>();
    const session = makeSession('u-race', 'tok-race');

    ctrl.setGetSessionHandler(async () => ({ data: { session: null }, error: null }));
    ctrl.setSignInHandler(async () => ({ data: { session }, error: null }));
    ctrl.setFetchHandler(async () => dMe.promise);

    mount();
    await flushMicrotasks();

    const signInPromise = ctrl.getAuth().signIn('u-race@test.local', 'secret123');
    await flushMicrotasks();

    // Di tengah resolveProfileFromSupabase, SIGNED_OUT datang
    ctrl.emitAuthState('SIGNED_OUT', null);
    dMe.resolve(makeMeResponse('u-race', 'Tidak Boleh Aktif'));

    const res = await signInPromise;
    await flushMicrotasks();

    assert.deepEqual(res, { ok: true, error: null }, 'Perilaku saat ini: signIn tetap return ok: true');
    assert.equal(ctrl.getAuth().user, null, 'Sequence guard tetap mencegah user di-set setelah SIGNED_OUT');
    assert.equal(ctrl.getAuth().sessionStage, 'idle');
    ctrl.unmount();
  });

  await testCase('Dua TOKEN_REFRESHED paralel: event pertama yang lambat tidak boleh menimpa event kedua', async () => {
    ctrl.reset();
    const d1 = createDeferred<Response>();
    const d2 = createDeferred<Response>();
    let fetchCall = 0;

    ctrl.setGetSessionHandler(async () => ({ data: { session: null }, error: null }));
    ctrl.setFetchHandler(async () => {
      fetchCall += 1;
      return fetchCall === 1 ? d1.promise : d2.promise;
    });

    mount();
    await flushMicrotasks();

    ctrl.emitAuthState('TOKEN_REFRESHED', makeSession('u-tr', 'tok-v1'));
    await flushMicrotasks();
    ctrl.emitAuthState('TOKEN_REFRESHED', makeSession('u-tr', 'tok-v2'));
    await flushMicrotasks();

    d2.resolve(makeMeResponse('u-tr', 'Token V2 Profile'));
    await flushMicrotasks();
    assert.equal(ctrl.getAuth().user?.fullName, 'Token V2 Profile');
    assert.equal(ctrl.getAuth().accessToken, 'tok-v2');

    d1.resolve(makeMeResponse('u-tr', 'Token V1 Stale'));
    await flushMicrotasks();
    assert.equal(ctrl.getAuth().user?.fullName, 'Token V2 Profile');
    assert.equal(ctrl.getAuth().accessToken, 'tok-v2');
    ctrl.unmount();
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
