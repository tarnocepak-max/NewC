-- ============================================================================
-- MoraJaws Audit Read-Only Halaman Verifikasi (SELECT SAJA)
-- ============================================================================
-- SAFETY: STRICTLY READ-ONLY. Tidak ada CREATE/ALTER/DROP/INSERT/UPDATE/DELETE.
-- Jalankan di Supabase SQL Editor untuk memastikan:
--   1. Nomor WO mana yang terhitung di badge (waiting_verification) & penyebab
--      selisih terhadap KPI / antrean halaman Verifikasi.
--   2. Kolom dan tipe data aktual tabel public.verifications (mis. verified_at
--      vs created_at, report_id, decision).
--   3. Definisi aktual fungsi public.verify_report & public.submit_report.
--   4. Nilai enum status WO / hasil report / keputusan verifikasi.
--   5. Policy RLS & status publikasi supabase_realtime untuk tabel terkait.
-- ============================================================================

-- 1. Cek seluruh WO yang terhitung oleh query badge lama (status = waiting_verification)
SELECT
  wo.id,
  wo.wo_number,
  wo.status::text AS wo_status,
  wo.deleted_at,
  wo.appointment_date,
  wo.updated_at,
  lr.id AS latest_report_id,
  lr.result::text AS latest_report_result,
  lr.created_at AS latest_report_created_at,
  EXISTS (
    SELECT 1
    FROM public.verifications v
    WHERE v.report_id = lr.id
  ) AS latest_report_has_verification
FROM public.work_orders wo
LEFT JOIN LATERAL (
  SELECT r.id, r.result, r.created_at
  FROM public.reports r
  WHERE r.wo_id = wo.id
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 1
) lr ON true
WHERE wo.status::text = 'waiting_verification'
ORDER BY wo.updated_at DESC NULLS LAST, wo.id ASC;

-- 2. Cek WO yang report terbarunya BELUM punya keputusan di verifications
--    (termasuk mendeteksi perbedaan bila wo.status bukan waiting_verification)
WITH latest_reports AS (
  SELECT DISTINCT ON (r.wo_id)
    r.wo_id,
    r.id AS report_id,
    r.result::text AS report_result,
    r.created_at AS report_created_at
  FROM public.reports r
  ORDER BY r.wo_id, r.created_at DESC, r.id DESC
)
SELECT
  wo.id,
  wo.wo_number,
  wo.status::text AS wo_status,
  wo.deleted_at,
  lr.report_id,
  lr.report_result,
  lr.report_created_at
FROM latest_reports lr
INNER JOIN public.work_orders wo ON wo.id = lr.wo_id
WHERE NOT EXISTS (
  SELECT 1
  FROM public.verifications v
  WHERE v.report_id = lr.report_id
)
ORDER BY lr.report_created_at DESC, wo.id ASC;

-- 3. Struktur kolom dan tipe data aktual tabel public.verifications
SELECT
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'verifications'
ORDER BY ordinal_position;

-- 4. Cek apakah kolom waktu verifikasi sudah tersedia (verified_at vs created_at)
SELECT
  column_name,
  data_type,
  udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'verifications'
  AND column_name IN ('created_at', 'verified_at', 'updated_at', 'report_id', 'wo_id', 'decision');

-- 5. Definisi aktual RPC verify_report dan submit_report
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
  AND p.proname IN ('verify_report', 'submit_report')
ORDER BY p.proname;

-- 6. Nilai enum aktual pada schema public (wo_status, report_result, dll.)
SELECT
  t.typname AS enum_name,
  e.enumsortorder,
  e.enumlabel
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.typname, e.enumsortorder;

-- 7. Sampel nilai unik kolom decision pada public.verifications
SELECT
  decision::text AS decision_value,
  COUNT(*) AS total_rows
FROM public.verifications
GROUP BY decision::text
ORDER BY total_rows DESC;

-- 8. Cek RLS dan policy pada work_orders, reports, verifications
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
  AND tablename IN ('work_orders', 'reports', 'verifications')
ORDER BY tablename, policyname;

-- 9. Cek apakah work_orders, reports, dan verifications sudah masuk publikasi supabase_realtime
SELECT
  pubname,
  schemaname,
  tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
  AND tablename IN ('work_orders', 'reports', 'verifications')
ORDER BY tablename;
