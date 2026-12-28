-- ============================================================================
-- MoraJaws Migration 2/2: Standardisasi 'done', Audit Dispatch Outcome,
-- Atomic verify_report RPC, & Sumber KPI Dispatch Outcome (WIB)
-- Task: NEWC-WO-STATUS-DISPATCH-OUTCOME-01
-- ============================================================================
-- PRASYARAT:
--   1. Jalankan supabase/audit/20261229_wo_status_dispatch_outcomes_audit.sql
--      dan cocokkan kolom aktual public.verifications (verified_by / created_at).
--   2. Pastikan 20261229_01_wo_status_enum_add_values.sql sudah ter-commit.
--
-- PRINSIP KEAMANAN & INTEGRITAS DATA:
--   * Non-destructive: tidak ada WO, report teknisi, atau histori verifikasi
--     yang dihapus maupun diubah hasilnya.
--   * Tidak mengarang actor/timestamp untuk data historis (backfill tidak
--     diisi dari work_orders.updated_at atau reports.created_at).
--   * public.wo_dispatch_outcomes bersifat APPEND-ONLY: klien tidak dapat
--     INSERT/UPDATE/DELETE langsung. Penulisan hanya melalui RPC verify_report.
--   * decided_by selalu diturunkan dari auth.uid() dan decided_at dari now().
--   * Transaksi verify_report mengunci baris work_orders (FOR UPDATE) agar
--     bebas race condition & double-overwrite saat dua Dispatch mengubah WO sama.
--   * Read view & KPI RPC memakai SECURITY INVOKER agar RLS / scope Leader tetap
--     ditegakkan penuh.
-- ============================================================================

-- 1. Konversi data legacy WO berstatus 'approved' -> 'done' (tanpa menghapus WO)
UPDATE public.work_orders
SET status = 'done'::public.wo_status
WHERE status::text = 'approved';

