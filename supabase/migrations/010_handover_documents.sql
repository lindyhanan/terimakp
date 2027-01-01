-- =============================================================================
-- SERAH TERIMA KP — MIGRASI 010: SERAH TERIMA BERBAGAI DOKUMEN (BADGE / SWP / LOP / KP)
-- Cakupan:
--   1. Tambah kolom dokumen, tanggal exp, dan No. BMS pada public.handover_items
--   2. Penyerahan item hanya menandai KP sudah diambil jika dokumen berisi KP
--   3. Perbarui RPC complete_handover agar menerima rincian dokumen per karyawan
-- =============================================================================

ALTER TABLE public.handover_items
  ADD COLUMN IF NOT EXISTS documents TEXT[] NOT NULL DEFAULT ARRAY['KP']::TEXT[],
  ADD COLUMN IF NOT EXISTS includes_kp BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS document_expired_at DATE,
  ADD COLUMN IF NOT EXISTS badge_number TEXT;

-- Satu kartu KP hanya boleh punya satu penyerahan KP yang efektif.
-- Penyerahan dokumen lain (Badge/SWP/LOP) tidak mengunci kartu KP.
DROP INDEX IF EXISTS public.uq_handover_items_one_effective_per_card;
CREATE UNIQUE INDEX IF NOT EXISTS uq_handover_items_one_effective_per_card
  ON public.handover_items(kp_card_id)
  WHERE is_effective = true AND includes_kp = true;

