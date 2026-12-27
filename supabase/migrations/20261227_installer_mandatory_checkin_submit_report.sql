-- ============================================================================
-- MoraJaws — Mandatory Check-In Before Installer Unsuccess Report (SQL Draft)
-- Task: NEWC-INSTALLER-MANDATORY-CHECKIN-01
-- ============================================================================
-- PENTING — WAJIB DIVERIFIKASI DI SUPABASE SQL EDITOR SEBELUM EKSEKUSI:
--   Definisi live fungsi `public.submit_report` berada di database Supabase
--   dan tidak tersimpan di repositori ini. Oleh karena itu skrip ini TIDAK
--   menimpa body `public.submit_report` secara membabi-buta agar tidak merusak
--   transisi status, validasi, notifikasi, SECURITY DEFINER, atau grant yang
--   sudah ada.
--
--   Tidak ada perubahan skema tabel / kolom baru / tabel duplikat.
--   Sumber kebenaran tunggal Check-in tetap tabel `public.evidence`
--   dengan `wo_id = p_wo` dan `kind = 'checkin'`.
--
-- LANGKAH PENERAPAN:
--   1. Jalankan bagian [A] (READ-ONLY) untuk memeriksa definisi & keamanan
--      aktual `public.submit_report` dan policy RLS `public.evidence`.
--   2. Jalankan bagian [B] untuk membuat fungsi guard
--      `public.assert_installer_checkin_before_unsuccess(uuid, text)`
--      (SECURITY INVOKER, search_path terkunci, tanpa eskalasi hak akses).
--   3. Tambahkan 1 baris pemanggilan guard dari bagian [C] ke dalam
--      `public.submit_report` versi live (dengan mempertahankan seluruh
--      body, SECURITY DEFINER / INVOKER, search_path, dan GRANT yang ada).
--   4. Jalankan bagian [D] (verifikasi manual).
-- ============================================================================


-- ============================================================================
-- [A] INSPEKSI READ-ONLY (JALANKAN DULU — TIDAK MENGUBAH DATA/SKEMA)
-- ============================================================================

-- A.1. Inspeksi definisi, mode SECURITY DEFINER, search_path, dan pemilik RPC
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_function_result(p.oid) AS return_type,
  r.rolname AS owner_role,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.oid::regnamespace::oid
JOIN pg_roles r ON r.oid = p.proowner
WHERE n.nspname = 'public'
  AND p.proname = 'submit_report';

-- A.2. Inspeksi hak EXECUTE pada public.submit_report
SELECT
  grantee,
  privilege_type
FROM information_schema.role_privileges
WHERE table_schema = 'public'
  AND table_name = 'submit_report'
ORDER BY grantee, privilege_type;

-- A.3. Pastikan RLS public.evidence membatasi INSERT agar Installer hanya
--      bisa membuat Check-in pada WO miliknya sendiri
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('evidence', 'work_orders', 'reports')
ORDER BY tablename, policyname;


-- ============================================================================
-- [B] FUNGSI GUARD OTORITATIF (AMAN, SECURITY INVOKER, TANPA DUPLIKASI SKEMA)
-- ============================================================================
-- Error code '42501' (insufficient_privilege) dipetakan oleh PostgREST
-- menjadi HTTP 403 Forbidden.
--
-- Cakupan peran:
--   - 'installer'  : WAJIB aktif, pemilik WO (`installer_id = auth.uid()`),
--                    dan WAJIB memiliki baris Check-in ter-persist di
--                    `public.evidence` (`wo_id = p_wo AND kind = 'checkin'`)
--                    sebelum mengirim Unsuccess ('pending', 'reschedule', 'cancel').
--   - Role lain    : Superadmin, Dispatch, Leader TIDAK diubah perilakunya.
--
-- Tidak pernah mempercayai flag dari frontend / localStorage / `p_extra`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.assert_installer_checkin_before_unsuccess(
  p_wo uuid,
  p_result text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_active boolean;
  v_installer_id uuid;
  v_deleted_at timestamptz;
  v_result text := lower(btrim(coalesce(p_result, '')));
  v_has_checkin boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mengirim laporan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT lower(btrim(p.role::text)), coalesce(p.active, false)
    INTO v_role, v_active
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'Akun pengguna tidak aktif atau tidak ditemukan.'
      USING ERRCODE = '42501';
  END IF;

  -- Terapkan aturan wajib Check-in khusus alur Installer.
  -- Peran Superadmin, Dispatch, dan Leader tetap mengikuti aturan eksisting.
  IF v_role <> 'installer' THEN
    RETURN;
  END IF;

  IF p_wo IS NULL THEN
    RAISE EXCEPTION 'ID Work Order tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  -- Kunci baris WO selama transaksi agar tidak terjadi race condition
  SELECT wo.installer_id, wo.deleted_at
    INTO v_installer_id, v_deleted_at
  FROM public.work_orders wo
  WHERE wo.id = p_wo
  FOR SHARE;

  IF NOT FOUND OR v_deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Work Order tidak ditemukan atau sudah dihapus.'
      USING ERRCODE = '42501';
  END IF;

  -- Validasi kepemilikan WO untuk Installer yang sedang login
  IF v_installer_id IS NULL OR v_installer_id <> v_uid THEN
    RAISE EXCEPTION 'Anda tidak memiliki izin untuk melaporkan Work Order ini.'
      USING ERRCODE = '42501';
  END IF;

  -- Blokir pengiriman Unsuccess sebelum Check-in terkonfirmasi di database
  IF v_result IN ('pending', 'reschedule', 'cancel') THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.evidence e
      WHERE e.wo_id = p_wo
        AND lower(btrim(e.kind::text)) = 'checkin'
    )
    INTO v_has_checkin;

    IF NOT v_has_checkin THEN
      RAISE EXCEPTION 'Check-in wajib diselesaikan dan dikonfirmasi server sebelum mengirim laporan Unsuccess.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_installer_checkin_before_unsuccess(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_installer_checkin_before_unsuccess(uuid, text) TO authenticated;