-- 2. Tabel audit otoritatif keputusan Dispatch (append-only)
CREATE TABLE IF NOT EXISTS public.wo_dispatch_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wo_id uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE RESTRICT,
  outcome text NOT NULL CHECK (outcome IN ('done', 'pending', 'cancelled', 'reschedule')),
  decided_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decided_at timestamptz NOT NULL DEFAULT now(),
  previous_outcome text NULL CHECK (
    previous_outcome IS NULL
    OR previous_outcome IN ('done', 'pending', 'cancelled', 'reschedule')
  ),
  verification_id uuid NULL REFERENCES public.verifications(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.wo_dispatch_outcomes IS
  'Riwayat audit append-only keputusan akhir Dispatch/Superadmin per Work Order. Sumber otoritatif KPI Hasil Approval Dispatch (WIB).';

-- 3. Indeks pendukung query KPI periode WIB, lookup latest-per-WO, & histori
CREATE INDEX IF NOT EXISTS idx_wo_dispatch_outcomes_wo_decided_id
  ON public.wo_dispatch_outcomes (wo_id, decided_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_wo_dispatch_outcomes_decided_outcome_wo
  ON public.wo_dispatch_outcomes (decided_at DESC, outcome, wo_id);

CREATE INDEX IF NOT EXISTS idx_wo_dispatch_outcomes_outcome_decided
  ON public.wo_dispatch_outcomes (outcome, decided_at DESC);

-- 4. Perlindungan append-only pada tingkat database (tolak UPDATE & DELETE histori)
CREATE OR REPLACE FUNCTION public.prevent_wo_dispatch_outcomes_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Riwayat wo_dispatch_outcomes bersifat append-only dan tidak dapat diubah atau dihapus.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_dispatch_outcomes_no_update ON public.wo_dispatch_outcomes;
CREATE TRIGGER trg_wo_dispatch_outcomes_no_update
  BEFORE UPDATE ON public.wo_dispatch_outcomes
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_wo_dispatch_outcomes_mutation();

DROP TRIGGER IF EXISTS trg_wo_dispatch_outcomes_no_delete ON public.wo_dispatch_outcomes;
CREATE TRIGGER trg_wo_dispatch_outcomes_no_delete
  BEFORE DELETE ON public.wo_dispatch_outcomes
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_wo_dispatch_outcomes_mutation();

-- 5. RLS & privilege hardening untuk public.wo_dispatch_outcomes
ALTER TABLE public.wo_dispatch_outcomes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.wo_dispatch_outcomes FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.wo_dispatch_outcomes FROM authenticated;
GRANT SELECT ON public.wo_dispatch_outcomes TO authenticated;

DROP POLICY IF EXISTS wo_dispatch_outcomes_read_scoped ON public.wo_dispatch_outcomes;
CREATE POLICY wo_dispatch_outcomes_read_scoped
  ON public.wo_dispatch_outcomes
  FOR SELECT
  TO authenticated
  USING (public.can_access_wo(wo_id));

-- 6. Masukkan ke publikasi supabase_realtime agar dashboard/detail refresh otomatis
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'wo_dispatch_outcomes'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wo_dispatch_outcomes;
  END IF;
END;
$$;

-- 7. Atomic RPC: public.verify_report
--    >>> PERHATIAN: Cocokkan kolom insert `public.verifications` di bawah ini
--        dengan hasil query audit #4 (mis. jika nama kolom berbeda atau ada
--        kolom NOT NULL tambahan pada database production).
DROP FUNCTION IF EXISTS public.verify_report(uuid, text, text);

CREATE OR REPLACE FUNCTION public.verify_report(
  p_report uuid,
  p_decision text,
  p_note text,
  p_dispatch_outcome text DEFAULT NULL,
  p_qc_checklist_complete boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_role text;
  v_actor_active boolean;
  v_decision text;
  v_note text;
  v_outcome text;
  v_wo_id uuid;
  v_wo_status text;
  v_prev_outcome text;
  v_verification_id uuid;
  v_outcome_id uuid;
  v_now timestamptz := now();
BEGIN
  -- 1. Validasi sesi & otorisasi role (backend/database enforcement)
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk melakukan verifikasi.'
      USING ERRCODE = '28000';
  END IF;

  SELECT p.role::text, COALESCE(p.active, false)
  INTO v_actor_role, v_actor_active
  FROM public.profiles p
  WHERE p.id = v_actor_id;

  IF NOT v_actor_active OR lower(COALESCE(v_actor_role, '')) NOT IN ('dispatch', 'superadmin') THEN
    RAISE EXCEPTION 'Hanya Dispatch atau Superadmin aktif yang diizinkan menyimpan keputusan Approval Dispatch.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Validasi input keputusan QC dan catatan
  IF p_report IS NULL THEN
    RAISE EXCEPTION 'ID laporan wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  v_decision := lower(btrim(COALESCE(p_decision, '')));
  IF v_decision NOT IN ('approve', 'revision') THEN
    RAISE EXCEPTION 'Keputusan QC tidak valid. Gunakan approve atau revision.'
      USING ERRCODE = '22023';
  END IF;

  v_note := btrim(COALESCE(p_note, ''));
  IF v_note = '' THEN
    RAISE EXCEPTION 'Catatan / remarks wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Validasi khusus keputusan Approve (checklist & 4 outcome wajib)
  IF v_decision = 'approve' THEN
    IF NOT COALESCE(p_qc_checklist_complete, false) THEN
      RAISE EXCEPTION 'Seluruh item wajib checklist QC harus diselesaikan sebelum menyimpan Approve.'
        USING ERRCODE = '22023';
    END IF;

    v_outcome := lower(btrim(COALESCE(p_dispatch_outcome, '')));
    IF v_outcome NOT IN ('done', 'pending', 'cancelled', 'reschedule') THEN
      RAISE EXCEPTION 'Status WO Baru tidak valid. Pilih done, pending, cancelled, atau reschedule.'
        USING ERRCODE = '22023';
    END IF;
  ELSE
    v_outcome := NULL;
  END IF;

  -- 4. Ambil WO target dari report & kunci baris WO (cegah race condition)
  SELECT r.wo_id
  INTO v_wo_id
  FROM public.reports r
  WHERE r.id = p_report;

  IF v_wo_id IS NULL THEN
    RAISE EXCEPTION 'Laporan tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT wo.status::text
  INTO v_wo_status
  FROM public.work_orders wo
  WHERE wo.id = v_wo_id
    AND wo.deleted_at IS NULL
  FOR UPDATE;

  IF v_wo_status IS NULL THEN
    RAISE EXCEPTION 'Work Order tidak ditemukan atau sudah dihapus.'
      USING ERRCODE = 'P0002';
  END IF;

  -- 5. Catat histori keputusan QC di public.verifications (terpisah dari outcome)
  INSERT INTO public.verifications (
    wo_id,
    report_id,
    decision,
    note,
    verified_by,
    created_at
  )
  VALUES (
    v_wo_id,
    p_report,
    v_decision,
    v_note,
    v_actor_id,
    v_now
  )
  RETURNING id INTO v_verification_id;

  -- 6. Cabang Approve: catat audit outcome + sinkronkan work_orders.status atomik
  IF v_decision = 'approve' THEN
    SELECT d.outcome
    INTO v_prev_outcome
    FROM public.wo_dispatch_outcomes d
    WHERE d.wo_id = v_wo_id
    ORDER BY d.decided_at DESC, d.id DESC
    LIMIT 1;

    INSERT INTO public.wo_dispatch_outcomes (
      wo_id,
      outcome,
      decided_by,
      decided_at,
      previous_outcome,
      verification_id,
      created_at
    )
    VALUES (
      v_wo_id,
      v_outcome,
      v_actor_id,
      v_now,
      v_prev_outcome,
      v_verification_id,
      v_now
    )
    RETURNING id INTO v_outcome_id;

    UPDATE public.work_orders
    SET
      status = v_outcome::public.wo_status,
      updated_at = v_now
    WHERE id = v_wo_id;

    RETURN jsonb_build_object(
      'ok', true,
      'wo_id', v_wo_id,
      'verification_id', v_verification_id,
      'outcome_id', v_outcome_id,
      'decision', v_decision,
      'outcome', v_outcome,
      'previous_outcome', v_prev_outcome,
      'decided_by', v_actor_id,
      'decided_at', v_now
    );
  END IF;

  -- 7. Cabang Revision: pertahankan workflow revisi eksisting
  UPDATE public.work_orders
  SET
    status = 'revision'::public.wo_status,
    updated_at = v_now
  WHERE id = v_wo_id;

  RETURN jsonb_build_object(
    'ok', true,
    'wo_id', v_wo_id,
    'verification_id', v_verification_id,
    'outcome_id', NULL,
    'decision', v_decision,
    'outcome', NULL,
    'previous_outcome', NULL,
    'decided_by', v_actor_id,
    'decided_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_report(uuid, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_report(uuid, text, text, text, boolean) TO authenticated;

-- 8. View SECURITY INVOKER: keputusan Dispatch terbaru per WO aktif (tanpa filter tanggal)
CREATE OR REPLACE VIEW public.v_wo_latest_dispatch_outcome
WITH (security_invoker = true) AS
SELECT DISTINCT ON (d.wo_id)
  d.wo_id,
  d.id AS outcome_id,
  d.outcome,
  d.previous_outcome,
  d.decided_by,
  d.decided_at,
  d.verification_id
FROM public.wo_dispatch_outcomes d
INNER JOIN public.work_orders wo ON wo.id = d.wo_id
WHERE wo.deleted_at IS NULL
ORDER BY d.wo_id, d.decided_at DESC, d.id DESC;

REVOKE ALL ON public.v_wo_latest_dispatch_outcome FROM PUBLIC, anon;
GRANT SELECT ON public.v_wo_latest_dispatch_outcome TO authenticated;

-- 9. RPC KPI 1: Hitung keputusan Dispatch terbaru per WO dalam periode WIB
--    Satu WO hanya dihitung SATU kali berdasarkan decided_at terbaru dalam
--    rentang [p_from 00:00:00 WIB, (p_to + 1) 00:00:00 WIB).
--    Tidak menggunakan reports.result, reports.created_at, atau work_orders.updated_at.
CREATE OR REPLACE FUNCTION public.get_dispatch_outcome_kpi_counts(
  p_from date,
  p_to date
)
RETURNS TABLE (
  done bigint,
  pending bigint,
  cancelled bigint,
  reschedule bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH latest_in_period AS (
    SELECT DISTINCT ON (d.wo_id)
      d.wo_id,
      d.outcome,
      d.decided_at
    FROM public.wo_dispatch_outcomes d
    INNER JOIN public.work_orders wo ON wo.id = d.wo_id
    WHERE wo.deleted_at IS NULL
      AND p_from IS NOT NULL
      AND p_to IS NOT NULL
      AND p_from <= p_to
      AND d.decided_at >= (p_from::timestamp AT TIME ZONE 'Asia/Jakarta')
      AND d.decided_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
    ORDER BY d.wo_id, d.decided_at DESC, d.id DESC
  )
  SELECT
    COALESCE(COUNT(*) FILTER (WHERE l.outcome = 'done'), 0)::bigint AS done,
    COALESCE(COUNT(*) FILTER (WHERE l.outcome = 'pending'), 0)::bigint AS pending,
    COALESCE(COUNT(*) FILTER (WHERE l.outcome = 'cancelled'), 0)::bigint AS cancelled,
    COALESCE(COUNT(*) FILTER (WHERE l.outcome = 'reschedule'), 0)::bigint AS reschedule
  FROM latest_in_period l;
$$;

REVOKE ALL ON FUNCTION public.get_dispatch_outcome_kpi_counts(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dispatch_outcome_kpi_counts(date, date) TO authenticated;

-- 10. RPC KPI 2: Daftar WO berpaginasi dari CTE sumber yang 100% sama dengan KPI
CREATE OR REPLACE FUNCTION public.get_wos_by_dispatch_outcome(
  p_outcome text,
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
  latest_outcome text,
  latest_decided_at timestamptz,
  latest_decided_by uuid,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH params AS (
    SELECT
      NULLIF(lower(btrim(COALESCE(p_outcome, ''))), '') AS outcome_raw,
      NULLIF(btrim(COALESCE(p_search, '')), '') AS search_raw,
      NULLIF(btrim(COALESCE(p_status, '')), '') AS status_raw,
      NULLIF(btrim(COALESCE(p_area, '')), '') AS area_raw,
      NULLIF(btrim(COALESCE(p_slot, '')), '') AS slot_raw,
      COALESCE(p_sort_by, 'scheduledAt') AS sort_by,
      CASE WHEN lower(COALESCE(p_sort_dir, 'desc')) = 'asc' THEN 'asc' ELSE 'desc' END AS sort_dir,
      GREATEST(COALESCE(p_offset, 0), 0) AS safe_offset,
      LEAST(GREATEST(COALESCE(p_limit, 25), 1), 1000) AS safe_limit
  ),
  latest_in_period AS (
    SELECT DISTINCT ON (d.wo_id)
      d.wo_id,
      d.outcome,
      d.decided_at,
      d.decided_by
    FROM public.wo_dispatch_outcomes d
    INNER JOIN public.work_orders wo ON wo.id = d.wo_id
    WHERE wo.deleted_at IS NULL
      AND p_from IS NOT NULL
      AND p_to IS NOT NULL
      AND p_from <= p_to
      AND d.decided_at >= (p_from::timestamp AT TIME ZONE 'Asia/Jakarta')
      AND d.decided_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
    ORDER BY d.wo_id, d.decided_at DESC, d.id DESC
  ),
  filtered AS (
    SELECT
      to_jsonb(wo) AS wo_json,
      wo.id AS wo_id,
      wo.appointment_date AS wo_appointment_date,
      wo.updated_at AS wo_updated_at,
      wo.wo_number AS wo_number,
      wo.status::text AS wo_status,
      l.outcome,
      l.decided_at,
      l.decided_by
    FROM latest_in_period l
    INNER JOIN public.work_orders wo ON wo.id = l.wo_id
    CROSS JOIN params p
    WHERE wo.deleted_at IS NULL
      AND p.outcome_raw IN ('done', 'pending', 'cancelled', 'reschedule')
      AND l.outcome = p.outcome_raw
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
    f.outcome AS latest_outcome,
    f.decided_at AS latest_decided_at,
    f.decided_by AS latest_decided_by,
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
    f.decided_at DESC,
    f.wo_id ASC
  LIMIT (SELECT safe_limit FROM params)
  OFFSET (SELECT safe_offset FROM params);
$$;

REVOKE ALL ON FUNCTION public.get_wos_by_dispatch_outcome(
  text, date, date, text, text, uuid[], text, text, uuid[], boolean, uuid[], uuid[], text, text, integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_wos_by_dispatch_outcome(
  text, date, date, text, text, uuid[], text, text, uuid[], boolean, uuid[], uuid[], text, text, integer, integer
) TO authenticated;
