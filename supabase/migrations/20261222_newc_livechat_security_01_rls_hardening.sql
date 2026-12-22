-- ============================================================================
-- TASK NEWC-LIVECHAT-SECURITY-01 — RLS HARDENING FOR public.messages
-- Project : MoraJaws (ghxkjuxdhrpnwhacnkmd)
-- Status  : REVIEW ONLY — DO NOT EXECUTE WITHOUT RUNNING SECTION 1 PRE-AUDIT
-- Notes   :
--   * Additive & rollback-aware. Does NOT drop tables, columns, or data.
--   * Does NOT modify public.can_access_wo() globally (used by other modules).
--   * Does NOT modify SELECT policies (Leader/Dispatch/Superadmin/Installer
--     read permissions remain unchanged).
--   * Does NOT create wo_messages or add sender_name/sender_role columns.
-- ============================================================================


-- ============================================================================
-- SECTION 1: PRE-AUDIT QUERIES (READ-ONLY — RUN FIRST & SAVE OUTPUT)
-- ============================================================================

-- 1A. Verifikasi skema aktual public.messages
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'messages'
ORDER BY ordinal_position;

-- 1B. Verifikasi apakah tabel wo_messages benar-benar tidak ada
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('messages', 'wo_messages');

-- 1C. Verifikasi skema aktual public.work_orders (terutama kolom deleted_at & installer_id)
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'work_orders'
  AND column_name IN ('id', 'installer_id', 'installer', 'deleted_at', 'status')
ORDER BY ordinal_position;

-- 1D. Cek apakah ada WO aktif yang masih belum memiliki installer_id (dampak policy installer)
SELECT COUNT(*) AS work_orders_without_installer_id
FROM public.work_orders
WHERE installer_id IS NULL
  AND NULLIF(btrim(COALESCE(installer, '')), '') IS NOT NULL;

-- 1E. Verifikasi status RLS aktif pada public.messages
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'messages';

-- 1F. Audit SELURUH policy pada public.messages (termasuk permissive/restrictive, USING, WITH CHECK)
-- PENTING: Policy permissive digabungkan dengan OR. Pastikan tidak ada policy INSERT/ALL lain yang tersisa!
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expr,
  with_check AS with_check_expr
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'messages'
ORDER BY cmd, policyname;

-- 1G. Audit GRANT privileges pada public.messages
SELECT grantee, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'messages'
ORDER BY grantee, privilege_type;

-- 1H. Audit definisi fungsi can_access_wo() dan policy lain yang bergantung padanya
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'can_access_wo';

SELECT schemaname, tablename, policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND (
    COALESCE(qual, '') ILIKE '%can_access_wo%'
    OR COALESCE(with_check, '') ILIKE '%can_access_wo%'
  )
ORDER BY tablename, policyname;

-- 1I. Audit policy SELECT pada profiles & work_orders agar EXISTS subquery di policy baru tidak memblokir user valid
SELECT schemaname, tablename, policyname, cmd, roles, qual
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'work_orders')
  AND cmd IN ('SELECT', 'ALL')
ORDER BY tablename, policyname;


-- ============================================================================
-- SECTION 2: IMPACT ANALYSIS
-- ============================================================================
-- Policy lama yang teridentifikasi pada audit sebelumnya:
--   * Nama policy : add_m (PERMISSIVE, FOR INSERT)
--   * Aturan lama : sender_id = auth.uid() AND can_access_wo(wo_id)
--   * Masalah     : can_access_wo() mengizinkan role Leader untuk WO dalam
--                   cakupan contractor + area, sehingga Leader dapat INSERT
--                   langsung ke public.messages lewat PostgREST.
--   * Perubahan   : Ganti policy INSERT add_m dengan policy ketat
--                   messages_insert_authorized_roles:
--                   - Diizinkan : superadmin (aktif), dispatch (aktif),
--                                 installer (aktif & wo.installer_id = auth.uid())
--                   - Ditolak   : leader, akun nonaktif, anon, tanpa profil valid,
--                                 wo tidak ditemukan, wo soft-deleted (deleted_at IS NOT NULL),
--                                 body kosong/whitespace-only/>4000 karakter,
--                                 sender_id != auth.uid().
--   * Tidak diubah: SELECT policies, fungsi can_access_wo(), tabel/kolom lain,
--                   data pesan yang sudah ada, foreign key, dan realtime.
--
-- PERINGATAN: Jika Section 1F menemukan policy PERMISSIVE INSERT atau ALL lain
-- selain add_m, tinjau dan tangani policy tersebut secara eksplisit sebelum COMMIT.