DROP FUNCTION IF EXISTS public.complete_handover(UUID, UUID[], TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.complete_handover(
  p_client_request_id UUID,
  p_kp_card_ids UUID[],
  p_recipient_name TEXT,
  p_recipient_identifier TEXT,
  p_signature_path TEXT,
  p_notes TEXT,
  p_items JSONB DEFAULT '[]'::jsonb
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
  v_has_items BOOLEAN := (
    p_items IS NOT NULL
    AND jsonb_typeof(p_items) = 'array'
    AND jsonb_array_length(p_items) > 0
  );
  v_item JSONB;
  v_card_id UUID;
  v_docs TEXT[];
  v_includes_kp BOOLEAN;
  v_expired DATE;
  v_badge TEXT;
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
    RAISE EXCEPTION 'Nama bus driver penerima wajib diisi.';
  END IF;

  IF char_length(trim(coalesce(p_recipient_identifier, ''))) < 16 THEN
    RAISE EXCEPTION 'Nomor KTP (NIK) penerima wajib diisi sebagai identitas wajib.';
  END IF;

  IF char_length(trim(coalesce(p_signature_path, ''))) < 5 THEN
    RAISE EXCEPTION 'Bukti foto penyerahan wajib tersedia.';
  END IF;

  IF NOT v_has_items THEN
    SELECT ARRAY(SELECT DISTINCT unnest(p_kp_card_ids)) INTO v_unique_ids;
    IF array_length(v_unique_ids, 1) IS NULL OR array_length(v_unique_ids, 1) = 0 THEN
      RAISE EXCEPTION 'Pilih minimal satu karyawan dari Daftar KP untuk diserahkan dokumennya.';
    END IF;
  END IF;

  -- Validasi seluruh item sebelum menyimpan apa pun (All-or-Nothing)
  IF v_has_items THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
      v_card_id := NULLIF(trim(coalesce(v_item->>'kp_card_id', '')), '')::uuid;
      IF v_card_id IS NULL THEN
        RAISE EXCEPTION 'Setiap dokumen yang diserahkan wajib terhubung ke data KP karyawan.';
      END IF;

      SELECT COALESCE(array_agg(upper(trim(doc))), ARRAY[]::TEXT[])
        INTO v_docs
      FROM jsonb_array_elements_text(
        CASE
          WHEN jsonb_typeof(v_item->'documents') = 'array'
            THEN v_item->'documents'
          ELSE '["KP"]'::jsonb
        END
      ) AS doc
      WHERE trim(doc) <> '';

      IF array_length(v_docs, 1) IS NULL THEN
        v_docs := ARRAY['KP'];
      END IF;

      v_includes_kp := 'KP' = ANY(v_docs);
      v_expired := NULLIF(trim(coalesce(v_item->>'document_expired_at', '')), '')::date;
      v_badge := NULLIF(trim(coalesce(v_item->>'badge_number', '')), '');

      SELECT kp.*, emp.full_name AS emp_name
        INTO v_card
      FROM public.kp_cards kp
      JOIN public.employees emp ON emp.id = kp.employee_id
      WHERE kp.id = v_card_id
      FOR UPDATE OF kp;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Data KP karyawan tidak ditemukan.';
      END IF;

      IF v_card.lifecycle_status <> 'current' THEN
        RAISE EXCEPTION 'Kartu % (%) tidak berstatus aktif (current).', v_card.permit_number, v_card.emp_name;
      END IF;

      IF v_includes_kp THEN
        IF v_card.received_at IS NULL THEN
          RAISE EXCEPTION 'Kartu % (%) belum dinyatakan tersedia di administrasi.', v_card.permit_number, v_card.emp_name;
        END IF;

        IF v_card.expired_at < v_today_wib THEN
          RAISE EXCEPTION 'Kartu % milik % telah EXPIRED (%). Kartu expired wajib ditahan sesuai kebijakan keselamatan.',
            v_card.permit_number, v_card.emp_name, v_card.expired_at;
        END IF;

        IF EXISTS (
          SELECT 1 FROM public.handover_items hi
          WHERE hi.kp_card_id = v_card.id
            AND hi.is_effective = true
            AND hi.includes_kp = true
        ) THEN
          RAISE EXCEPTION 'Kartu % milik % sudah diserahkan pada transaksi lain.',
            v_card.permit_number, v_card.emp_name;
        END IF;
      END IF;
    END LOOP;
  ELSE
    -- Jalur lama: semua kartu yang dipilih dianggap penyerahan KP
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
        WHERE hi.kp_card_id = v_card.id
          AND hi.is_effective = true
          AND hi.includes_kp = true
      ) THEN
        RAISE EXCEPTION 'Kartu % milik % sudah diserahkan pada transaksi lain.',
          v_card.permit_number, v_card.emp_name;
      END IF;
    END LOOP;
  END IF;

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

  IF v_has_items THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
      v_card_id := NULLIF(trim(coalesce(v_item->>'kp_card_id', '')), '')::uuid;

      SELECT COALESCE(array_agg(upper(trim(doc))), ARRAY[]::TEXT[])
        INTO v_docs
      FROM jsonb_array_elements_text(
        CASE
          WHEN jsonb_typeof(v_item->'documents') = 'array'
            THEN v_item->'documents'
          ELSE '["KP"]'::jsonb
        END
      ) AS doc
      WHERE trim(doc) <> '';

      IF array_length(v_docs, 1) IS NULL THEN
        v_docs := ARRAY['KP'];
      END IF;

      v_includes_kp := 'KP' = ANY(v_docs);
      v_expired := NULLIF(trim(coalesce(v_item->>'document_expired_at', '')), '')::date;
      v_badge := NULLIF(trim(coalesce(v_item->>'badge_number', '')), '');

      IF v_expired IS NULL THEN
        SELECT expired_at INTO v_expired FROM public.kp_cards WHERE id = v_card_id;
      END IF;

      INSERT INTO public.handover_items (
        handover_id,
        kp_card_id,
        is_effective,
        documents,
        includes_kp,
        document_expired_at,
        badge_number
      )
      VALUES (
        v_tx.id,
        v_card_id,
        true,
        v_docs,
        v_includes_kp,
        v_expired,
        v_badge
      );
    END LOOP;
  ELSE
    INSERT INTO public.handover_items (
      handover_id,
      kp_card_id,
      is_effective,
      documents,
      includes_kp,
      document_expired_at
    )
    SELECT v_tx.id, kp.id, true, ARRAY['KP']::TEXT[], true, kp.expired_at
    FROM public.kp_cards kp
    WHERE kp.id = ANY(v_unique_ids);
  END IF;

  -- Selesaikan notifikasi keterlambatan penjemputan hanya untuk KP yang diserahkan
  UPDATE public.notifications n
  SET resolved_at = now()
  WHERE n.notification_type = 'pickup_overdue'
    AND n.resolved_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.handover_items hi
      WHERE hi.handover_id = v_tx.id
        AND hi.kp_card_id = n.kp_card_id
        AND hi.is_effective = true
        AND hi.includes_kp = true
    );

  RETURN v_tx;
END;
$$;
