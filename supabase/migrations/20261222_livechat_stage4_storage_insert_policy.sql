-- ============================================================================
-- LIVECHAT TAHAP 4: PERUBAHAN POLICY INSERT BUCKET chat-attachments
-- Status  : REVIEW ONLY — JANGAN DIJALANKAN OTOMATIS
-- Catatan :
--   * HANYA mengubah policy INSERT pada storage.objects untuk bucket
--     'chat-attachments'. TIDAK mengubah tabel, bucket, atau policy lain
--     (policy SELECT chat_attachments_select_wo_scope tetap utuh).
--   * Path wajib persis: <wo_id>/<auth.uid()>/<uuid>.<ext>
--     (3 segmen, tanpa '..' / '//' / leading '/', ext in jpg|jpeg|png|webp).
--   * superadmin & dispatch aktif: aturan tetap (WO ada & belum soft-deleted).
--   * installer (teknisi) aktif: HANYA untuk WO miliknya
--     (work_orders.installer_id = auth.uid() AND work_orders.deleted_at IS NULL).
--   * leader, akun nonaktif, dan anon tetap DITOLAK.
--   * profiles.role bertipe enum -> selalu di-cast role::text.
-- ============================================================================

BEGIN;

-- Guard: pastikan bucket chat-attachments sudah ada
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'chat-attachments'
  ) THEN
    RAISE EXCEPTION 'ABORT: Bucket chat-attachments belum ada.';
  END IF;
END $$;

-- Ganti HANYA policy INSERT bucket chat-attachments (idempotent)
DROP POLICY IF EXISTS chat_attachments_insert_admin_dispatch ON storage.objects;
DROP POLICY IF EXISTS chat_attachments_insert_wo_scope ON storage.objects;

CREATE POLICY chat_attachments_insert_wo_scope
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
    -- Harus tepat 3 segmen: <wo_id>/<auth.uid()>/<uuid>.<ext>
    AND array_length(string_to_array(name, '/'), 1) = 3
    -- Segmen 1 (wo_id) format UUID valid
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    -- Segmen 2 (user_id) wajib sama dengan auth.uid()
    AND lower(split_part(name, '/', 2)) = lower(auth.uid()::text)
    -- Segmen 3 (<uuid>.<ext>) wajib UUID valid dengan ekstensi gambar diizinkan
    AND split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    -- Work Order harus ada, belum soft-deleted, dan sesuai hak peran
    AND EXISTS (
      SELECT 1
      FROM public.work_orders wo
      WHERE lower(wo.id::text) = lower(split_part(name, '/', 1))
        AND wo.deleted_at IS NULL
        AND (
          -- Superadmin & dispatch aktif: aturan tetap
          EXISTS (
            SELECT 1
            FROM public.profiles p_admin
            WHERE p_admin.id = auth.uid()
              AND p_admin.active IS TRUE
              AND lower(btrim(p_admin.role::text)) IN ('superadmin', 'dispatch')
          )
          -- Teknisi (installer) aktif: HANYA WO dengan installer_id miliknya
          OR (
            EXISTS (
              SELECT 1
              FROM public.profiles p_inst
              WHERE p_inst.id = auth.uid()
                AND p_inst.active IS TRUE
                AND lower(btrim(p_inst.role::text)) = 'installer'
            )
            AND wo.installer_id = auth.uid()
          )
        )
    )
  );

COMMIT;