-- ============================================================================
-- SECTION 3: MIGRATION SQL (RUN ONLY AFTER SECTION 1 REVIEW & APPROVAL)
-- ============================================================================

/*
BEGIN;

-- Guard 1: Pastikan skema public.messages dan public.work_orders.deleted_at sesuai sebelum lanjut
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'messages'
  ) THEN
    RAISE EXCEPTION 'ABORT: Table public.messages does not exist.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'work_orders'
      AND column_name = 'deleted_at'
  ) THEN
    RAISE EXCEPTION 'ABORT: Column public.work_orders.deleted_at does not exist. Verify soft-delete contract before applying RLS migration.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'work_orders'
      AND column_name = 'installer_id'
  ) THEN
    RAISE EXCEPTION 'ABORT: Column public.work_orders.installer_id does not exist.';
  END IF;
END $$;

-- Guard 2: Pastikan RLS tetap aktif pada public.messages
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Tutup hak INSERT langsung dari role anon
REVOKE INSERT ON TABLE public.messages FROM anon;
GRANT INSERT ON TABLE public.messages TO authenticated;

-- Hapus policy INSERT lama yang terlalu permisif (mengizinkan Leader lewat can_access_wo)
DROP POLICY IF EXISTS add_m ON public.messages;

-- Hapus terlebih dahulu jika migrasi pernah dijalankan ulang secara idempotent
DROP POLICY IF EXISTS messages_insert_authorized_roles ON public.messages;

-- Policy INSERT ketat untuk role terotorisasi saja
CREATE POLICY messages_insert_authorized_roles
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND sender_id = auth.uid()
    AND body IS NOT NULL
    AND char_length(btrim(body)) BETWEEN 1 AND 4000
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.active IS TRUE
        AND lower(btrim(p.role)) IN ('superadmin', 'dispatch', 'installer')
    )
    AND EXISTS (
      SELECT 1
      FROM public.work_orders wo
      WHERE wo.id = wo_id
        AND wo.deleted_at IS NULL
        AND (
          EXISTS (
            SELECT 1
            FROM public.profiles p_admin
            WHERE p_admin.id = auth.uid()
              AND p_admin.active IS TRUE
              AND lower(btrim(p_admin.role)) IN ('superadmin', 'dispatch')
          )
          OR (
            EXISTS (
              SELECT 1
              FROM public.profiles p_inst
              WHERE p_inst.id = auth.uid()
                AND p_inst.active IS TRUE
                AND lower(btrim(p_inst.role)) = 'installer'
            )
            AND wo.installer_id = auth.uid()
          )
        )
    )
  );

COMMIT;
*/


-- ============================================================================
-- SECTION 4: POST-MIGRATION VERIFICATION QUERIES (READ-ONLY)
-- ============================================================================

-- 4A. Pastikan hanya policy INSERT ketat yang aktif pada public.messages
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'messages'
ORDER BY cmd, policyname;

-- 4B. Pastikan anon tidak memiliki privilege INSERT pada public.messages
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'messages'
  AND privilege_type = 'INSERT';


