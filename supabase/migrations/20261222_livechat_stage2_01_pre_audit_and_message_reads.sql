-- ============================================================================
-- LIVECHAT TAHAP 2 — SCRIPT 1 OF 4: PRE-AUDIT & CEK message_reads (READ-ONLY)
-- Project : MoraJaws
-- Urutan  : JALANKAN PERTAMA sebelum Script 2, 3, dan 4.
-- Tujuan  :
--   1. Memeriksa skema aktual public.messages (termasuk kolom category & attachments)
--   2. Memeriksa apakah messages.body memiliki constraint NOT NULL atau CHECK
--      yang menolak string kosong ('') saat pesan hanya berisi foto.
--   3. Memeriksa keberadaan, struktur, constraint unik, RLS, dan policy
--      tabel public.message_reads.
--   4. Memeriksa status bucket chat-attachments & policy storage.objects.
--   5. Memeriksa policy public.messages dan fungsi can_access_wo().
-- ============================================================================

-- 1A. Struktur kolom public.messages
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'messages'
ORDER BY ordinal_position;

-- 1B. Audit SEMUA constraint pada public.messages (PENTING: cek CHECK pada body!)
SELECT
  c.conname AS constraint_name,
  CASE c.contype
    WHEN 'c' THEN 'CHECK'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'u' THEN 'UNIQUE'
    ELSE c.contype::text
  END AS constraint_type,
  pg_get_constraintdef(c.oid, true) AS definition
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relname = 'messages'
ORDER BY c.contype, c.conname;

-- 1C. Audit trigger pada public.messages (antisipasi validasi body di trigger)
SELECT trigger_name, event_manipulation, action_timing, action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'public'
  AND event_object_table = 'messages'
ORDER BY trigger_name;

-- 1D. Audit RLS & seluruh policy pada public.messages
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'messages';

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'messages'
ORDER BY cmd, policyname;

-- 1E. CEK TABEL public.message_reads (keberadaan, kolom, constraint, RLS, policy, grant)
SELECT
  EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'message_reads'
  ) AS message_reads_exists;

SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'message_reads'
ORDER BY ordinal_position;

SELECT
  c.conname AS constraint_name,
  c.contype,
  pg_get_constraintdef(c.oid, true) AS definition
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relname = 'message_reads'
ORDER BY c.contype, c.conname;

SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'message_reads';

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'message_reads'
ORDER BY cmd, policyname;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'message_reads'
ORDER BY grantee, privilege_type;

-- 1F. Cek jumlah data & duplikat potensial di message_reads (jalankan hanya bila tabel ada)
-- SELECT COUNT(*) AS total_reads FROM public.message_reads;
-- SELECT message_id, user_id, COUNT(*) AS cnt
-- FROM public.message_reads
-- GROUP BY message_id, user_id
-- HAVING COUNT(*) > 1;

-- 1G. Audit bucket storage yang sudah ada (pastikan tidak bentrok dengan evidence/attendance)
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
FROM storage.buckets
WHERE id IN ('chat-attachments', 'evidence', 'attendance')
ORDER BY id;

-- 1H. Audit policy existing pada storage.objects yang terkait chat-attachments
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND (
    COALESCE(qual, '') ILIKE '%chat-attachments%'
    OR COALESCE(with_check, '') ILIKE '%chat-attachments%'
  )
ORDER BY cmd, policyname;

-- 1I. Audit fungsi public.can_access_wo() yang dipakai policy SELECT chat-attachments untuk Leader
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args, pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'can_access_wo';
