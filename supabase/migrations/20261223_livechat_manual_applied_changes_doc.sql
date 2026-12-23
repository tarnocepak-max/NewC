-- ============================================================================
-- DOKUMENTASI PERUBAHAN DATABASE MANUAL — LIVECHAT & SECURITY
-- Project : MoraJaws
-- Status  : DOKUMENTASI SAJA — SUDAH DITERAPKAN MANUAL (JANGAN DIJALANKAN)
-- Catatan :
--   * File ini menggantikan file migrasi lama:
--       - 20261222_newc_livechat_security_01_rls_hardening.sql
--       - 20261222_livechat_stage2_04_storage_policies.sql
--   * Seluruh pernyataan SQL di bawah dibungkus komentar blok agar tidak
--     tereksekusi secara tidak sengaja.
--   * Rangkuman perubahan yang sudah diterapkan secara manual:
--       1. DROP CONSTRAINT messages_body_check pada public.messages.
--       2. DROP POLICY add_m pada public.messages.
--       3. REVOKE INSERT ON TABLE public.messages FROM anon, authenticated.
--       4. Policy SELECT chat_attachments_select_wo_scope pada storage.objects
--          untuk bucket 'chat-attachments' dengan cast profiles.role::text.
--   * Policy INSERT chat-attachments tetap mengacu ke:
--       20261222_livechat_stage4_storage_insert_policy.sql
-- ============================================================================

/*
BEGIN;

-- 1. Hapus constraint lama messages_body_check (digantikan messages_body_or_attachments_check)
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_body_check;

-- 2. Hapus policy INSERT lama yang permisif (mengizinkan Leader lewat can_access_wo)
DROP POLICY IF EXISTS add_m ON public.messages;

-- 3. Cabut hak INSERT langsung pada public.messages dari anon dan authenticated
--    (seluruh penulisan pesan dilakukan melalui endpoint server /api/chat-messages)
REVOKE INSERT ON TABLE public.messages FROM anon, authenticated;

-- 4. Policy SELECT bucket privat chat-attachments dengan cast role::text
DROP POLICY IF EXISTS chat_attachments_select_wo_scope ON storage.objects;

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
              AND lower(btrim(p_admin.role::text)) IN ('superadmin', 'dispatch')
          )
          -- Leader aktif: hanya WO dalam cakupan contractor + area
          OR (
            EXISTS (
              SELECT 1
              FROM public.profiles p_leader
              WHERE p_leader.id = auth.uid()
                AND p_leader.active IS TRUE
                AND lower(btrim(p_leader.role::text)) = 'leader'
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
                AND lower(btrim(p_inst.role::text)) = 'installer'
            )
            AND wo.installer_id = auth.uid()
          )
        )
    )
  );

COMMIT;
*/
