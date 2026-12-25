-- ============================================================================
-- KPI Hasil Report Interaktif (SECURITY INVOKER, hormati RLS)
-- ============================================================================
-- Dasar skema aktual yang dikonfirmasi:
--   public.reports: id (uuid), wo_id (uuid), installer_id (uuid),
--                   result (report_result), note (text), reschedule_date (date),
--                   created_at (timestamptz), reason_id (uuid), action_taken (text),
--                   materials (text), opm_dbm (numeric), sn_ont (text), signature_path (text)
--   enum public.report_result: 'done', 'pending', 'reschedule', 'cancel'
--   policy public.reports read_r: SELECT | can_access_wo(wo_id)
--
-- Catatan penting:
-- - Seluruh view dan fungsi memakai SECURITY INVOKER agar RLS pada public.reports
--   dan public.work_orders (termasuk cakupan kontraktor leader) tetap berlaku penuh.
-- - Setiap WO hanya dihitung SATU kali memakai report TERBARU
--   (DISTINCT ON (r.wo_id) urut r.created_at DESC, r.id DESC), termasuk yang
--   belum diverifikasi. WO terhapus (deleted_at IS NOT NULL) dikecualikan.
-- - Rentang periode memakai batas 00:00 WIB (Asia/Jakarta), setengah terbuka:
--     [p_from 00:00:00 WIB, (p_to + 1) 00:00:00 WIB)
-- - Jalankan skrip ini di Supabase SQL Editor.
-- ============================================================================

-- 1. Indeks pendukung agar DISTINCT ON (wo_id) urut created_at DESC, id DESC cepat
CREATE INDEX IF NOT EXISTS idx_reports_wo_created_id
  ON public.reports (wo_id, created_at DESC, id DESC);

-- 2. View dasar tunggal (SECURITY INVOKER) — sumber bersama KPI & Tiket WO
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

