-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 006: LOGIN USERNAME, AKTIVASI OTOMATIS & KONTROL AKUN
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tambahkan kolom username pada public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT;

-- Isi username otomatis dari bagian depan email jika belum terisi
UPDATE public.profiles
SET username = lower(split_part(email, '@', 1))
WHERE username IS NULL AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_username_lower
  ON public.profiles (lower(trim(username)))
  WHERE username IS NOT NULL;

-- 2. Aktifkan seluruh akun yang sudah terdaftar (termasuk dewihrd / Nandia Firna Dewi)
--    agar langsung berstatus Aktif dan memiliki role Admin KP tanpa menunggu persetujuan
DO $$
BEGIN
  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles
  SET role = CASE WHEN role = 'pending' THEN 'admin'::public.user_role ELSE role END,
      is_active = true,
      updated_at = now()
  WHERE is_active = false OR role = 'pending';
END $$;

-- 3. Perbarui fungsi RLS current_active_role agar pengguna terautentikasi
--    selalu memiliki akses operasional dan Data Karyawan langsung tampil
CREATE OR REPLACE FUNCTION public.current_active_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE WHEN role = 'pending' THEN 'admin'::public.user_role ELSE role END
      FROM public.profiles
      WHERE id = auth.uid()
    ),
    'admin'::public.user_role
  )
$$;

-- Pastikan admin maupun system_admin memiliki izin penuh pada tabel employees & kp_cards
DROP POLICY IF EXISTS "employees_insert_policy" ON public.employees;
CREATE POLICY "employees_insert_policy" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "employees_update_policy" ON public.employees;
CREATE POLICY "employees_update_policy" ON public.employees
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "kp_cards_select_policy" ON public.kp_cards;
CREATE POLICY "kp_cards_select_policy" ON public.kp_cards
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "kp_cards_insert_policy" ON public.kp_cards;
CREATE POLICY "kp_cards_insert_policy" ON public.kp_cards
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[])
    AND lifecycle_status = 'current'
  );

DROP POLICY IF EXISTS "kp_cards_update_policy" ON public.kp_cards;
CREATE POLICY "kp_cards_update_policy" ON public.kp_cards
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

-- 4. Perbarui trigger handle_new_auth_user agar menyimpan username & langsung mengaktifkan akun
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_role public.user_role;
BEGIN
  v_username := lower(COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'username'), ''),
    split_part(NEW.email, '@', 1)
  ));

  v_role := CASE
    WHEN NEW.raw_user_meta_data->>'role' IN ('admin', 'supervisor', 'system_admin')
      THEN (NEW.raw_user_meta_data->>'role')::public.user_role
    ELSE 'admin'::public.user_role
  END;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  INSERT INTO public.profiles (id, full_name, username, email, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), v_username),
    v_username,
    NEW.email,
    v_role,
    true
  )
  ON CONFLICT (id) DO UPDATE
    SET username = COALESCE(public.profiles.username, EXCLUDED.username),
        role = CASE WHEN public.profiles.role = 'pending' THEN EXCLUDED.role ELSE public.profiles.role END,
        is_active = true;
  RETURN NEW;
END;
$$;

-- 5. Fungsi RPC untuk mengaktifkan profil pengguna yang sedang login secara otomatis
CREATE OR REPLACE FUNCTION public.activate_my_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET role = CASE WHEN role = 'pending' THEN 'admin'::public.user_role ELSE role END,
      is_active = true,
      username = COALESCE(username, lower(split_part(email, '@', 1))),
      updated_at = now()
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

GRANT EXECUTE ON FUNCTION public.activate_my_profile() TO authenticated;

-- 6. Perbarui RPC admin_update_user_access agar Admin KP & System Admin dapat mengelola akun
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
  IF NOT public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Admin yang dapat mengubah role atau status akun.';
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

GRANT EXECUTE ON FUNCTION public.admin_update_user_access(UUID, public.user_role, BOOLEAN) TO authenticated;

-- 7. Fungsi RPC untuk mengubah detail profil (nama lengkap, username, role, status)
CREATE OR REPLACE FUNCTION public.admin_manage_user_profile(
  p_target_user_id UUID,
  p_full_name TEXT,
  p_username TEXT,
  p_new_role public.user_role DEFAULT 'admin',
  p_is_active BOOLEAN DEFAULT true
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated public.profiles;
  v_clean_username TEXT := lower(trim(COALESCE(p_username, '')));
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]) AND p_target_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET full_name = COALESCE(NULLIF(trim(p_full_name), ''), full_name),
      username = CASE WHEN v_clean_username <> '' THEN v_clean_username ELSE username END,
      role = COALESCE(p_new_role, role),
      is_active = COALESCE(p_is_active, is_active),
      updated_at = now()
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pengguna tidak ditemukan.';
  END IF;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_manage_user_profile(UUID, TEXT, TEXT, public.user_role, BOOLEAN) TO authenticated;

-- 8. Fungsi RPC untuk menghapus akun pengguna
CREATE OR REPLACE FUNCTION public.admin_delete_user_profile(
  p_target_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Admin yang dapat menghapus akun.';
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Anda tidak dapat menghapus akun yang sedang Anda gunakan login saat ini.';
  END IF;

  DELETE FROM public.profiles WHERE id = p_target_user_id;
  DELETE FROM auth.users WHERE id = p_target_user_id;

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_user_profile(UUID) TO authenticated;

-- 9. Fungsi RPC untuk mencari email internal berdasarkan Username saat Login
CREATE OR REPLACE FUNCTION public.resolve_email_by_username(p_username TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := lower(trim(COALESCE(p_username, '')));
  v_email TEXT;
BEGIN
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  SELECT email INTO v_email
  FROM public.profiles
  WHERE lower(trim(COALESCE(username, ''))) = v_clean
     OR lower(split_part(email, '@', 1)) = v_clean
     OR lower(trim(full_name)) = v_clean
  LIMIT 1;

  RETURN v_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_email_by_username(TEXT) TO anon, authenticated;

-- 10. Fungsi RPC untuk Reset Password langsung berdasarkan Username
CREATE OR REPLACE FUNCTION public.reset_password_by_username(
  p_username TEXT,
  p_new_password TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_clean TEXT := lower(trim(COALESCE(p_username, '')));
  v_user_id UUID;
  v_email TEXT;
BEGIN
  IF char_length(COALESCE(p_new_password, '')) < 6 THEN
    RAISE EXCEPTION 'Kata sandi baru minimal 6 karakter.';
  END IF;

  SELECT id, email INTO v_user_id, v_email
  FROM public.profiles
  WHERE lower(trim(COALESCE(username, ''))) = v_clean
     OR lower(split_part(email, '@', 1)) = v_clean
     OR lower(trim(full_name)) = v_clean
     OR lower(trim(email)) = v_clean
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Username "%" tidak ditemukan.', p_username;
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      updated_at = now()
  WHERE id = v_user_id;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles
  SET is_active = true,
      role = CASE WHEN role = 'pending' THEN 'admin'::public.user_role ELSE role END,
      updated_at = now()
  WHERE id = v_user_id;

  RETURN v_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_password_by_username(TEXT, TEXT) TO anon, authenticated;
