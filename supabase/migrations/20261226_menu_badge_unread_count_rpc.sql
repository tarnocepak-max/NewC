-- ============================================================================
-- Badge Indicator Harian (WIB, Asia/Jakarta) — SECURITY INVOKER & Hormati RLS
-- ============================================================================
-- Dasar skema aktual:
--   public.messages            : id, wo_id, sender_id, created_at
--   public.message_reads       : wo_id, user_id, last_read_at (unik: wo_id, user_id)
--   public.work_orders         : id, status (wo_status), deleted_at
--   public.v_wo_latest_report  : view SECURITY INVOKER (wo_id, report_created_at)
--
-- Catatan keamanan:
--   * SECURITY INVOKER: seluruh policy RLS tetap berlaku penuh untuk setiap peran.
--   * Tanpa parameter user_id: identitas selalu berasal dari auth.uid().
--   * Hak eksekusi dicabut dari PUBLIC/anon dan hanya diberikan ke authenticated.
--   * Filter hari ini memakai batas setengah terbuka WIB:
--       [00:00:00 WIB hari ini, 00:00:00 WIB besok)
--   * Jalankan skrip ini di Supabase SQL Editor.
-- ============================================================================

-- 1. Indeks pendukung query hitungan cepat
CREATE INDEX IF NOT EXISTS idx_messages_wo_created_sender
  ON public.messages (wo_id, created_at DESC, sender_id);

CREATE INDEX IF NOT EXISTS idx_messages_created_at
  ON public.messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_message_reads_user_wo
  ON public.message_reads (user_id, wo_id, last_read_at);

-- 2. RPC get_unread_count() -> integer (khusus pesan masuk HARI INI WIB)
CREATE OR REPLACE FUNCTION public.get_unread_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH wib_bounds AS (
    SELECT
      (date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS start_at,
      ((date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') + interval '1 day') AT TIME ZONE 'Asia/Jakarta') AS end_at
  )
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 0
    ELSE (
      SELECT COUNT(*)::integer
      FROM public.messages m
      INNER JOIN public.work_orders wo
        ON wo.id = m.wo_id
       AND wo.deleted_at IS NULL
      CROSS JOIN wib_bounds b
      WHERE m.sender_id IS DISTINCT FROM auth.uid()
        AND m.created_at >= b.start_at
        AND m.created_at < b.end_at
        AND NOT EXISTS (
          SELECT 1
          FROM public.message_reads mr
          WHERE mr.wo_id = m.wo_id
            AND mr.user_id = auth.uid()
            AND mr.last_read_at >= m.created_at
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.get_unread_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unread_count() TO authenticated;

-- 3. RPC get_today_waiting_verification_count() -> integer
--    Menghitung WO berstatus waiting_verification dengan laporan terbaru HARI INI (WIB)
CREATE OR REPLACE FUNCTION public.get_today_waiting_verification_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH wib_bounds AS (
    SELECT
      (date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS start_at,
      ((date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') + interval '1 day') AT TIME ZONE 'Asia/Jakarta') AS end_at
  )
  SELECT COUNT(*)::integer
  FROM public.v_wo_latest_report lr
  INNER JOIN public.work_orders wo
    ON wo.id = lr.wo_id
   AND wo.deleted_at IS NULL
  CROSS JOIN wib_bounds b
  WHERE wo.status = 'waiting_verification'::public.wo_status
    AND lr.report_created_at >= b.start_at
    AND lr.report_created_at < b.end_at;
$$;

REVOKE ALL ON FUNCTION public.get_today_waiting_verification_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_today_waiting_verification_count() TO authenticated;
