-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 005: KEBIJAKAN RLS HAPUS DATA KARYAWAN (SINGLE & MASSAL)
-- =============================================================================

DROP POLICY IF EXISTS "employees_delete_policy" ON public.employees;

CREATE POLICY "employees_delete_policy" ON public.employees
  FOR DELETE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));