-- 3. RPC 1: Jumlah WO per hasil report terbaru dalam rentang tanggal WIB
CREATE OR REPLACE FUNCTION public.get_latest_report_kpi_counts(
  p_from date,
  p_to date
)
RETURNS TABLE (
  done bigint,
  pending bigint,
  cancel bigint,
  reschedule bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    COALESCE(COUNT(*) FILTER (WHERE lr.report_result = 'done'::public.report_result), 0)::bigint AS done,
    COALESCE(COUNT(*) FILTER (WHERE lr.report_result = 'pending'::public.report_result), 0)::bigint AS pending,
    COALESCE(COUNT(*) FILTER (WHERE lr.report_result = 'cancel'::public.report_result), 0)::bigint AS cancel,
    COALESCE(COUNT(*) FILTER (WHERE lr.report_result = 'reschedule'::public.report_result), 0)::bigint AS reschedule
  FROM public.v_wo_latest_report lr
  WHERE p_from IS NOT NULL
    AND p_to IS NOT NULL
    AND p_from <= p_to
    AND lr.report_created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Jakarta')
    AND lr.report_created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');
$$;

REVOKE ALL ON FUNCTION public.get_latest_report_kpi_counts(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_latest_report_kpi_counts(date, date) TO authenticated;

-- 4. RPC 2: Daftar WO berpaginasi berdasarkan hasil report terbaru (dasar kueri sama)
CREATE OR REPLACE FUNCTION public.get_wos_by_latest_report(
  p_result public.report_result,
  p_from date,
  p_to date,
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_contractor_ids uuid[] DEFAULT NULL,
  p_area text DEFAULT NULL,
  p_slot text DEFAULT NULL,
  p_installer_ids uuid[] DEFAULT NULL,
  p_installer_empty boolean DEFAULT false,
  p_search_contractor_ids uuid[] DEFAULT NULL,
  p_search_installer_ids uuid[] DEFAULT NULL,
  p_sort_by text DEFAULT 'scheduledAt',
  p_sort_dir text DEFAULT 'desc',
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  wo jsonb,
  latest_report_id uuid,
  latest_report_result public.report_result,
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
      NULLIF(btrim(COALESCE(p_status, '')), '') AS status_raw,
      NULLIF(btrim(COALESCE(p_area, '')), '') AS area_raw,
      NULLIF(btrim(COALESCE(p_slot, '')), '') AS slot_raw,
      COALESCE(p_sort_by, 'scheduledAt') AS sort_by,
      CASE WHEN lower(COALESCE(p_sort_dir, 'desc')) = 'asc' THEN 'asc' ELSE 'desc' END AS sort_dir,
      GREATEST(COALESCE(p_offset, 0), 0) AS safe_offset,
      LEAST(GREATEST(COALESCE(p_limit, 25), 1), 1000) AS safe_limit
  ),
  filtered AS (
    SELECT
      to_jsonb(wo) AS wo_json,
      wo.id AS wo_id,
      wo.appointment_date AS wo_appointment_date,
      wo.updated_at AS wo_updated_at,
      wo.wo_number AS wo_number,
      wo.status::text AS wo_status,
      lr.report_id,
      lr.report_result,
      lr.report_created_at
    FROM public.v_wo_latest_report lr
    INNER JOIN public.work_orders wo ON wo.id = lr.wo_id
    CROSS JOIN params p
    WHERE wo.deleted_at IS NULL
      AND p_result IS NOT NULL
      AND p_from IS NOT NULL
      AND p_to IS NOT NULL
      AND p_from <= p_to
      AND lr.report_result = p_result
      AND lr.report_created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Jakarta')
      AND lr.report_created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
      -- Filter status opsional (bila kosong/'SEMUA', tidak ada pengecualian approved/cancelled)
      AND (
        p.status_raw IS NULL
        OR upper(p.status_raw) = 'SEMUA'
        OR (
          p.status_raw = '__UNASSIGNED__'
          AND wo.installer_id IS NULL
          AND wo.status::text <> 'cancelled'
        )
        OR (
          p.status_raw <> '__UNASSIGNED__'
          AND lower(wo.status::text) = lower(p.status_raw)
        )
      )
      -- Filter kontraktor / area / slot / installer opsional
      AND (
        p_contractor_ids IS NULL
        OR cardinality(p_contractor_ids) = 0
        OR wo.contractor_id = ANY(p_contractor_ids)
      )
      AND (p.area_raw IS NULL OR wo.area = p.area_raw)
      AND (p.slot_raw IS NULL OR wo.slot_time = p.slot_raw)
      AND (
        (COALESCE(p_installer_empty, false) IS TRUE AND wo.installer_id IS NULL)
        OR (
          COALESCE(p_installer_empty, false) IS FALSE
          AND (
            p_installer_ids IS NULL
            OR cardinality(p_installer_ids) = 0
            OR wo.installer_id = ANY(p_installer_ids)
          )
        )
      )
      -- Filter pencarian teks bebas (parameterized, wildcard LIKE di-escape)
      AND (
        p.search_raw IS NULL
        OR wo.wo_number ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR wo.customer_name ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR wo.street ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR wo.phone1 ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR wo.customer_id ILIKE '%' || replace(replace(replace(p.search_raw, '\', '\\'), '%', '\%'), '_', '\_') || '%' ESCAPE '\'
        OR (
          p_search_contractor_ids IS NOT NULL
          AND cardinality(p_search_contractor_ids) > 0
          AND wo.contractor_id = ANY(p_search_contractor_ids)
        )
        OR (
          p_search_installer_ids IS NOT NULL
          AND cardinality(p_search_installer_ids) > 0
          AND wo.installer_id = ANY(p_search_installer_ids)
        )
      )
  )
  SELECT
    f.wo_json AS wo,
    f.report_id AS latest_report_id,
    f.report_result AS latest_report_result,
    f.report_created_at AS latest_report_at,
    COUNT(*) OVER ()::bigint AS total_count
  FROM filtered f
  CROSS JOIN params p
  ORDER BY
    CASE WHEN p.sort_by = 'scheduledAt' AND p.sort_dir = 'asc' THEN f.wo_appointment_date END ASC NULLS LAST,
    CASE WHEN p.sort_by = 'scheduledAt' AND p.sort_dir = 'desc' THEN f.wo_appointment_date END DESC NULLS LAST,
    CASE WHEN p.sort_by = 'updatedAt' AND p.sort_dir = 'asc' THEN f.wo_updated_at END ASC NULLS LAST,
    CASE WHEN p.sort_by = 'updatedAt' AND p.sort_dir = 'desc' THEN f.wo_updated_at END DESC NULLS LAST,
    CASE WHEN p.sort_by = 'ticketCode' AND p.sort_dir = 'asc' THEN f.wo_number END ASC NULLS LAST,
    CASE WHEN p.sort_by = 'ticketCode' AND p.sort_dir = 'desc' THEN f.wo_number END DESC NULLS LAST,
    CASE WHEN p.sort_by = 'status' AND p.sort_dir = 'asc' THEN f.wo_status END ASC NULLS LAST,
    CASE WHEN p.sort_by = 'status' AND p.sort_dir = 'desc' THEN f.wo_status END DESC NULLS LAST,
    f.wo_id ASC
  LIMIT (SELECT safe_limit FROM params)
  OFFSET (SELECT safe_offset FROM params);
$$;

REVOKE ALL ON FUNCTION public.get_wos_by_latest_report(
  public.report_result, date, date, text, text, uuid[], text, text, uuid[], boolean, uuid[], uuid[], text, text, integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_wos_by_latest_report(
  public.report_result, date, date, text, text, uuid[], text, text, uuid[], boolean, uuid[], uuid[], text, text, integer, integer
) TO authenticated;
