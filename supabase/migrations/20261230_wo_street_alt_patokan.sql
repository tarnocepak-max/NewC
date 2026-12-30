-- MoraJaws additive, non-destructive migration for "Alternatif Address / Patokan".
-- Reuses the existing public.work_orders.street_alt column (separate from street and cluster_name).
-- Safe to run multiple times: does not drop, rename, or modify any existing WO rows, RLS policies, triggers, or RPCs.

ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS street_alt text;

COMMENT ON COLUMN public.work_orders.street_alt IS
  'Alternatif Address / Patokan: alamat alternatif, nama gedung, nama jalan tambahan, nomor rumah, patokan lokasi, titik masuk, atau petunjuk akses pelanggan (opsional, terpisah dari street dan cluster_name).';

-- =============================================================================
-- Read-only verification queries (jalankan manual di SQL Editor bila diperlukan)
-- =============================================================================
-- 1. Verifikasi kolom street_alt terpisah dari street & cluster_name:
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public'
--   AND table_name = 'work_orders'
--   AND column_name IN ('street', 'street_alt', 'cluster_name');
--
-- 2. Verifikasi RPC import_wos membaca key JSON 'street_alt':
-- SELECT pg_get_functiondef(p.oid)
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public'
--   AND p.proname = 'import_wos';
--
-- 3. Verifikasi kebijakan RLS UPDATE & SELECT pada public.work_orders:
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'work_orders'
-- ORDER BY cmd, policyname;
