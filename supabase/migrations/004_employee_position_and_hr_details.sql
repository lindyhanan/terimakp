-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 004: JABATAN, CREW PER RIG & METADATA HR KARYAWAN
-- =============================================================================

ALTER TABLE public.rigs
  ADD COLUMN IF NOT EXISTS crews TEXT[] NOT NULL DEFAULT ARRAY['CREW A', 'CREW B', 'CREW C', 'SUPPORT CREW'];

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS nik TEXT,
  ADD COLUMN IF NOT EXISTS badge_number TEXT,
  ADD COLUMN IF NOT EXISTS position TEXT,
  ADD COLUMN IF NOT EXISTS crew TEXT,
  ADD COLUMN IF NOT EXISTS hr_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Sinkronkan nik dari employee_number yang sudah ada jika belum terisi
UPDATE public.employees
SET nik = employee_number
WHERE nik IS NULL AND employee_number IS NOT NULL;
