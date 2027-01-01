-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 011: BUKU SERAH TERIMA DOKUMEN (BADGE / SWP / LOP / KP)
-- Cakupan:
--   1. Tambah kolom pickup_date dan book_entries pada public.handover_transactions
--   2. Tambah fungsi RPC public.save_handover_book sesuai pemanggilan frontend
-- =============================================================================

ALTER TABLE public.handover_transactions
  ADD COLUMN IF NOT EXISTS pickup_date DATE,
  ADD COLUMN IF NOT EXISTS book_entries JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.save_handover_book(
  p_client_request_id UUID,
  p_entries JSONB,
  p_pickup_date DATE,
  p_recipient_name TEXT,
  p_recipient_identifier TEXT,
  p_signature_path TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_tx public.handover_transactions;
  v_tx public.handover_transactions;
  v_entry JSONB;
  v_card_id UUID;
  v_card RECORD;
  v_today_wib DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_kp_card_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Anda tidak memiliki kewenangan mencatat serah terima dokumen.';
  END IF;

  SELECT * INTO v_existing_tx
  FROM public.handover_transactions
  WHERE client_request_id = p_client_request_id;

  IF FOUND THEN
    RETURN to_jsonb(v_existing_tx) || jsonb_build_object('photo_path', v_existing_tx.signature_storage_path);
  END IF;

  IF char_length(trim(coalesce(p_recipient_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Nama bus driver wajib diisi.';
  END IF;

  IF p_pickup_date IS NULL OR p_pickup_date > v_today_wib THEN
    RAISE EXCEPTION 'Tanggal pengambilan tidak valid.';
  END IF;

  IF char_length(trim(coalesce(p_signature_path, ''))) < 5 THEN
    RAISE EXCEPTION 'Foto bus driver wajib dilampirkan.';
  END IF;

  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' OR jsonb_array_length(p_entries) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu karyawan dan dokumen yang diambil.';
  END IF;

  -- Validasi setiap kartu KP bila item menyertakan KP
  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries)
  LOOP
    IF COALESCE((v_entry->>'includes_kp')::boolean, false) THEN
      v_card_id := NULLIF(v_entry->>'kp_card_id', '')::uuid;
      IF v_card_id IS NULL THEN
        RAISE EXCEPTION 'Kartu KP belum tersedia untuk %.', COALESCE(v_entry->>'employee_name', 'karyawan');
      END IF;

      SELECT kp.*, emp.full_name AS emp_name
      INTO v_card
      FROM public.kp_cards kp
      JOIN public.employees emp ON emp.id = kp.employee_id
      WHERE kp.id = v_card_id
      FOR UPDATE OF kp;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Kartu KP untuk % tidak ditemukan.', COALESCE(v_entry->>'employee_name', 'karyawan');
      END IF;

      IF v_card.lifecycle_status <> 'current' THEN
        RAISE EXCEPTION 'Kartu % (%) tidak berstatus aktif.', v_card.permit_number, v_card.emp_name;
      END IF;

      IF v_card.expired_at < v_today_wib THEN
        RAISE EXCEPTION 'Kartu % milik % telah EXPIRED (%). Kartu expired wajib ditahan.',
          v_card.permit_number, v_card.emp_name, v_card.expired_at;
      END IF;

      IF EXISTS (
        SELECT 1 FROM public.handover_items hi
        WHERE hi.kp_card_id = v_card.id
          AND hi.is_effective = true
      ) THEN
        RAISE EXCEPTION 'Kartu % milik % sudah diserahkan sebelumnya.',
          v_card.permit_number, v_card.emp_name;
      END IF;

      v_kp_card_ids := array_append(v_kp_card_ids, v_card.id);
    END IF;
  END LOOP;

  INSERT INTO public.handover_transactions (
    client_request_id,
    pickup_date,
    book_entries,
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
    p_pickup_date,
    p_entries,
    trim(p_recipient_name),
    NULLIF(trim(coalesce(p_recipient_identifier, '')), ''),
    auth.uid(),
    now(),
    p_signature_path,
    NULLIF(trim(coalesce(p_notes, '')), ''),
    'completed'
  )
  RETURNING * INTO v_tx;

  IF array_length(v_kp_card_ids, 1) IS NOT NULL AND array_length(v_kp_card_ids, 1) > 0 THEN
    INSERT INTO public.handover_items (handover_id, kp_card_id, is_effective)
    SELECT v_tx.id, DISTINCT_ID, true
    FROM (SELECT DISTINCT unnest(v_kp_card_ids) AS DISTINCT_ID) sub;

    UPDATE public.notifications
    SET resolved_at = now()
    WHERE kp_card_id = ANY(v_kp_card_ids)
      AND notification_type = 'pickup_overdue'
      AND resolved_at IS NULL;
  END IF;

  RETURN to_jsonb(v_tx) || jsonb_build_object('photo_path', v_tx.signature_storage_path);
END;
$$;
