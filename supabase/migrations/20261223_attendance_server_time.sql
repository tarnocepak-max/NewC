-- =====================================================================
-- Migrasi: Trigger waktu server untuk public.attendance (Tahap 1)
-- Jalankan secara manual di SQL Editor Supabase.
-- =====================================================================

-- 1) Query pengecekan sebelum menjalankan migrasi (read-only):
-- SELECT tgname, tgrelid::regclass, pg_get_triggerdef(oid)
-- FROM pg_trigger
-- WHERE tgrelid = 'public.attendance'::regclass
--   AND NOT tgisinternal;

-- 2) Fungsi trigger waktu server (hanya bila auth.uid() = staff_id):
--    - INSERT: in_at = now(), work_date = tanggal now() di Asia/Jakarta
--    - UPDATE: in_at & work_date tidak berubah; out_at = now() hanya saat
--              pertama kali diisi (NULL -> NOT NULL), setelah itu tetap.
CREATE OR REPLACE FUNCTION public.enforce_attendance_server_time()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() = NEW.staff_id THEN
      NEW.in_at := now();
      NEW.work_date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF auth.uid() = OLD.staff_id OR auth.uid() = NEW.staff_id THEN
      NEW.in_at := OLD.in_at;
      NEW.work_date := OLD.work_date;

      IF OLD.out_at IS NULL AND NEW.out_at IS NOT NULL THEN
        NEW.out_at := now();
      ELSIF OLD.out_at IS NOT NULL THEN
        NEW.out_at := OLD.out_at;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3) Pasang trigger hanya bila belum ada trg_attendance_server_time
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_attendance_server_time'
      AND tgrelid = 'public.attendance'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_attendance_server_time
      BEFORE INSERT OR UPDATE ON public.attendance
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_attendance_server_time();
  END IF;
END;
$$;

-- 4) Catatan skema aktual public.attendance (telah diverifikasi):
--    - Kolom: staff_id, work_date, in_at, out_at, lat, lng, selfie_path
--    - Primary key unik: attendance_pkey (staff_id, work_date)
--    - Kolom out_lat, out_lng, out_selfie_path, accuracy_m belum ada.
