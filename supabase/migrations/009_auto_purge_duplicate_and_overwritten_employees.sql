-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 009: PEMBERSIHAN OTOMATIS & HAPUS FISIK DUPLIKAT KARYAWAN
-- Cakupan:
--   1. Memastikan kebijakan RLS INSERT / UPDATE / DELETE pada public.employees dan
--      UPDATE pada public.kp_cards mengizinkan Admin & System Administrator.
--   2. RPC reassign_and_delete_employees(p_keep_id, p_delete_ids):
--      Memindahkan riwayat KP ke record terbaru yang dipertahankan (sambil menjaga
--      aturan maksimal 1 kartu current per karyawan), lalu menghapus fisik record
--      karyawan duplikat / tertimpa dari tabel public.employees.
--   3. RPC cleanup_duplicate_employees():
--      Mendeteksi & menghapus langsung data duplikat serta baris nonaktif yatim
--      langsung di database.
-- =============================================================================

-- 1. Pastikan RLS employees & kp_cards mendukung pembersihan dan sinkronisasi oleh Admin / System Admin
DROP POLICY IF EXISTS "employees_insert_policy" ON public.employees;
CREATE POLICY "employees_insert_policy" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "employees_update_policy" ON public.employees;
CREATE POLICY "employees_update_policy" ON public.employees
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "employees_delete_policy" ON public.employees;
CREATE POLICY "employees_delete_policy" ON public.employees
  FOR DELETE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]));

DROP POLICY IF EXISTS "kp_cards_update_policy" ON public.kp_cards;
CREATE POLICY "kp_cards_update_policy" ON public.kp_cards
  FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

-- 2. RPC Atomik: Pindahkan relasi KP (jika ada) lalu hapus fisik baris duplikat/tertimpa
CREATE OR REPLACE FUNCTION public.reassign_and_delete_employees(
  p_keep_id UUID DEFAULT NULL,
  p_delete_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_delete_ids UUID[];
  v_keep_exists BOOLEAN := false;
  v_keep_has_current BOOLEAN := false;
  v_best_current_card_id UUID := NULL;
  v_reassigned_cards INTEGER := 0;
  v_deleted_count INTEGER := 0;
  v_skipped_count INTEGER := 0;
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Admin atau System Administrator yang dapat menghapus data karyawan.';
  END IF;

  SELECT COALESCE(ARRAY_AGG(DISTINCT d), ARRAY[]::UUID[])
  INTO v_delete_ids
  FROM unnest(COALESCE(p_delete_ids, ARRAY[]::UUID[])) AS d
  WHERE d IS NOT NULL
    AND (p_keep_id IS NULL OR d <> p_keep_id);

  IF array_length(v_delete_ids, 1) IS NULL OR array_length(v_delete_ids, 1) = 0 THEN
    RETURN jsonb_build_object(
      'deleted_count', 0,
      'reassigned_cards_count', 0,
      'skipped_with_cards_count', 0
    );
  END IF;

  IF p_keep_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.employees WHERE id = p_keep_id
    ) INTO v_keep_exists;

    IF NOT v_keep_exists THEN
      RAISE EXCEPTION 'Data karyawan utama yang dipertahankan tidak ditemukan.';
    END IF;

    -- Pastikan constraint uq_kp_cards_one_current_per_employee tetap terjaga sebelum pemindahan
    SELECT EXISTS (
      SELECT 1
      FROM public.kp_cards
      WHERE employee_id = p_keep_id
        AND lifecycle_status = 'current'
    ) INTO v_keep_has_current;

    IF v_keep_has_current THEN
      UPDATE public.kp_cards
      SET lifecycle_status = 'archived',
          archived_at = COALESCE(archived_at, now()),
          archive_reason = COALESCE(
            NULLIF(trim(archive_reason), ''),
            'Digabungkan otomatis karena data karyawan duplikat'
          )
      WHERE employee_id = ANY(v_delete_ids)
        AND lifecycle_status = 'current';
    ELSE
      SELECT kp.id
      INTO v_best_current_card_id
      FROM public.kp_cards kp
      WHERE kp.employee_id = ANY(v_delete_ids)
        AND kp.lifecycle_status = 'current'
      ORDER BY kp.updated_at DESC, kp.created_at DESC
      LIMIT 1;

      IF v_best_current_card_id IS NOT NULL THEN
        UPDATE public.kp_cards
        SET lifecycle_status = 'archived',
            archived_at = COALESCE(archived_at, now()),
            archive_reason = COALESCE(
              NULLIF(trim(archive_reason), ''),
              'Digabungkan otomatis karena data karyawan duplikat'
            )
        WHERE employee_id = ANY(v_delete_ids)
          AND lifecycle_status = 'current'
          AND id <> v_best_current_card_id;
      END IF;
    END IF;

    UPDATE public.kp_cards
    SET employee_id = p_keep_id,
        updated_at = now()
    WHERE employee_id = ANY(v_delete_ids);

    GET DIAGNOSTICS v_reassigned_cards = ROW_COUNT;

    DELETE FROM public.employees
    WHERE id = ANY(v_delete_ids);

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  ELSE
    DELETE FROM public.employees e
    WHERE e.id = ANY(v_delete_ids)
      AND NOT EXISTS (
        SELECT 1 FROM public.kp_cards kp WHERE kp.employee_id = e.id
      );

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

    SELECT count(*)::int
    INTO v_skipped_count
    FROM public.employees e
    WHERE e.id = ANY(v_delete_ids);
  END IF;

  RETURN jsonb_build_object(
    'deleted_count', v_deleted_count,
    'reassigned_cards_count', v_reassigned_cards,
    'skipped_with_cards_count', v_skipped_count
  );
