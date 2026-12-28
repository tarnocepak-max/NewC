-- ============================================================================
-- MoraJaws Audit Read-Only: WO 9-Status & Dispatch Outcomes
-- Task: NEWC-WO-STATUS-DISPATCH-OUTCOME-01
-- ============================================================================
-- SAFETY: STRICTLY READ-ONLY (SELECT ONLY).
-- Jalankan skrip ini di Supabase SQL Editor SEBELUM menerapkan migrasi:
--   1. supabase/migrations/20261229_01_wo_status_enum_add_values.sql
--   2. supabase/migrations/20261229_02_dispatch_outcomes_and_kpi_rpcs.sql
-- ============================================================================

-- 1. Nilai enum public.wo_status aktual
SELECT
  t.typname AS enum_name,
  e.enumsortorder,
  e.enumlabel
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
  AND t.typname IN ('wo_status', 'report_result')
ORDER BY t.typname, e.enumsortorder;

-- 2. Dependensi kolom, default, view, dan fungsi terhadap enum public.wo_status
SELECT
  c.table_schema,
  c.table_name,
  c.column_name,
  c.udt_name,
  c.column_default
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.udt_name = 'wo_status'
ORDER BY c.table_name, c.column_name;

SELECT
  dependent_ns.nspname AS dependent_schema,
  dependent_view.relname AS dependent_view,
  dependent_view.relkind
FROM pg_depend d
JOIN pg_rewrite r ON d.objid = r.oid
JOIN pg_class dependent_view ON r.ev_class = dependent_view.oid
JOIN pg_namespace dependent_ns ON dependent_view.relnamespace = dependent_ns.oid
JOIN pg_class source_table ON d.refobjid = source_table.oid
JOIN pg_namespace source_ns ON source_table.relnamespace = source_ns.oid
WHERE source_ns.nspname = 'public'
  AND source_table.relname = 'work_orders'
  AND dependent_view.relname <> 'work_orders'
ORDER BY dependent_ns.nspname, dependent_view.relname;

-- 3. Cek apakah tabel audit keputusan Dispatch sudah ada sebelumnya
SELECT
  table_schema,
  table_name,
  table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND (
    table_name ILIKE '%dispatch%outcome%'
    OR table_name ILIKE '%approval%history%'
    OR table_name ILIKE '%wo_status%history%'
    OR table_name IN ('work_orders', 'reports', 'verifications')
  )
ORDER BY table_name;

-- 4. Struktur kolom aktual public.work_orders, public.reports, public.verifications
SELECT
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('work_orders', 'reports', 'verifications')
ORDER BY table_name, ordinal_position;

-- 5. Distribusi status aktual pada public.work_orders (termasuk soft-deleted)
SELECT
  status::text AS wo_status,
  COUNT(*) AS total_rows,
  COUNT(*) FILTER (WHERE deleted_at IS NULL) AS active_rows,
  COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS soft_deleted_rows
FROM public.work_orders
GROUP BY status::text
ORDER BY status::text;

-- 6. Definisi aktual RPC verify_report, assign_wo, reschedule_wo, submit_report
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_function_result(p.oid) AS return_type,
  p.prosecdef AS security_definer,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'verify_report',
    'assign_wo',
    'reschedule_wo',
    'submit_report',
    'can_access_wo'
  )
ORDER BY p.proname;

-- 7. Trigger, constraint, index & RLS pada tabel inti
SELECT
  event_object_table AS table_name,
  trigger_name,
  event_manipulation,
  action_timing,
  action_statement
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND event_object_table IN ('work_orders', 'reports', 'verifications', 'wo_dispatch_outcomes')
ORDER BY event_object_table, trigger_name;

SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('work_orders', 'reports', 'verifications', 'wo_dispatch_outcomes')
ORDER BY tablename, indexname;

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
  AND tablename IN ('work_orders', 'reports', 'verifications', 'wo_dispatch_outcomes')
ORDER BY tablename, policyname;

-- 8. Cek keanggotaan publikasi supabase_realtime
SELECT
  pubname,
  schemaname,
  tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
  AND tablename IN ('work_orders', 'reports', 'verifications', 'wo_dispatch_outcomes')
ORDER BY tablename;