-- ============================================================================
-- SECTION 5: SAFE ROLLBACK PROCEDURE (DO NOT RESTORE OLD add_m POLICY)
-- ============================================================================
-- PENTING — KEAMANAN ROLLBACK:
--   * DILARANG mengembalikan policy lama "add_m" karena definisinya memanggil
--     public.can_access_wo(wo_id) yang mengizinkan role Leader melakukan
--     INSERT langsung ke public.messages melalui PostgREST.
--   * Rollback di bawah ini tetap mempertahankan pembatasan role:
--     - Superadmin aktif & Dispatch aktif: diizinkan INSERT
--     - Installer aktif: HANYA diizinkan jika work_orders.installer_id = auth.uid()
--       (dan Work Order tidak soft-deleted: deleted_at IS NULL)
--     - Leader, akun nonaktif, tanpa profil valid, dan anon: DITOLAK
--   * Policy SELECT yang sudah ada TIDAK diubah.
--   * JANGAN menjalankan blok ini maupun Section 3 tanpa review & persetujuan.
--
-- KONDISI ROLLBACK:
--   * Gunakan rollback ini HANYA jika policy messages_insert_authorized_roles
--     menimbulkan regresi operasional pada pengiriman pesan sah (misalnya
--     konflik validasi panjang/whitespace body di level DB atau kebutuhan
--     penyederhanaan policy sementara saat investigasi insiden).
--   * Jangan pernah melakukan rollback untuk membuka akses INSERT bagi Leader.
--
-- RISIKO DEPENDENCY POLICY:
--   * PostgreSQL menggabungkan seluruh policy PERMISSIVE pada command yang sama
--     dengan operator OR. Jika hasil Section 1F menunjukkan masih ada policy
--     PERMISSIVE INSERT/ALL lain di luar policy ini, policy tersebut dapat
--     menembus pembatasan rollback meskipun add_m sudah dihapus.
--   * Subquery EXISTS pada policy bergantung pada policy SELECT tabel
--     public.profiles dan public.work_orders serta kolom profiles.active,
--     profiles.role, work_orders.installer_id, dan work_orders.deleted_at.
--     Perubahan skema atau policy SELECT pada kedua tabel tersebut dapat
--     menyebabkan pengiriman pesan sah ikut tertolak.
--   * Fungsi public.can_access_wo() sengaja TIDAK diubah agar modul lain yang
--     bergantung padanya tidak terdampak oleh migrasi maupun rollback ini.
--   * Jika insiden menuntut penghentian penuh INSERT langsung dari klien,
--     gunakan opsi darurat freeze: cukup jalankan DROP POLICY tanpa membuat
--     policy pengganti (semua INSERT klien ditolak, akses SELECT tetap aman).
/*
BEGIN;

-- Pastikan RLS tetap aktif dan hak INSERT anon tetap dicabut
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
REVOKE INSERT ON TABLE public.messages FROM anon;
GRANT INSERT ON TABLE public.messages TO authenticated;

-- Hapus policy utama dan pastikan policy permisif lama add_m tidak aktif kembali
DROP POLICY IF EXISTS messages_insert_authorized_roles ON public.messages;
DROP POLICY IF EXISTS add_m ON public.messages;
DROP POLICY IF EXISTS messages_insert_safe_rollback ON public.messages;

-- Rollback aman: relaksasi validasi body DB saja, namun tetap memblokir Leader
-- dan membatasi Installer hanya pada WO dengan installer_id = auth.uid().
-- Validasi panjang & isi body tetap ditegakkan oleh API server.
CREATE POLICY messages_insert_safe_rollback
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.active IS TRUE
        AND lower(btrim(p.role)) IN ('superadmin', 'dispatch', 'installer')
    )
    AND EXISTS (
      SELECT 1
      FROM public.work_orders wo
      WHERE wo.id = wo_id
        AND wo.deleted_at IS NULL
        AND (
          EXISTS (
            SELECT 1
            FROM public.profiles p_admin
            WHERE p_admin.id = auth.uid()
              AND p_admin.active IS TRUE
              AND lower(btrim(p_admin.role)) IN ('superadmin', 'dispatch')
          )
          OR (
            EXISTS (
              SELECT 1
              FROM public.profiles p_inst
              WHERE p_inst.id = auth.uid()
                AND p_inst.active IS TRUE
                AND lower(btrim(p_inst.role)) = 'installer'
            )
            AND wo.installer_id = auth.uid()
          )
        )
    )
  );

COMMIT;
*/