-- ============================================================================
-- [C] INTEGRASI KE `public.submit_report` (TINJAU DEFINISI LIVE DARI [A.1])
-- ============================================================================
-- Di dalam definisi live `public.submit_report(p_wo, p_result, p_note, p_date, p_extra)`:
--   1. Pertahankan header fungsi asli (argumen, return type, owner,
--      SECURITY DEFINER/INVOKER, dan `SET search_path = public, pg_temp`).
--   2. Di awal blok BEGIN (sebelum INSERT ke public.reports atau UPDATE
--      ke public.work_orders), tambahkan SATU baris ini:
--
--        PERFORM public.assert_installer_checkin_before_unsuccess(
--          p_wo,
--          p_result::text
--        );
--
--   3. Jangan menambahkan parameter Check-in dari klien.
--   4. Pastikan GRANT tetap aman:
--
--        REVOKE ALL ON FUNCTION public.submit_report(...) FROM PUBLIC, anon;
--        GRANT EXECUTE ON FUNCTION public.submit_report(...) TO authenticated;
--
-- Catatan SECURITY DEFINER:
--   Jika `public.submit_report` menggunakan `SECURITY DEFINER`:
--   - Pastikan `SET search_path = public, pg_temp` terpasang.
--   - `auth.uid()` tetap mengembalikan UUID Installer pemanggil JWT.
--   - Karena `assert_installer_checkin_before_unsuccess` bertipe SECURITY INVOKER
--     dan memvalidasi `auth.uid()`, `profiles.active`, `profiles.role`,
--     `work_orders.installer_id`, serta `EXISTS(public.evidence ... kind='checkin')`,
--     keamanan existing TIDAK diperlemah.
-- ============================================================================


-- ============================================================================
-- [D] DAFTAR UJI VERIFIKASI MANUAL (SETELAH DITERAPKAN DI SUPABASE)
-- ============================================================================
-- 1. Installer login -> panggil submit_report(wo_tanpa_checkin, 'pending', ...)
--    -> WAJIB ditolak HTTP 403 / ERRCODE 42501.
-- 2. Installer login -> panggil submit_report(wo_tanpa_checkin, 'reschedule', ...)
--    -> WAJIB ditolak HTTP 403 / ERRCODE 42501.
-- 3. Installer login -> panggil submit_report(wo_tanpa_checkin, 'cancel', ...)
--    -> WAJIB ditolak HTTP 403 / ERRCODE 42501.
-- 4. Installer login -> kirim `p_extra: {"has_checkin": true}` tanpa baris
--    evidence Check-in -> WAJIB tetap ditolak HTTP 403 / ERRCODE 42501.
-- 5. Installer A login -> panggil submit_report(wo_milik_installer_B, 'pending', ...)
--    -> WAJIB ditolak HTTP 403 / ERRCODE 42501.
-- 6. Installer A Check-in WO 1 (baris evidence kind='checkin' tersimpan) ->
--    submit_report(wo_1, 'pending', ...) -> DIIZINKAN (sesuai validasi existing).
-- 7. Installer A coba submit_report(wo_2_belum_checkin, 'pending', ...) ->
--    WAJIB tetap ditolak (state per-WO independen).
-- 8. Superadmin / Dispatch / Leader -> workflow existing tidak berubah.
-- ============================================================================
