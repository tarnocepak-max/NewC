-- ============================================================================
-- LIVECHAT TAHAP 2 — SCRIPT 3 OF 4: BUCKET PRIVAT chat-attachments
-- Project : MoraJaws
-- Urutan  : JALANKAN KETIGA (setelah Script 2).
-- Catatan :
--   * Bucket bersifat PRIVAT (public = false). Tidak memakai evidence/attendance.
--   * Batas ukuran per file: 5 MB (5242880 byte).
--   * Format diizinkan: image/jpeg, image/png, image/webp.
--   * Akses baca menggunakan Signed URL sementara yang diverifikasi RLS (Script 4).
-- ============================================================================

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'chat-attachments',
  'chat-attachments',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ============================================================================
-- VERIFIKASI BUCKET (READ-ONLY)
-- ============================================================================
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'chat-attachments';
