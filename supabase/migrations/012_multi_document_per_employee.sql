-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 012: MULTI DOKUMEN AKTIF PER KARYAWAN (KP / Badge / SWP / LOP)
-- Cakupan:
--   1. Tambah kolom document_type pada public.kp_cards (default 'KP')
--   2. Sinkronkan document_type dari prefix catatan [Badge] / [SWP] / [LOP]
--   3. Ubah constraint unik dari (employee_id) menjadi (employee_id, document_type)
--      sehingga 1 karyawan boleh memiliki KP, Badge, SWP, dan LOP aktif sekaligus
-- =============================================================================

ALTER TABLE public.kp_cards
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'KP';

DO $$ BEGIN
  ALTER TABLE public.kp_cards
    ADD CONSTRAINT chk_kp_cards_document_type
    CHECK (document_type IN ('KP', 'Badge', 'SWP', 'LOP'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

UPDATE public.kp_cards
SET document_type = 'Badge'
WHERE notes ~* '^\[Badge\]';

UPDATE public.kp_cards
SET document_type = 'SWP'
WHERE notes ~* '^\[SWP\]';

UPDATE public.kp_cards
SET document_type = 'LOP'
WHERE notes ~* '^\[LOP\]';

DROP INDEX IF EXISTS public.uq_kp_cards_one_current_per_employee;
CREATE UNIQUE INDEX IF NOT EXISTS uq_kp_cards_one_current_per_employee
  ON public.kp_cards(employee_id, document_type)
  WHERE lifecycle_status = 'current';
