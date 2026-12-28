import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

interface ProfileAvatarModule {
  MAX_AVATAR_BYTES: number;
  validateAvatarFile: (file: { type: string; size: number }) =>
    | { ok: true; ext: 'jpg' | 'png' | 'webp' }
    | { ok: false; error: string };
  buildAvatarStoragePath: (userId: string, fileId: string, ext: 'jpg' | 'png' | 'webp') => string;
  isValidAvatarPathForUser: (storagePath: string | null | undefined, userId: string | null | undefined) => boolean;
  isMissingAvatarColumnError: (error: unknown) => boolean;
  isMissingAvatarRpcError: (error: unknown) => boolean;
  isMissingAvatarBucketError: (error: unknown) => boolean;
  formatAvatarStorageError: (
    error: unknown,
    action: 'load' | 'upload' | 'save' | 'sign' | 'delete',
  ) => string;
}

async function withModule<T>(fn: (mod: ProfileAvatarModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.profile-avatar.tmp.mjs');
  await build({
    entryPoints: [path.resolve('src/lib/profileAvatar.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: { 'import.meta.env': '{}' },
  });
  try {
    const mod = (await import(pathToFileURL(outFile).href)) as ProfileAvatarModule;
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
    results.push({
      name,
      status: 'FAIL',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

async function main() {
  await withModule(async (mod) => {
    const userA = '11111111-1111-4111-8111-111111111111';
    const userB = '22222222-2222-4222-8222-222222222222';
    const fileId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

    await testCase('Validasi file hanya mengizinkan JPG/PNG/WebP dengan ukuran > 0 dan <= 2 MB', () => {
      assert.equal(mod.MAX_AVATAR_BYTES, 2 * 1024 * 1024);

      assert.deepEqual(mod.validateAvatarFile({ type: 'image/jpeg', size: 1024 }), {
        ok: true,
        ext: 'jpg',
      });
      assert.deepEqual(mod.validateAvatarFile({ type: 'image/png', size: mod.MAX_AVATAR_BYTES }), {
        ok: true,
        ext: 'png',
      });
      assert.deepEqual(mod.validateAvatarFile({ type: 'image/webp', size: 512_000 }), {
        ok: true,
        ext: 'webp',
      });

      assert.equal(mod.validateAvatarFile({ type: 'image/gif', size: 1024 }).ok, false);
      assert.equal(mod.validateAvatarFile({ type: 'image/svg+xml', size: 1024 }).ok, false);
      assert.equal(mod.validateAvatarFile({ type: 'image/png', size: 0 }).ok, false);
      assert.equal(
        mod.validateAvatarFile({ type: 'image/jpeg', size: mod.MAX_AVATAR_BYTES + 1 }).ok,
        false,
      );
    });

    await testCase('Validasi path avatar mengunci kepemilikan folder user dan menolak path traversal', () => {
      const pathA = mod.buildAvatarStoragePath(userA, fileId, 'webp');
      assert.equal(pathA, `${userA}/${fileId}.webp`);
      assert.equal(mod.isValidAvatarPathForUser(pathA, userA), true);
      assert.equal(mod.isValidAvatarPathForUser(pathA, userB), false);

      assert.equal(mod.isValidAvatarPathForUser(`/${pathA}`, userA), false);
      assert.equal(mod.isValidAvatarPathForUser(`${userA}/../${userB}/${fileId}.png`, userA), false);
      assert.equal(mod.isValidAvatarPathForUser(`${userA}//${fileId}.png`, userA), false);
      assert.equal(mod.isValidAvatarPathForUser(`${userA}/sub/${fileId}.png`, userA), false);
      assert.equal(mod.isValidAvatarPathForUser(`${userA}/avatar.gif`, userA), false);
      assert.equal(mod.isValidAvatarPathForUser(`${userA}/not-a-uuid.jpg`, userA), false);
    });

    await testCase('Deteksi & pesan error jelas saat kolom, RPC, bucket, atau RLS belum siap', () => {
      const colErr = { code: '42703', message: 'column profiles.avatar_path does not exist' };
      assert.equal(mod.isMissingAvatarColumnError(colErr), true);
      assert.match(mod.formatAvatarStorageError(colErr, 'load'), /avatar_path/i);

      const rpcErr = { code: 'PGRST202', message: 'Could not find the function public.set_own_avatar_path' };
      assert.equal(mod.isMissingAvatarRpcError(rpcErr), true);
      assert.match(mod.formatAvatarStorageError(rpcErr, 'save'), /set_own_avatar_path/i);

      const bucketErr = { message: 'Bucket not found' };
      assert.equal(mod.isMissingAvatarBucketError(bucketErr), true);
      assert.match(mod.formatAvatarStorageError(bucketErr, 'upload'), /avatars/i);

      const rlsErr = { code: '42501', message: 'new row violates row-level security policy' };
      assert.match(mod.formatAvatarStorageError(rlsErr, 'upload'), /policy/i);
    });

    await testCase('Kontrak statis: demo UI bersih, orb statis utuh, auth tidak diubah, dan migrasi aman', async () => {
      const [
        profileSrc,
        profileCss,
        authCtxSrc,
        authGuardSrc,
        apiMeSrc,
        themeCtxSrc,
        themeLibSrc,
        prefMigrationSrc,
        avatarMigrationSrc,
      ] = await Promise.all([
        fs.readFile(path.resolve('src/pages/ProfilePage.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/pages/profile-glass.css'), 'utf8'),
        fs.readFile(path.resolve('src/context/AuthContext.tsx'), 'utf8'),
        fs.readFile(path.resolve('api/_lib/authGuard.ts'), 'utf8'),
        fs.readFile(path.resolve('api/me.ts'), 'utf8'),
        fs.readFile(path.resolve('src/context/ThemePreferenceContext.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/lib/themePreference.ts'), 'utf8'),
        fs.readFile(path.resolve('supabase/migrations/20261227_user_preferences_theme.sql'), 'utf8'),
        fs.readFile(path.resolve('supabase/migrations/20261228120000_profile_avatars_bucket.sql'), 'utf8'),
      ]);

      // A. Elemen demo sudah terhapus
      for (const forbidden of [
        'Optical Glass UI',
        'DISPERSION',
        'RGB Prism',
        'BUNDLE:',
        '16 KB',
        'BackdropMode',
        'backdropMode',
        'handleSegmentKeyDown',
        'pg-segmented',
        'pg-ribbon',
        'pg-backdrop-layer',
      ]) {
        assert.equal(profileSrc.includes(forbidden), false, `ProfilePage masih mengandung "${forbidden}"`);
      }

      // Orb ungu statis dipertahankan
      assert.ok(profileSrc.includes('pg-pool-orb-a'));
      assert.ok(profileCss.includes('.pg-pool-orb'));
      assert.equal(profileCss.includes('pg-ribbon'), false);
      assert.equal(profileCss.includes('mj-pg-ribbon-sway'), false);
      assert.equal(profileCss.includes('pg-segmented'), false);
      assert.equal(profileCss.includes('--pg-segment-'), false);

      // AuthContext, authGuard, api/me tidak diubah untuk avatar_path
      for (const [name, src] of [
        ['AuthContext', authCtxSrc],
        ['authGuard', authGuardSrc],
        ['api/me', apiMeSrc],
      ] as const) {
        assert.equal(src.includes('avatar_path'), false, `${name} tidak boleh membaca avatar_path`);
        assert.equal(src.includes('profileAvatarPathColumn'), false);
      }

      // Theme error tidak disembunyikan
      assert.equal(themeCtxSrc.includes('if (res.missingTable)'), false);
      assert.ok(themeCtxSrc.includes('setError(res.error)'));
      assert.equal(themeLibSrc.includes('Preferensi disimpan sementara'), false);

      // Migrasi hardening search_path & migrasi avatars owner-only
      assert.ok(prefMigrationSrc.includes('SET search_path = public'));
      assert.ok(avatarMigrationSrc.includes('ADD COLUMN IF NOT EXISTS avatar_path text'));
      assert.ok(avatarMigrationSrc.includes("'avatars'"));
      assert.ok(avatarMigrationSrc.includes('false,'));
      assert.ok(avatarMigrationSrc.includes('2097152'));
      assert.ok(avatarMigrationSrc.includes("ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]"));
      assert.ok(avatarMigrationSrc.includes('CREATE POLICY avatars_select_own'));
      assert.ok(avatarMigrationSrc.includes('CREATE POLICY avatars_insert_own'));
      assert.ok(avatarMigrationSrc.includes('CREATE POLICY avatars_update_own'));
      assert.ok(avatarMigrationSrc.includes('CREATE POLICY avatars_delete_own'));
      assert.ok(avatarMigrationSrc.includes('CREATE OR REPLACE FUNCTION public.set_own_avatar_path'));
      assert.ok(avatarMigrationSrc.includes('SECURITY DEFINER'));
      assert.ok(avatarMigrationSrc.includes('SET search_path = public'));
      assert.ok(avatarMigrationSrc.includes('REVOKE ALL ON FUNCTION public.set_own_avatar_path(text) FROM PUBLIC, anon'));
      assert.ok(avatarMigrationSrc.includes('GRANT EXECUTE ON FUNCTION public.set_own_avatar_path(text) TO authenticated'));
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
