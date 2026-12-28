-- ============================================================================
-- MoraJaws Hotfix Migration: Selaraskan public.verify_report dengan kolom
-- aktual public.verifications.dispatch_id (bukan verified_by)
-- ============================================================================
-- LATAR BELAKANG:
--   Error produksi:
--     column "verified_by" of relation "verifications" does not exist
--   Hasil audit information_schema.columns pada public.verifications:
--     1. id          uuid        NOT NULL DEFAULT gen_random_uuid()
--     2. report_id   uuid        NOT NULL
--     3. wo_id       uuid        NOT NULL
--     4. dispatch_id uuid        NOT NULL
--     5. decision    text        NOT NULL
--     6. note        text        NULL
--     7. created_at  timestamptz NOT NULL DEFAULT now()
--
-- KEAMANAN & INTEGRITAS:
--   * Strictly non-destructive & idempotent: hanya mengganti definisi fungsi
--     public.verify_report. Tidak ada ALTER TABLE, DROP, UPDATE, atau DELETE data.
--   * Mempertahankan penuh validasi auth.uid(), RBAC (dispatch/superadmin aktif),
--     penguncian baris FOR UPDATE, pencatatan append-only wo_dispatch_outcomes,
--     alur Approval/Revision, dan hak akses EXECUTE.
-- ============================================================================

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
    dispatch_id,
    decision,
    note,
    created_at
  )
  VALUES (
    v_wo_id,
    p_report,
    v_actor_id,
    v_decision,
    v_note,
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
