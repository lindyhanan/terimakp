-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 008: DUKUNGAN FOTO BUKTI PENYERAHAN KP DI STORAGE
-- Cakupan:
--   1. Perluas kapasitas bucket handover-signatures menjadi 5 MB & dukung PNG/JPG/WEBP
--   2. Izinkan role admin, supervisor, dan system_admin mengunggah foto penyerahan KP
-- =============================================================================

UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
WHERE id = 'handover-signatures';

DROP POLICY IF EXISTS "signature_upload_policy" ON storage.objects;

CREATE POLICY "signature_upload_policy" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'handover-signatures'
    AND public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[])
  );
