-- =====================================================================
-- Migrasi Manual: Kolom alamat reverse-geocode untuk public.attendance
-- Jalankan secara manual di SQL Editor Supabase.
-- Aplikasi tetap berjalan normal sebelum migrasi ini dijalankan.
-- =====================================================================

-- 1) Pengecekan awal (read-only) — pastikan kolom & trigger saat ini:
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'attendance'
-- ORDER BY ordinal_position;
--
-- SELECT tgname, tgrelid::regclass, pg_get_triggerdef(oid)
-- FROM pg_trigger
-- WHERE tgrelid = 'public.attendance'::regclass
--   AND NOT tgisinternal;

-- 2) Tambah kolom in_address dan out_address (nullable agar aman untuk data lama)
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS in_address text;

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS out_address text;

-- 3) Perbarui fungsi trigger enforce_attendance_server_time()
--    - Mempertahankan seluruh aturan waktu server & penguncian kolom lama
--    - Mengunci in_address agar tidak dapat diubah setelah baris tersimpan
--    - Mengunci out_address setelah out_at pertama kali tercatat (NOT NULL)
CREATE OR REPLACE FUNCTION public.enforce_attendance_server_time()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() = NEW.staff_id THEN
      NEW.in_at := now();
      NEW.work_date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
      NEW.out_at := NULL;
      NEW.out_address := NULL;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF auth.uid() = OLD.staff_id OR auth.uid() = NEW.staff_id THEN
      NEW.in_at := OLD.in_at;
      NEW.work_date := OLD.work_date;
      NEW.lat := OLD.lat;
      NEW.lng := OLD.lng;
      NEW.selfie_path := OLD.selfie_path;
      NEW.in_address := OLD.in_address;

      IF OLD.out_at IS NULL AND NEW.out_at IS NOT NULL THEN
        NEW.out_at := now();
      ELSIF OLD.out_at IS NOT NULL THEN
        NEW.out_at := OLD.out_at;
        NEW.out_address := OLD.out_address;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4) Pastikan trigger trg_attendance_server_time terpasang (idempoten)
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

-- 5) Verifikasi setelah migrasi (read-only):
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'attendance'
--   AND column_name IN ('in_address', 'out_address');
