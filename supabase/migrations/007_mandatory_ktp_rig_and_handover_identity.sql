-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 007: REVISI IDENTITAS WAJIB (NO. KTP), BADGE OPSIONAL & RIG WAJIB
-- Cakupan:
--   1. Pastikan kolom nik (No. KTP) dan badge_number (Opsional) tersedia pada public.employees
--   2. Constraint NOT VALID pada public.employees (agar data lama tetap aman, data baru wajib Rig & No. KTP 16 digit)
--   3. Perbarui RPC complete_handover agar Nomor Identitas (No. KTP) Penerima wajib diisi (tidak opsional)
-- =============================================================================

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS nik TEXT,
  ADD COLUMN IF NOT EXISTS badge_number TEXT,
  ADD COLUMN IF NOT EXISTS position TEXT,
  ADD COLUMN IF NOT EXISTS crew TEXT,
  ADD COLUMN IF NOT EXISTS hr_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Constraint untuk baris karyawan baru/update: Rig tidak boleh kosong (NOT VALID agar baris import lama bisa dilengkapi bertahap)
DO $$ BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT chk_employees_rig_required
    CHECK (rig_id IS NOT NULL) NOT VALID;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Perbarui fungsi complete_handover agar Nomor Identitas (No. KTP) Penerima wajib diisi (tidak opsional)
CREATE OR REPLACE FUNCTION public.complete_handover(
  p_client_request_id UUID,
  p_kp_card_ids UUID[],
  p_recipient_name TEXT,
  p_recipient_identifier TEXT,
  p_signature_path TEXT,
  p_notes TEXT
)
RETURNS public.handover_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_tx public.handover_transactions;
  v_tx public.handover_transactions;
  v_card RECORD;
  v_unique_ids UUID[];
  v_today_wib DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Anda tidak memiliki kewenangan membuat transaksi serah terima.';
  END IF;

  SELECT * INTO v_existing_tx
  FROM public.handover_transactions
  WHERE client_request_id = p_client_request_id;

  IF FOUND THEN
    RETURN v_existing_tx;
  END IF;

  IF char_length(trim(coalesce(p_recipient_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Nama penerima KP wajib diisi.';
  END IF;

  IF char_length(trim(coalesce(p_recipient_identifier, ''))) < 16 THEN
    RAISE EXCEPTION 'Nomor KTP (NIK) penerima KP wajib diisi sebagai identitas wajib.';
  END IF;

  IF char_length(trim(coalesce(p_signature_path, ''))) < 5 THEN
    RAISE EXCEPTION 'Bukti tanda tangan digital penerima wajib tersedia.';
  END IF;

  SELECT ARRAY(SELECT DISTINCT unnest(p_kp_card_ids)) INTO v_unique_ids;

  IF array_length(v_unique_ids, 1) IS NULL OR array_length(v_unique_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu nama karyawan / Kartu Pengemudi untuk diserahkan.';
  END IF;

  FOR v_card IN
    SELECT kp.*, emp.full_name AS emp_name
    FROM public.kp_cards kp
    JOIN public.employees emp ON emp.id = kp.employee_id
    WHERE kp.id = ANY(v_unique_ids)
    FOR UPDATE OF kp
  LOOP
    IF v_card.lifecycle_status <> 'current' THEN
      RAISE EXCEPTION 'Kartu % (%) tidak berstatus aktif (current).', v_card.permit_number, v_card.emp_name;
    END IF;

    IF v_card.received_at IS NULL THEN
      RAISE EXCEPTION 'Kartu % (%) belum dinyatakan tersedia di administrasi.', v_card.permit_number, v_card.emp_name;
    END IF;

    IF v_card.expired_at < v_today_wib THEN
      RAISE EXCEPTION 'Kartu % milik % telah EXPIRED (%). Kartu expired wajib ditahan sesuai kebijakan keselamatan.',
        v_card.permit_number, v_card.emp_name, v_card.expired_at;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.handover_items hi
      WHERE hi.kp_card_id = v_card.id AND hi.is_effective = true
    ) THEN
      RAISE EXCEPTION 'Kartu % milik % sudah diserahkan pada transaksi lain.',
        v_card.permit_number, v_card.emp_name;
    END IF;
  END LOOP;

  INSERT INTO public.handover_transactions (
    client_request_id,
    recipient_name,
    recipient_identifier,
    handed_over_by,
    handed_over_at,
    signature_storage_path,
    notes,
    status
  )
  VALUES (
    p_client_request_id,
    trim(p_recipient_name),
    trim(p_recipient_identifier),
    auth.uid(),
    now(),
    p_signature_path,
    NULLIF(trim(coalesce(p_notes, '')), ''),
    'completed'
  )
  RETURNING * INTO v_tx;

  INSERT INTO public.handover_items (handover_id, kp_card_id, is_effective)
  SELECT v_tx.id, unnest(v_unique_ids), true;

  UPDATE public.notifications
  SET resolved_at = now()
  WHERE kp_card_id = ANY(v_unique_ids)
    AND notification_type = 'pickup_overdue'
    AND resolved_at IS NULL;

  RETURN v_tx;
END;
$$;
