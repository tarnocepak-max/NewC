-- =====================================================================
-- Migrasi Manual: Tabel public.user_preferences (Preferensi Tema per User)
-- Jalankan secara manual di SQL Editor Supabase.
-- Migrasi bersifat aditif dan non-destruktif; tidak mengubah auth.users,
-- public.profiles, atau data operasional yang sudah ada.
-- =====================================================================

-- 1) Pengecekan awal (read-only) — opsional:
-- SELECT table_name
-- FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name = 'user_preferences';

-- 2) Buat tabel preferensi pengguna (1 baris per auth.users.id)
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  theme_preference text NOT NULL DEFAULT 'light' CHECK (theme_preference IN ('light', 'dark')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_preferences IS
  'Preferensi UI per pengguna (terisolasi per user_id, tidak mengubah RBAC atau data operasional).';

COMMENT ON COLUMN public.user_preferences.theme_preference IS
  'Pilihan tema tampilan user: light atau dark. Default light.';

-- 3) Fungsi & trigger idempoten untuk memperbarui updated_at di sisi server
CREATE OR REPLACE FUNCTION public.touch_user_preferences_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_user_preferences_updated_at'
      AND tgrelid = 'public.user_preferences'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_user_preferences_updated_at
      BEFORE UPDATE ON public.user_preferences
      FOR EACH ROW
      EXECUTE FUNCTION public.touch_user_preferences_updated_at();
  END IF;
END;
$$;

-- 4) Aktifkan Row Level Security (RLS)
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- 5) Batasi hak akses: hanya authenticated user terhadap baris miliknya sendiri
REVOKE ALL ON public.user_preferences FROM anon;
REVOKE ALL ON public.user_preferences FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_preferences TO authenticated;

DROP POLICY IF EXISTS user_preferences_select_own ON public.user_preferences;
CREATE POLICY user_preferences_select_own
  ON public.user_preferences
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS user_preferences_insert_own ON public.user_preferences;
CREATE POLICY user_preferences_insert_own
  ON public.user_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_preferences_update_own ON public.user_preferences;
CREATE POLICY user_preferences_update_own
  ON public.user_preferences
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6) Verifikasi setelah migrasi (read-only):
-- SELECT column_name, data_type, column_default, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'user_preferences'
-- ORDER BY ordinal_position;
--
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'user_preferences';
