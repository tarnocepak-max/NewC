import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

interface ThemePreferenceModule {
  normalizeThemePreference: (value: unknown) => 'light' | 'dark';
  buildUserThemeCacheKey: (userId: string) => string;
  readCachedThemeForUser: (userId: string | null | undefined, storage?: StorageLike | null) => 'light' | 'dark' | null;
  writeCachedThemeForUser: (userId: string | null | undefined, theme: 'light' | 'dark', storage?: StorageLike | null) => void;
  readActiveUserHint: (storage?: StorageLike | null) => string | null;
  writeActiveUserHint: (userId: string | null | undefined, storage?: StorageLike | null) => void;
  clearActiveUserHint: (storage?: StorageLike | null) => void;
  readInitialBootTheme: (storage?: StorageLike | null) => 'light' | 'dark';
  createThemeWriteGuard: () => {
    nextVersion: () => number;
    isLatest: (version: number) => boolean;
    invalidate: () => number;
    getCurrent: () => number;
  };
  isMissingUserPreferencesTableError: (error: unknown) => boolean;
  ThemePreferenceToggle: React.ComponentType<{ idPrefix?: string }>;
}

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

async function withModule<T>(fn: (mod: ThemePreferenceModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.theme-preference.tmp.mjs');
  const entry = `
    export {
      normalizeThemePreference,
      buildUserThemeCacheKey,
      readCachedThemeForUser,
      writeCachedThemeForUser,
      readActiveUserHint,
      writeActiveUserHint,
      clearActiveUserHint,
      readInitialBootTheme,
      createThemeWriteGuard,
      isMissingUserPreferencesTableError,
    } from ${JSON.stringify(path.resolve('src/lib/themePreference.ts'))};
    export { ThemePreferenceToggle } from ${JSON.stringify(path.resolve('src/components/ThemePreferenceToggle.tsx'))};
  `;
  await build({
    stdin: { contents: entry, resolveDir: path.resolve('.'), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: { 'import.meta.env': '{}' },
  });
  try {
    const mod = (await import(pathToFileURL(outFile).href)) as ThemePreferenceModule;
    return await fn(mod);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

async function main() {
  await withModule(async (mod) => {
    await testCase('normalizeThemePreference hanya menerima dark, selain itu fallback ke light', () => {
      assert.equal(mod.normalizeThemePreference('dark'), 'dark');
      assert.equal(mod.normalizeThemePreference('light'), 'light');
      assert.equal(mod.normalizeThemePreference('system'), 'light');
      assert.equal(mod.normalizeThemePreference(null), 'light');
      assert.equal(mod.normalizeThemePreference(undefined), 'light');
      assert.equal(mod.normalizeThemePreference(123), 'light');
    });

    await testCase('Isolasi cache per user mencegah kebocoran tema saat logout atau ganti akun', () => {
      const storage = createMemoryStorage();

      // Belum ada user aktif -> default light
      assert.equal(mod.readInitialBootTheme(storage), 'light');

      // User A memilih dark
      mod.writeActiveUserHint('user-a', storage);
      mod.writeCachedThemeForUser('user-a', 'dark', storage);
      assert.equal(mod.readInitialBootTheme(storage), 'dark');
      assert.equal(mod.readCachedThemeForUser('user-b', storage), null);

      // User A logout -> active hint dibersihkan -> boot berikutnya default light
      mod.clearActiveUserHint(storage);
      assert.equal(mod.readActiveUserHint(storage), null);
      assert.equal(mod.readInitialBootTheme(storage), 'light');

      // User B login (belum punya preferensi) -> tidak mewarisi dark milik user A
      mod.writeActiveUserHint('user-b', storage);
      assert.equal(mod.readInitialBootTheme(storage), 'light');

      // User A login kembali -> preferensi dark miliknya masih utuh
      mod.writeActiveUserHint('user-a', storage);
      assert.equal(mod.readInitialBootTheme(storage), 'dark');
    });

    await testCase('Write guard monoton membatalkan hasil lama saat toggle cepat atau ganti akun', () => {
      const guard = mod.createThemeWriteGuard();
      const v1 = guard.nextVersion();
      const v2 = guard.nextVersion();
      assert.equal(guard.isLatest(v1), false);
      assert.equal(guard.isLatest(v2), true);

      const v3 = guard.invalidate();
      assert.equal(guard.isLatest(v2), false);
      assert.equal(guard.isLatest(v3), true);
      assert.ok(v3 > v2 && v2 > v1);
    });

    await testCase('Deteksi error tabel user_preferences belum ada bekerja untuk kode Postgres & PostgREST', () => {
      assert.equal(mod.isMissingUserPreferencesTableError({ code: '42P01' }), true);
      assert.equal(mod.isMissingUserPreferencesTableError({ code: 'PGRST205' }), true);
      assert.equal(
        mod.isMissingUserPreferencesTableError({
          message: 'relation "public.user_preferences" does not exist',
        }),
        true,
      );
      assert.equal(
        mod.isMissingUserPreferencesTableError({
          code: '23505',
          message: 'duplicate key value violates unique constraint',
        }),
        false,
      );
      assert.equal(mod.isMissingUserPreferencesTableError(null), false);
    });

    await testCase('ThemePreferenceToggle merender role=switch aksesibel dengan target sentuh >=44px dan label Mode Terang', () => {
      const html = renderToStaticMarkup(
        React.createElement(mod.ThemePreferenceToggle, { idPrefix: 'test' }),
      );
      assert.equal(html.includes('role="switch"'), true);
      assert.equal(html.includes('aria-checked="false"'), true);
      assert.equal(html.includes('min-h-[44px]'), true);
      assert.equal(html.includes('Mode Terang'), true);
      assert.equal(html.includes('Tampilan'), true);
      assert.equal(html.includes('aria-labelledby="test-appearance-label"'), true);
      assert.equal(html.includes('aria-describedby="test-appearance-state"'), true);
    });

    await testCase('Wiring statis: satu sumber preferensi, tanpa .dark global, RLS ketat, dan tanpa ubah auth/RBAC', async () => {
      const [
        appSrc,
        settingsSrc,
        profileSrc,
        liveChatCtxSrc,
        themeCtxSrc,
        themeLibSrc,
        migrationSrc,
        schemaSrc,
      ] = await Promise.all([
        fs.readFile(path.resolve('src/App.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/pages/SettingsPage.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/pages/ProfilePage.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/components/chat/LiveChatThemeContext.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/context/ThemePreferenceContext.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/lib/themePreference.ts'), 'utf8'),
        fs.readFile(path.resolve('supabase/migrations/20261227_user_preferences_theme.sql'), 'utf8'),
        fs.readFile(path.resolve('src/lib/schema.ts'), 'utf8'),
      ]);

      // Tidak boleh mengubah .dark atau data-theme global pada <html>/<body>
      for (const [name, src] of [
        ['ThemePreferenceContext', themeCtxSrc],
        ['themePreference', themeLibSrc],
        ['LiveChatThemeContext', liveChatCtxSrc],
      ] as const) {
        assert.equal(src.includes('documentElement.classList'), false, `${name}: dilarang toggle classList pada <html>`);
        assert.equal(src.includes('body.classList'), false, `${name}: dilarang toggle classList pada <body>`);
        assert.equal(src.includes('data-theme'), false, `${name}: dilarang set data-theme global`);
      }

      // Single provider di App.tsx di dalam AuthProvider
      const authIdx = appSrc.indexOf('<AuthProvider>');
      const themeIdx = appSrc.indexOf('<ThemePreferenceProvider>');
      const wsIdx = appSrc.indexOf('<MoraJawsWorkspace />');
      assert.ok(authIdx > -1 && themeIdx > authIdx && wsIdx > themeIdx);

      // Pengaturan -> Tampilan & Profil Saya -> Tampilan
      assert.ok(settingsSrc.includes("label: 'Tampilan'"));
      assert.ok(settingsSrc.includes('ThemePreferenceToggle'));
      assert.ok(profileSrc.includes('ThemePreferenceToggle'));

      // LiveChat memakai global ThemePreferenceProvider tanpa storage key global lama
      assert.ok(liveChatCtxSrc.includes('useOptionalThemePreference'));
      assert.equal(liveChatCtxSrc.includes('mj-livechat-theme'), false);

      // Schema & migrasi aditif dengan RLS ketat per user
      assert.ok(schemaSrc.includes("userPreferencesTable: 'user_preferences'"));
      assert.ok(migrationSrc.includes('CREATE TABLE IF NOT EXISTS public.user_preferences'));
      assert.ok(migrationSrc.includes('REFERENCES auth.users(id) ON DELETE CASCADE'));
      assert.ok(migrationSrc.includes("CHECK (theme_preference IN ('light', 'dark'))"));
      assert.ok(migrationSrc.includes('ENABLE ROW LEVEL SECURITY'));
      assert.ok(migrationSrc.includes('USING (auth.uid() = user_id)'));
      assert.ok(migrationSrc.includes('WITH CHECK (auth.uid() = user_id)'));
      assert.equal(/ALTER\s+TABLE\s+auth\.users/i.test(migrationSrc), false);
      assert.equal(/ALTER\s+TABLE\s+public\.profiles/i.test(migrationSrc), false);
    });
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
