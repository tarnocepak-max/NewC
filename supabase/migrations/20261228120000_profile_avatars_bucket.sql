-- ============================================================================
-- Migrasi Manual: Kolom profiles.avatar_path, Bucket Privat 'avatars',
--                 Policy Owner-Only storage.objects, & RPC set_own_avatar_path
-- Project       : MoraJaws
-- Status        : SIAP DITINJAU & DIJALANKAN MANUAL DI SUPABASE SQL EDITOR
-- Penting       : Jalankan query pre-audit storage terlebih dahulu untuk
--                 memastikan tidak ada policy lama yang membuka bucket avatars.
-- Catatan       :
--   * Bucket 'avatars' bersifat PRIVAT (public = false).
--   * Format file: image/jpeg, image/png, image/webp; maks 2 MB (2097152 byte).
--   * Struktur path wajib tepat 2 segmen: <auth.uid()>/<uuid>.<ext>.
--   * Akses SELECT/INSERT/UPDATE/DELETE owner-only (auth.uid() = folder user).
--   * Pembaruan kolom profiles.avatar_path dilakukan melalui RPC
--     SECURITY DEFINER public.set_own_avatar_path(text) agar TIDAK perlu
--     membuka policy UPDATE umum pada public.profiles.
--   * Tidak mengubah logika auth, RBAC, atau absensi.
-- ============================================================================

BEGIN;

-- 1) Tambah kolom avatar_path nullable pada public.profiles (non-destruktif)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_path text;

COMMENT ON COLUMN public.profiles.avatar_path IS
  'Path objek foto profil di bucket privat avatars (<user_id>/<uuid>.<ext>).';

-- 2) Buat / perbarui bucket privat 'avatars' (JPG, PNG, WebP; maks 2 MB)
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'avatars',
  'avatars',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3) Policy storage.objects untuk bucket 'avatars' (owner-only)
DROP POLICY IF EXISTS avatars_select_own ON storage.objects;
CREATE POLICY avatars_select_own
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(split_part(name, '/', 1)) = lower(auth.uid()::text)
  );

DROP POLICY IF EXISTS avatars_insert_own ON storage.objects;
CREATE POLICY avatars_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(split_part(name, '/', 1)) = lower(auth.uid()::text)
    AND split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
  );

DROP POLICY IF EXISTS avatars_update_own ON storage.objects;
CREATE POLICY avatars_update_own
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(split_part(name, '/', 1)) = lower(auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(split_part(name, '/', 1)) = lower(auth.uid()::text)
    AND split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
  );

DROP POLICY IF EXISTS avatars_delete_own ON storage.objects;
CREATE POLICY avatars_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(split_part(name, '/', 1)) = lower(auth.uid()::text)
  );

-- 4) RPC aman untuk memperbarui HANYA kolom avatar_path milik sendiri
CREATE OR REPLACE FUNCTION public.set_own_avatar_path(p_avatar_path text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := NULLIF(btrim(p_avatar_path), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF v_clean IS NOT NULL THEN
    IF position('..' in v_clean) > 0
       OR position('//' in v_clean) > 0
       OR left(v_clean, 1) = '/'
       OR array_length(string_to_array(v_clean, '/'), 1) <> 2
       OR lower(split_part(v_clean, '/', 1)) <> lower(v_uid::text)
       OR split_part(v_clean, '/', 2) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    THEN
      RAISE EXCEPTION 'Path foto profil tidak valid.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET avatar_path = v_clean
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pengguna tidak ditemukan.';
  END IF;

  RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.set_own_avatar_path(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_avatar_path(text) TO authenticated;

COMMIT;

-- ============================================================================
-- VERIFIKASI SETELAH MIGRASI (READ-ONLY)
-- ============================================================================
-- 1. Pastikan kolom avatar_path tersedia di public.profiles:
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'profiles'
--   AND column_name = 'avatar_path';
--
-- 2. Pastikan bucket avatars privat, maks 2 MB, JPG/PNG/WebP:
-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM storage.buckets
-- WHERE id = 'avatars';
--
-- 3. Pastikan HANYA policy owner-only yang aktif pada storage.objects untuk avatars:
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'storage'
--   AND tablename = 'objects'
--   AND (
--     policyname ILIKE '%avatar%'
--     OR COALESCE(qual, '') ILIKE '%avatar%'
--     OR COALESCE(with_check, '') ILIKE '%avatar%'
--   )
-- ORDER BY policyname;
--
-- 4. Pastikan RPC set_own_avatar_path hanya bisa dijalankan authenticated:
-- SELECT routine_name, grantee, privilege_type
-- FROM information_schema.routine_privileges
-- WHERE routine_schema = 'public'
--   AND routine_name = 'set_own_avatar_path'
-- ORDER BY grantee, privilege_type;
