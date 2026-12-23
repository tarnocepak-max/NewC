-- ============================================================================
-- LIVECHAT TAHAP 2 — SCRIPT 4 OF 4: STORAGE RLS POLICIES chat-attachments
-- Project : MoraJaws
-- Urutan  : JALANKAN KEEMPAT (setelah Script 3).
-- Aturan  :
--   * Path wajib persis: <wo_id>/<user_id>/<uuid>.<ext>
--     (3 segmen, tanpa '..' atau '//', ext in jpg|jpeg|png|webp).
--   * INSERT  : HANYA superadmin aktif dan dispatch aktif untuk WO yang ada
--               dan belum soft-deleted (deleted_at IS NULL), dan segmen user_id
--               harus sama dengan auth.uid().
--               Teknisi (installer) dan leader DITOLAK sampai Tahap 4.
--   * SELECT  : superadmin aktif, dispatch aktif, leader aktif (dalam cakupan
--               public.can_access_wo), dan installer aktif (hanya WO dengan
--               work_orders.installer_id = auth.uid()).
--   * UPDATE/DELETE dari klien: DITOLAK (tidak dibuatkan policy) agar riwayat
--               lampiran percakapan tidak berubah/terhapus sepihak dari browser.
-- ============================================================================

BEGIN;

-- Guard: pastikan bucket chat-attachments sudah dibuat (Script 3)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'chat-attachments'
  ) THEN
    RAISE EXCEPTION 'ABORT: Bucket chat-attachments belum ada. Jalankan Script 3 terlebih dahulu.';
  END IF;
END $$;

-- Idempotent cleanup
DROP POLICY IF EXISTS chat_attachments_insert_admin_dispatch ON storage.objects;
DROP POLICY IF EXISTS chat_attachments_select_wo_scope ON storage.objects;

-- 1. INSERT POLICY: HANYA superadmin aktif & dispatch aktif
CREATE POLICY chat_attachments_insert_admin_dispatch
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND auth.uid() IS NOT NULL
    -- Blokir karakter path traversal atau slash ganda
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND left(name, 1) <> '/'
    -- Harus tepat 3 segmen: <wo_id>/<user_id>/<uuid>.<ext>
    AND array_length(string_to_array(name, '/'), 1) = 3
    -- Segmen 1 (wo_id) format UUID valid
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    -- Segmen 2 (user_id) wajib sama dengan pengirim yang login
    AND lower(split_part(name, '/', 2)) = lower(auth.uid()::text)
    -- Segmen 3 (<uuid>.<ext>) wajib UUID valid dengan ekstensi gambar diizinkan
    AND split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    -- Hanya role superadmin & dispatch aktif (teknisi & leader ditolak)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.active IS TRUE
        AND lower(btrim(p.role)) IN ('superadmin', 'dispatch')
    )
    -- Work Order harus ada dan belum soft-deleted
    AND EXISTS (
      SELECT 1
      FROM public.work_orders wo
      WHERE lower(wo.id::text) = lower(split_part(name, '/', 1))
        AND wo.deleted_at IS NULL
    )
  );

-- 2. SELECT POLICY: sesuai cakupan akses WO (diperlukan untuk createSignedUrl)
CREATE POLICY chat_attachments_select_wo_scope
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND auth.uid() IS NOT NULL
    AND position('..' in name) = 0
    AND position('//' in name) = 0
    AND array_length(string_to_array(name, '/'), 1) = 3
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
      FROM public.work_orders wo
      WHERE lower(wo.id::text) = lower(split_part(name, '/', 1))
        AND wo.deleted_at IS NULL
        AND (
          -- Superadmin & dispatch aktif: akses semua WO aktif
          EXISTS (
            SELECT 1
            FROM public.profiles p_admin
            WHERE p_admin.id = auth.uid()
              AND p_admin.active IS TRUE
              AND lower(btrim(p_admin.role)) IN ('superadmin', 'dispatch')
          )
          -- Leader aktif: hanya WO dalam cakupan contractor + area
          OR (
            EXISTS (
              SELECT 1
              FROM public.profiles p_leader
              WHERE p_leader.id = auth.uid()
                AND p_leader.active IS TRUE
                AND lower(btrim(p_leader.role)) = 'leader'
            )
            AND public.can_access_wo(wo.id)
          )
          -- Installer aktif: hanya WO yang ditugaskan lewat installer_id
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

-- ============================================================================
-- VERIFIKASI POLICY STORAGE (READ-ONLY)
-- ============================================================================
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname IN (
    'chat_attachments_insert_admin_dispatch',
    'chat_attachments_select_wo_scope'
  )
ORDER BY cmd, policyname;
