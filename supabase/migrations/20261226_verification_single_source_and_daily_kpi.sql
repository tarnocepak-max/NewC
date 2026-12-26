-- ============================================================================
-- MoraJaws — Satu Sumber Data Verifikasi & KPI "Terverifikasi Hari Ini" (DRAF)
-- ============================================================================
-- PENTING — TINJAU SEBELUM DIJALANKAN:
--   Jalankan skrip audit read-only terlebih dahulu:
--     supabase/audit/20261226_verification_readonly_audit.sql
--
-- Asumsi kolom yang WAJIB Anda cocokkan dengan hasil audit sebelum eksekusi:
--   1. public.reports       : id (uuid), wo_id (uuid), result (report_result),
--                             note (text), created_at (timestamptz)
--   2. public.work_orders   : id (uuid), status (wo_status), deleted_at (timestamptz)
--   3. public.verifications : wo_id (uuid), report_id (uuid), decision (text/enum),
--                             created_at (timestamptz) -- ATAU ganti ke verified_at
--                             bila fungsi verify_report mengisi kolom verified_at!
--
-- Catatan jika kolom waktu verifikasi (verified_at) BELUM ADA di tabel
-- public.verifications dan Anda ingin menambahkannya secara eksplisit:
--   (JANGAN dijalankan bila hasil audit menunjukkan created_at sudah diisi
--    setiap kali keputusan verifikasi baru dibuat.)
--
--   ALTER TABLE public.verifications
--     ADD COLUMN IF NOT EXISTS verified_at timestamptz NOT NULL DEFAULT now();
--
--   -- Bila perlu backfill baris lama dari created_at:
--   UPDATE public.verifications
--   SET verified_at = created_at
--   WHERE verified_at IS NULL;
--
-- Catatan keamanan:
--   * Seluruh view & fungsi memakai SECURITY INVOKER agar RLS pada work_orders,
--     reports, dan verifications tetap berlaku penuh per peran pengguna.
--   * Hak eksekusi dicabut dari PUBLIC/anon dan hanya diberikan ke authenticated.
-- ============================================================================

