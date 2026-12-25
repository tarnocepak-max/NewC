-- ============================================================================
-- MoraJaws Supabase Read-Only Schema, RPC, RLS & Migration Audit Script
-- ============================================================================
-- SAFETY: STRICTLY READ-ONLY (SELECT ONLY).
-- NO DDL, NO CREATE/ALTER/DROP/TRUNCATE, NO INSERT/UPDATE/DELETE, NO RLS CHANGES.
-- Jalankan di Supabase SQL Editor untuk memvalidasi kondisi database aktual
-- sebelum menyetujui perubahan database atau menyusun baseline migration.
-- ============================================================================

-- 1. Daftar seluruh tabel & view di schema public (termasuk pengecekan basecamps)
SELECT
  table_schema,
  table_name,
  table_type
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- 2. Cek apakah tabel basecamps ada di schema mana pun (deteksi perbedaan schema)
SELECT
  table_schema,
  table_name,
  table_type
FROM information_schema.tables
WHERE table_name ILIKE '%basecamp%';

-- 3. Struktur kolom aktual public.work_orders (konfirmasi ketiadaan contractor/installer teks)
SELECT
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'work_orders'
ORDER BY ordinal_position;

-- 4. Struktur kolom aktual public.basecamps (kosong jika belum tersedia di schema public)
SELECT
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'basecamps'
ORDER BY ordinal_position;

-- 5. Seluruh foreign key terkait work_orders, contractors, profiles, dan basecamps
SELECT
  tc.table_name AS source_table,
  kcu.column_name AS source_column,
  tc.constraint_name,
  ccu.table_name AS target_table,
  ccu.column_name AS target_column,
  rc.update_rule,
  rc.delete_rule
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
JOIN information_schema.referential_constraints AS rc
  ON rc.constraint_name = tc.constraint_name
  AND rc.constraint_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND (
    tc.table_name IN ('work_orders', 'basecamps', 'reports', 'verifications', 'evidence')
    OR ccu.table_name IN ('work_orders', 'contractors', 'profiles')
  )
ORDER BY tc.table_name, kcu.column_name;

-- 6. Enum values aktual untuk status WO
SELECT
  t.typname AS enum_name,
  e.enumsortorder,
  e.enumlabel
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.typname, e.enumsortorder;

-- 7. Definisi aktual RPC operasional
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
    'assign_wo',
    'submit_report',
    'verify_report',
    'reschedule_wo',
    'import_wos',
    'set_wo_deleted',
    'end_sessions',
    'ping'
  )
ORDER BY p.proname;

-- 8. Seluruh trigger pada work_orders, reports, dan verifications
SELECT
  event_object_table AS table_name,
  trigger_name,
  event_manipulation,
  action_timing,
  action_statement
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND event_object_table IN ('work_orders', 'reports', 'verifications', 'evidence')
ORDER BY event_object_table, trigger_name;

-- 9. Index aktual pada tabel inti
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('work_orders', 'reports', 'verifications', 'evidence', 'messages', 'basecamps')
ORDER BY tablename, indexname;

-- 10. Status RLS dan daftar seluruh policy di schema public
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY c.relname;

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
ORDER BY tablename, policyname;

-- 11. Cek riwayat migration Supabase (jika tabel tersedia)
SELECT *
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- 12. Validasi integritas data relasi work_orders (read-only counts)
SELECT
  COUNT(*) AS total_wo,
  COUNT(*) FILTER (WHERE installer_id IS NULL) AS unassigned_by_installer_id,
  COUNT(*) FILTER (WHERE contractor_id IS NULL) AS missing_contractor_id,
  COUNT(*) FILTER (
    WHERE contractor_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.contractors c WHERE c.id = work_orders.contractor_id)
  ) AS orphan_contractor_id,
  COUNT(*) FILTER (
    WHERE installer_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = work_orders.installer_id)
  ) AS orphan_installer_id
FROM public.work_orders;

-- 13. Distribusi jumlah WO per status aktual
SELECT
  status,
  COUNT(*) AS total,
  COUNT(*) FILTER (WHERE installer_id IS NULL) AS without_installer
FROM public.work_orders
GROUP BY status
ORDER BY status;

-- 14. Deteksi duplikasi wo_number pada public.work_orders
SELECT
  wo_number,
  COUNT(*) AS duplicate_count
FROM public.work_orders
WHERE wo_number IS NOT NULL
  AND BTRIM(wo_number) <> ''
GROUP BY wo_number
HAVING COUNT(*) > 1
ORDER BY duplicate_count DESC, wo_number;

-- 15. Rekap pembanding KPI UI (Total, Unassigned aktif, Assigned, On Progress, Waiting Verification, Revision, Approved, Pending, Cancelled)
SELECT
  COUNT(*) AS total_wo_all,
  COUNT(*) FILTER (WHERE status <> 'cancelled') AS total_wo_non_cancelled,
  COUNT(*) FILTER (WHERE installer_id IS NULL AND status <> 'cancelled') AS unassigned_active_by_installer_id,
  COUNT(*) FILTER (WHERE status = 'unassigned') AS status_unassigned,
  COUNT(*) FILTER (WHERE status = 'assigned') AS status_assigned,
  COUNT(*) FILTER (WHERE status = 'on_progress') AS status_on_progress,
  COUNT(*) FILTER (WHERE status = 'waiting_verification') AS status_waiting_verification,
  COUNT(*) FILTER (WHERE status = 'revision') AS status_revision,
  COUNT(*) FILTER (WHERE status = 'approved') AS status_approved,
  COUNT(*) FILTER (WHERE status = 'pending') AS status_pending,
  COUNT(*) FILTER (WHERE status = 'cancelled') AS status_cancelled
FROM public.work_orders;

-- 16. Rekap per kontraktor dan area untuk perbandingan scope Leader & Reports
SELECT
  w.contractor_id,
  COALESCE(c.name, '(orphan/null)') AS contractor_name,
  COALESCE(NULLIF(BTRIM(w.area), ''), '(kosong)') AS area,
  COUNT(*) AS total_wo,
  COUNT(*) FILTER (WHERE w.installer_id IS NULL AND w.status <> 'cancelled') AS unassigned_active
FROM public.work_orders w
LEFT JOIN public.contractors c ON c.id = w.contractor_id
GROUP BY w.contractor_id, c.name, COALESCE(NULLIF(BTRIM(w.area), ''), '(kosong)')
ORDER BY contractor_name, area;

-- 17. Validasi integritas relasi & koordinat public.basecamps (jalankan hanya jika tabel public.basecamps ada)
SELECT
  COUNT(*) AS total_basecamps,
  COUNT(*) FILTER (WHERE active IS TRUE) AS active_basecamps,
  COUNT(*) FILTER (WHERE lat IS NOT NULL AND lng IS NOT NULL) AS geocoded_basecamps,
  COUNT(*) FILTER (
    WHERE contractor_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.contractors c WHERE c.id = basecamps.contractor_id)
  ) AS orphan_basecamp_contractor_id
FROM public.basecamps;

-- 18. Cek kolom legacy pada tabel verifications (informasi untuk fallback display)
SELECT
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'verifications'
ORDER BY ordinal_position;