END;
$$;

-- 3. RPC Pembersih Duplikat & Baris Nonaktif Yatim di Database
CREATE OR REPLACE FUNCTION public.cleanup_duplicate_employees()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_removed_orphans INTEGER := 0;
  v_removed_dups INTEGER := 0;
  v_reassigned_cards INTEGER := 0;
  v_grp RECORD;
  v_res JSONB;
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Admin atau System Administrator yang dapat membersihkan duplikat karyawan.';
  END IF;

  -- Langkah 1: Hapus fisik baris soft-delete lama (is_active = false dan tidak punya nomor identitas & kartu)
  DELETE FROM public.employees e
  WHERE e.is_active = false
    AND e.employee_number IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.kp_cards kp WHERE kp.employee_id = e.id
    );
  GET DIAGNOSTICS v_removed_orphans = ROW_COUNT;

  -- Langkah 2: Gabungkan & hapus fisik duplikat dengan nama persis sama dan tanpa NIK 16-digit yang berbeda
  FOR v_grp IN
    WITH normalized AS (
      SELECT
        e.id,
        upper(trim(regexp_replace(e.full_name, '\s+', ' ', 'g'))) AS norm_name,
        NULLIF(
          regexp_replace(
            coalesce(nullif(trim(e.nik), ''), nullif(trim(e.employee_number), ''), ''),
            '\D',
            '',
            'g'
          ),
          ''
        ) AS digits_nik,
        e.is_active,
        e.rig_id,
        e.updated_at,
        e.created_at,
        EXISTS (
          SELECT 1 FROM public.kp_cards kp
          WHERE kp.employee_id = e.id AND kp.lifecycle_status = 'current'
        ) AS has_current_card,
        EXISTS (
          SELECT 1 FROM public.kp_cards kp
          WHERE kp.employee_id = e.id
        ) AS has_any_card
      FROM public.employees e
    ),
    grouped AS (
      SELECT
        n.norm_name,
        (
          SELECT n2.id
          FROM normalized n2
          WHERE n2.norm_name = n.norm_name
          ORDER BY
            (coalesce(n2.digits_nik, '') ~ '^\d{16}$') DESC,
            n2.is_active DESC,
            (n2.rig_id IS NOT NULL) DESC,
            n2.has_current_card DESC,
            n2.has_any_card DESC,
            n2.updated_at DESC,
            n2.created_at DESC
          LIMIT 1
        ) AS keep_id,
        ARRAY_AGG(n.id) AS all_ids
      FROM normalized n
      GROUP BY n.norm_name
      HAVING count(*) > 1
         AND count(DISTINCT CASE WHEN coalesce(n.digits_nik, '') ~ '^\d{16}$' THEN n.digits_nik ELSE NULL END) <= 1
    )
    SELECT
      g.keep_id,
      ARRAY(
        SELECT x FROM unnest(g.all_ids) AS x WHERE x <> g.keep_id
      ) AS dup_ids
    FROM grouped g
  LOOP
    IF array_length(v_grp.dup_ids, 1) > 0 THEN
      v_res := public.reassign_and_delete_employees(v_grp.keep_id, v_grp.dup_ids);
      v_removed_dups := v_removed_dups + COALESCE((v_res->>'deleted_count')::int, 0);
      v_reassigned_cards := v_reassigned_cards + COALESCE((v_res->>'reassigned_cards_count')::int, 0);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'removed_duplicates', v_removed_dups,
    'removed_inactive_orphans', v_removed_orphans,
    'reassigned_cards', v_reassigned_cards
  );
END;
$$;
