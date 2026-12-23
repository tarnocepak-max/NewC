-- ============================================================================
-- LIVECHAT TAHAP 2 — SCRIPT 2 OF 4: MIGRASI TABEL public.messages
-- Project : MoraJaws
-- Urutan  : JALANKAN KEDUA (setelah meninjau output Script 1).
-- Catatan :
--   * Bersifat additive (tidak menghapus tabel, kolom, atau data yang ada).
--   * Menambah kolom `attachments` (jsonb default '[]'::jsonb) untuk metadata foto.
--   * Menambah kolom `category` (text nullable) — TIDAK diwajibkan di API sebelum
--     pemilih kategori hadir di Tahap 3.
--   * Mengizinkan `body` berupa string kosong ('') HANYA ketika `attachments`
--     tidak kosong. Jika keduanya kosong, INSERT ditolak oleh CHECK constraint.
--   * Jika Script 1B menemukan CHECK constraint lama yang menolak `body = ''`,
--     ganti nama constraint pada blok DROP CONSTRAINT opsional di bawah ini.
-- ============================================================================

BEGIN;

-- Guard: pastikan public.messages tersedia
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'messages'
  ) THEN
    RAISE EXCEPTION 'ABORT: Tabel public.messages tidak ditemukan.';
  END IF;
END $$;

-- 1. Tambah kolom attachments (array JSON objek metadata foto)
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Tambah kolom category (nullable, OPSIONAL — belum diwajibkan di API sampai Tahap 3)
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS category text;

-- 3. Pastikan kolom body menerima string kosong ('') bila ada lampiran foto.
--    Jika kolom body sebelumnya NOT NULL, nilai '' tetap valid; kita juga menjaga
--    DEFAULT '' agar INSERT aman bila caller hanya mengirim lampiran.
ALTER TABLE public.messages
  ALTER COLUMN body SET DEFAULT '';

-- 4. OPSIONAL: Jika hasil Script 1B menampilkan CHECK constraint lama pada kolom body
--    (contoh: char_length(btrim(body)) > 0), hapus di sini secara eksplisit setelah diverifikasi:
--    ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS NAMA_CONSTRAINT_LAMA_BODY;

-- 5. Constraint idempotent Tahap 2
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_attachments_is_array_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_attachments_is_array_check
  CHECK (jsonb_typeof(attachments) = 'array');

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_attachments_max_5_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_attachments_max_5_check
  CHECK (jsonb_array_length(attachments) <= 5);

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_body_or_attachments_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_body_or_attachments_check
  CHECK (
    (char_length(btrim(COALESCE(body, ''))) BETWEEN 1 AND 4000)
    OR (
      jsonb_array_length(attachments) > 0
      AND char_length(COALESCE(body, '')) <= 4000
    )
  );

-- 6. Indeks opsional untuk kesiapan filter kategori Tahap 3 (tanpa beban pada nilai NULL)
CREATE INDEX IF NOT EXISTS idx_messages_category
  ON public.messages (category)
  WHERE category IS NOT NULL;

COMMIT;

-- ============================================================================
-- VERIFIKASI SETELAH MIGRASI (READ-ONLY)
-- ============================================================================
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'messages'
  AND column_name IN ('id', 'wo_id', 'sender_id', 'body', 'attachments', 'category', 'created_at')
ORDER BY ordinal_position;

SELECT conname, pg_get_constraintdef(oid, true) AS definition
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relname = 'messages'
  AND c.conname IN (
    'messages_attachments_is_array_check',
    'messages_attachments_max_5_check',
    'messages_body_or_attachments_check'
  )
ORDER BY conname;
