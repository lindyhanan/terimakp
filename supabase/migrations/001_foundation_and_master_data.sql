-- =============================================================================
-- SERAH TERIMA KP — Sistem Informasi Serah Terima Kartu Pengemudi PHR
-- Migration 001: Foundation & Master Data (PRD 1 / Evaluasi 1 + Security Hardening)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- -----------------------------------------------------------------------------
-- 1. ENUM TYPES
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('pending', 'admin', 'supervisor', 'system_admin');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.kp_lifecycle_status AS ENUM ('current', 'replaced', 'archived');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2. UTILITY TRIGGER FOR updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. TABLE: profiles (Terhubung 1:1 dengan auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL UNIQUE,
  role public.user_role NOT NULL DEFAULT 'pending',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role_active ON public.profiles(role, is_active);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Trigger otomatis membuat baris profile saat user baru mendaftar di Supabase Auth
-- Secara default akun baru diberi role = 'pending' dan is_active = false
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    'pending',
    false
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Trigger pelindung agar pengguna tidak dapat mengubah role, is_active, atau email sendiri
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.bypass_profile_guard', true) IS DISTINCT FROM 'on' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Perubahan role hanya dapat dilakukan oleh System Administrator melalui prosedur resmi.';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Perubahan status aktif akun hanya dapat dilakukan oleh System Administrator.';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Email akun tidak dapat diubah secara langsung.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- -----------------------------------------------------------------------------
-- 4. FUNGSI KEAMANAN PENENTU ROLE (RLS HELPERS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_active_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = true
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(allowed_roles public.user_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(public.current_active_role() = ANY(allowed_roles), false)
$$;

-- -----------------------------------------------------------------------------
-- 5. TABLE: rigs (Data Master Rig)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rigs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rig_code TEXT NOT NULL CHECK (rig_code = upper(trim(rig_code)) AND char_length(rig_code) BETWEEN 2 AND 30),
  rig_name TEXT NOT NULL CHECK (char_length(trim(rig_name)) >= 2),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rigs_code_upper ON public.rigs (upper(trim(rig_code)));
CREATE INDEX IF NOT EXISTS idx_rigs_is_active ON public.rigs(is_active);

DROP TRIGGER IF EXISTS trg_rigs_updated_at ON public.rigs;
CREATE TRIGGER trg_rigs_updated_at
  BEFORE UPDATE ON public.rigs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. TABLE: employees (Data Master Karyawan Pemilik KP)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_number TEXT CHECK (employee_number IS NULL OR char_length(trim(employee_number)) >= 2),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  rig_id UUID REFERENCES public.rigs(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_number
  ON public.employees (upper(trim(employee_number)))
  WHERE employee_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_employees_full_name_trgm
  ON public.employees USING gin (full_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_employees_rig_id ON public.employees(rig_id);

DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. TABLE: kp_cards (Data Kartu Pengemudi)
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.kp_card_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_kp_card_code()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN 'KP-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-' || lpad(nextval('public.kp_card_code_seq')::text, 5, '0');
END;
$$;

CREATE TABLE IF NOT EXISTS public.kp_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_code TEXT NOT NULL UNIQUE DEFAULT public.generate_kp_card_code(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  rig_id UUID NOT NULL REFERENCES public.rigs(id) ON DELETE RESTRICT,
  permit_number TEXT NOT NULL CHECK (char_length(trim(permit_number)) BETWEEN 2 AND 50),
  issued_at DATE,
  expired_at DATE NOT NULL,
  received_at TIMESTAMPTZ DEFAULT now(),
  previous_card_id UUID REFERENCES public.kp_cards(id) ON DELETE RESTRICT,
  lifecycle_status public.kp_lifecycle_status NOT NULL DEFAULT 'current',
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  replaced_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  archive_reason TEXT,
  CONSTRAINT chk_kp_dates CHECK (issued_at IS NULL OR expired_at >= issued_at),
  CONSTRAINT chk_kp_self_ref CHECK (previous_card_id IS NULL OR previous_card_id <> id),
  CONSTRAINT chk_kp_archive_reason CHECK (
    lifecycle_status <> 'archived' OR (archived_at IS NOT NULL AND char_length(trim(coalesce(archive_reason, ''))) >= 5)
  )
);

-- Pencegahan kartu aktif ganda
CREATE UNIQUE INDEX IF NOT EXISTS uq_kp_cards_one_current_per_employee
  ON public.kp_cards(employee_id)
  WHERE lifecycle_status = 'current';

CREATE UNIQUE INDEX IF NOT EXISTS uq_kp_cards_active_permit
  ON public.kp_cards(upper(trim(permit_number)))
  WHERE lifecycle_status = 'current';

CREATE UNIQUE INDEX IF NOT EXISTS uq_kp_cards_previous_card
  ON public.kp_cards(previous_card_id)
  WHERE previous_card_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_kp_cards_permit_trgm
  ON public.kp_cards USING gin (permit_number gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_kp_cards_current_expired
  ON public.kp_cards(expired_at)
  WHERE lifecycle_status = 'current';

CREATE INDEX IF NOT EXISTS idx_kp_cards_current_rig
  ON public.kp_cards(rig_id)
  WHERE lifecycle_status = 'current';

DROP TRIGGER IF EXISTS trg_kp_cards_updated_at ON public.kp_cards;
CREATE TRIGGER trg_kp_cards_updated_at
  BEFORE UPDATE ON public.kp_cards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. TABLE: app_settings (Parameter Operasional)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL,
  description TEXT NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (setting_key, setting_value, description)
VALUES
  ('operational_timezone', '"Asia/Jakarta"', 'Zona waktu operasional perhitungan tanggal expired'),
  ('expiry_notice_days', '30', 'Batas hari pengingat awal (15-30 hari)'),
  ('expiry_warning_days', '14', 'Batas hari perlu perhatian (8-14 hari)'),
  ('expiry_urgent_days', '7', 'Batas hari mendesak (1-7 hari)'),
  ('pickup_warning_days', '3', 'Batas hari menunggu penjemputan perlu perhatian (3-5 hari)'),
  ('pickup_overdue_days', '5', 'Batas hari terlambat dijemput (> 5 hari)'),
  ('expired_handover_policy', '"block"', 'Kebijakan serah terima kartu expired: block atau supervisor_approval')
ON CONFLICT (setting_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rigs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kp_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Profiles RLS
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[])
  );

CREATE POLICY "profiles_update_own_policy" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_active = true)
  WITH CHECK (id = auth.uid() AND is_active = true);

-- Rigs RLS
CREATE POLICY "rigs_select_policy" ON public.rigs
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "rigs_insert_policy" ON public.rigs
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

CREATE POLICY "rigs_update_policy" ON public.rigs
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

-- Employees RLS
CREATE POLICY "employees_select_policy" ON public.employees
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "employees_insert_policy" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['admin']::public.user_role[]));

CREATE POLICY "employees_update_policy" ON public.employees
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin']::public.user_role[]));

-- KP Cards RLS
CREATE POLICY "kp_cards_select_policy" ON public.kp_cards
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]));

CREATE POLICY "kp_cards_insert_policy" ON public.kp_cards
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_any_role(ARRAY['admin']::public.user_role[])
    AND created_by = auth.uid()
    AND lifecycle_status = 'current'
  );

CREATE POLICY "kp_cards_update_policy" ON public.kp_cards
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]));

-- App Settings RLS
CREATE POLICY "app_settings_select_policy" ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- 10. RPC UNTUK SYSTEM ADMIN MENGELOLA ROLE & AKTIVASI PENGGUNA
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_user_access(
  p_target_user_id UUID,
  p_new_role public.user_role,
  p_is_active BOOLEAN
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated public.profiles;
BEGIN
  IF NOT public.has_any_role(ARRAY['system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya System Administrator yang dapat mengubah role atau status akun.';
  END IF;

  IF p_target_user_id = auth.uid() AND (p_new_role <> 'system_admin' OR p_is_active = false) THEN
    RAISE EXCEPTION 'System Administrator tidak dapat menurunkan role atau menonaktifkan akunnya sendiri.';
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET role = p_new_role,
      is_active = p_is_active,
      updated_at = now()
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pengguna tidak ditemukan.';
  END IF;

  RETURN v_updated;
END;
$$;