-- 1. Indeks pendukung agar join report terbaru & filter verifikasi hari ini cepat
CREATE INDEX IF NOT EXISTS idx_reports_wo_created_id
  ON public.reports (wo_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_verifications_report_id
  ON public.verifications (report_id);

CREATE INDEX IF NOT EXISTS idx_verifications_created_at_wo
  ON public.verifications (created_at DESC, wo_id);

-- 2. Pastikan view dasar v_wo_latest_report tersedia (SECURITY INVOKER)
--    1 baris per WO menggunakan report TERBARU (created_at DESC, id DESC),
--    tanpa filter tanggal, dan mengecualikan WO soft-deleted.
CREATE OR REPLACE VIEW public.v_wo_latest_report
WITH (security_invoker = true) AS
SELECT DISTINCT ON (r.wo_id)
  r.wo_id,
  r.id AS report_id,
  r.result AS report_result,
  r.created_at AS report_created_at
FROM public.reports r
INNER JOIN public.work_orders wo ON wo.id = r.wo_id
WHERE wo.deleted_at IS NULL
ORDER BY r.wo_id, r.created_at DESC, r.id DESC;

REVOKE ALL ON public.v_wo_latest_report FROM PUBLIC, anon;
GRANT SELECT ON public.v_wo_latest_report TO authenticated;

-- 3. View SUMBER DATA TUNGGAL untuk badge, dot, KPI "Menunggu Verifikasi",
--    dan daftar antrean default:
--    - 1 baris per WO (bukan per baris report)
--    - report terbaru sudah disubmit teknisi & belum memiliki baris keputusan
--      (approve / revision) di public.verifications untuk report_id tersebut
--    - report yang dikirim ulang setelah revisi menghasilkan report_id baru
--      yang belum punya keputusan sehingga WO otomatis masuk lagi
--    - tanpa filter tanggal
CREATE OR REPLACE VIEW public.v_pending_verification_wos
WITH (security_invoker = true) AS
SELECT
  lr.wo_id,
  lr.report_id AS latest_report_id,
  lr.report_result AS latest_report_result,
  lr.report_created_at AS latest_report_at
FROM public.v_wo_latest_report lr
WHERE NOT EXISTS (
  SELECT 1
  FROM public.verifications v
  WHERE v.report_id = lr.report_id
);

REVOKE ALL ON public.v_pending_verification_wos FROM PUBLIC, anon;
GRANT SELECT ON public.v_pending_verification_wos TO authenticated;

-- 4. RPC 1: Ringkasan KPI global (SUMBER TUNGGAL badge, dot, dan 6 kartu KPI)
--    TIDAK menerima parameter filter sehingga pencarian/dropdown tidak pernah
--    mengubah angka KPI ataupun badge.
--    Rentang "Terverifikasi Hari Ini":
--      >= hari ini 00:00:00 WIB  DAN  < besok 00:00:00 WIB (Asia/Jakarta)
--    Hanya menghitung keputusan approve (revisi dikecualikan), 1 WO dihitung 1x.
--
--    >>> PERHATIAN: Jika hasil audit menunjukkan verify_report mengisi kolom
--        `v.verified_at` (bukan `v.created_at`), ganti `v.created_at` di bawah
--        dengan `v.verified_at` sebelum menjalankan migrasi ini.
CREATE OR REPLACE FUNCTION public.get_verification_summary()
RETURNS TABLE (
  waiting_total bigint,
  waiting_done bigint,
  waiting_pending bigint,
  waiting_reschedule bigint,
  waiting_cancel bigint,
  verified_today_approved bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH wib_bounds AS (
    SELECT
      (date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS start_at,
      ((date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') + interval '1 day') AT TIME ZONE 'Asia/Jakarta') AS end_at
  ),
  waiting_stats AS (
    SELECT
      COUNT(*)::bigint AS total,
      COUNT(*) FILTER (WHERE lower(pv.latest_report_result::text) IN ('done', 'selesai'))::bigint AS done,
      COUNT(*) FILTER (WHERE lower(pv.latest_report_result::text) = 'pending')::bigint AS pending,
      COUNT(*) FILTER (WHERE lower(pv.latest_report_result::text) IN ('reschedule', 'rescheduled'))::bigint AS reschedule,
      COUNT(*) FILTER (WHERE lower(pv.latest_report_result::text) IN ('cancel', 'cancelled', 'canceled', 'batal'))::bigint AS cancel
    FROM public.v_pending_verification_wos pv
  ),
  verified_today AS (
    SELECT
      COUNT(DISTINCT v.wo_id)::bigint AS approved_count
    FROM public.verifications v
    INNER JOIN public.work_orders wo
      ON wo.id = v.wo_id
     AND wo.deleted_at IS NULL
    CROSS JOIN wib_bounds b
    WHERE lower(v.decision::text) IN ('approve', 'approved', 'accept', 'accepted', 'pass')
      AND v.created_at >= b.start_at
      AND v.created_at < b.end_at
  )
  SELECT
    COALESCE(w.total, 0)::bigint AS waiting_total,
    COALESCE(w.done, 0)::bigint AS waiting_done,
    COALESCE(w.pending, 0)::bigint AS waiting_pending,
    COALESCE(w.reschedule, 0)::bigint AS waiting_reschedule,
    COALESCE(w.cancel, 0)::bigint AS waiting_cancel,
    COALESCE(vt.approved_count, 0)::bigint AS verified_today_approved
  FROM waiting_stats w
  CROSS JOIN verified_today vt;
$$;

REVOKE ALL ON FUNCTION public.get_verification_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_verification_summary() TO authenticated;

-- 5. RPC 2: Daftar antrean berfilter & berpaginasi dari sumber data yang SAMA
--    Filter pencarian/kontraktor/area/hasil HANYA memengaruhi daftar & total_count.
CREATE OR REPLACE FUNCTION public.get_verification_queue(
  p_include_all_statuses boolean DEFAULT false,
  p_search text DEFAULT NULL,
  p_contractor_ids uuid[] DEFAULT NULL,
  p_area text DEFAULT NULL,
  p_result text DEFAULT NULL,
  p_search_contractor_ids uuid[] DEFAULT NULL,
  p_search_installer_ids uuid[] DEFAULT NULL,
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  wo jsonb,
  latest_report_id uuid,
  latest_report_result text,
  latest_report_at timestamptz,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH params AS (
    SELECT
      NULLIF(btrim(COALESCE(p_search, '')), '') AS search_raw,
      NULLIF(btrim(COALESCE(p_area, '')), '') AS area_raw,
      NULLIF(lower(btrim(COALESCE(p_result, ''))), '') AS result_raw,
      GREATEST(COALESCE(p_offset, 0), 0) AS safe_offset,
      LEAST(GREATEST(COALESCE(p_limit, 25), 1), 1000) AS safe_limit
  ),
  base_rows AS (
    SELECT
      to_jsonb(wo) AS wo_json,
      wo.id AS wo_id,
      wo.updated_at AS wo_updated_at,
      pv.latest_report_id,
      pv.latest_report_result::text AS latest_report_result,
      pv.latest_report_at
    FROM public.v_pending_verification_wos pv
    INNER JOIN public.work_orders wo
      ON wo.id = pv.wo_id
     AND wo.deleted_at IS NULL
    WHERE NOT COALESCE(p_include_all_statuses, false)

    UNION ALL

    SELECT
      to_jsonb(wo) AS wo_json,
      wo.id AS wo_id,
      wo.updated_at AS wo_updated_at,
      lr.report_id AS latest_report_id,
      lr.report_result::text AS latest_report_result,
      lr.report_created_at AS latest_report_at
    FROM public.work_orders wo
    LEFT JOIN public.v_wo_latest_report lr
      ON lr.wo_id = wo.id
    WHERE COALESCE(p_include_all_statuses, false)
      AND wo.deleted_at IS NULL
  ),
  filtered AS (
    SELECT b.*
    FROM base_rows b
    CROSS JOIN params p
    WHERE (
        p_contractor_ids IS NULL
        OR cardinality(p_contractor_ids) = 0
        OR NULLIF(b.wo_json->>'contractor_id', '')::uuid = ANY(p_contractor_ids)
      )
      AND (p.area_raw IS NULL OR (b.wo_json->>'area') = p.area_raw)
      AND (
        p.result_raw IS NULL
        OR (
          p.result_raw IN ('done', 'selesai')
          AND lower(COALESCE(b.latest_report_result, '')) IN ('done', 'selesai')
        )
        OR (
          p.result_raw IN ('reschedule', 'rescheduled')
          AND lower(COALESCE(b.latest_report_result, '')) IN ('reschedule', 'rescheduled')
        )
        OR (
          p.result_raw IN ('cancel', 'cancelled', 'canceled', 'batal')
          AND lower(COALESCE(b.latest_report_result, '')) IN ('cancel', 'cancelled', 'canceled', 'batal')
        )
        OR (
          p.result_raw NOT IN ('done', 'selesai', 'reschedule', 'rescheduled', 'cancel', 'cancelled', 'canceled', 'batal')
          AND lower(COALESCE(b.latest_report_result, '')) = p.result_raw
        )
      )
      AND (
        p.search_raw IS NULL
        OR COALESCE(b.wo_json->>'wo_number', '') ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR COALESCE(b.wo_json->>'customer_name', '') ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR COALESCE(b.wo_json->>'customer_id', '') ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR COALESCE(b.wo_json->>'area', '') ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR (
          p_search_contractor_ids IS NOT NULL
          AND cardinality(p_search_contractor_ids) > 0
          AND NULLIF(b.wo_json->>'contractor_id', '')::uuid = ANY(p_search_contractor_ids)
        )
        OR (
          p_search_installer_ids IS NOT NULL
          AND cardinality(p_search_installer_ids) > 0
          AND NULLIF(b.wo_json->>'installer_id', '')::uuid = ANY(p_search_installer_ids)
        )
      )
  )
  SELECT
    f.wo_json AS wo,
    f.latest_report_id,
    f.latest_report_result,
    f.latest_report_at,
    COUNT(*) OVER ()::bigint AS total_count
  FROM filtered f
  CROSS JOIN params p
  ORDER BY f.latest_report_at DESC NULLS LAST, f.wo_updated_at DESC NULLS LAST, f.wo_id ASC
  LIMIT (SELECT safe_limit FROM params)
  OFFSET (SELECT safe_offset FROM params);
$$;

REVOKE ALL ON FUNCTION public.get_verification_queue(
  boolean, text, uuid[], text, text, uuid[], uuid[], integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_verification_queue(
  boolean, text, uuid[], text, text, uuid[], uuid[], integer, integer
) TO authenticated;
