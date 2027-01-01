-- =============================================================================
-- SERAH TERIMA KP — Sistem Informasi Serah Terima Kartu Pengemudi PHR
-- Migration 002: Operational Enhancement (PRD 2)
-- Cakupan:
--   1. handover_transactions & handover_items (Partial Unique Index anti double-handover)
--   2. kp_renewal_cases & kp_renewal_updates (Tindak lanjut & riwayat perpanjangan)
--   3. notifications (Sistem notifikasi otomatis dengan deduplication_key & resolved_at)
--   4. View v_kp_cards_enriched (Perhitungan real-time status masa berlaku & penjemputan WIB)
--   5. Fungsi RPC Atomik: complete_handover, cancel_handover, issue_replacement_card
--   6. Private Storage Bucket: handover-signatures
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ENUM TYPES TAMBAHAN
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.handover_status AS ENUM ('draft', 'completed', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.renewal_status AS ENUM ('open', 'in_progress', 'waiting_replacement', 'completed', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_priority AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_type AS ENUM (
    'expiry_30', 'expiry_14', 'expiry_7', 'expiry_today', 'expired',
    'pickup_overdue', 'renewal_stale'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2. TABLE: handover_transactions (Header Transaksi Serah Terima KP)
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.handover_tx_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_handover_tx_number()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN 'STK/' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '/' || lpad(nextval('public.handover_tx_seq')::text, 4, '0');
END;
$$;

CREATE TABLE IF NOT EXISTS public.handover_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_number TEXT NOT NULL UNIQUE DEFAULT public.generate_handover_tx_number(),
  client_request_id UUID NOT NULL UNIQUE,
  recipient_name TEXT NOT NULL CHECK (char_length(trim(recipient_name)) >= 2),
  recipient_identifier TEXT,
  handed_over_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  handed_over_at TIMESTAMPTZ,
  signature_storage_path TEXT,
  notes TEXT,
  status public.handover_status NOT NULL DEFAULT 'draft',
  cancellation_reason TEXT,
  cancelled_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_handover_completed_requirements CHECK (
    status <> 'completed' OR (
      handed_over_at IS NOT NULL
      AND char_length(trim(coalesce(signature_storage_path, ''))) > 5
    )
  ),
  CONSTRAINT chk_handover_cancelled_requirements CHECK (
    status <> 'cancelled' OR (
      cancelled_at IS NOT NULL
      AND cancelled_by IS NOT NULL
      AND char_length(trim(coalesce(cancellation_reason, ''))) >= 5
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_handover_tx_status_date
  ON public.handover_transactions(status, handed_over_at DESC);

CREATE INDEX IF NOT EXISTS idx_handover_tx_recipient_trgm
  ON public.handover_transactions USING gin (recipient_name gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_handover_tx_updated_at ON public.handover_transactions;
CREATE TRIGGER trg_handover_tx_updated_at
  BEFORE UPDATE ON public.handover_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. TABLE: handover_items (Item Kartu dalam Transaksi Serah Terima)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.handover_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_id UUID NOT NULL REFERENCES public.handover_transactions(id) ON DELETE RESTRICT,
  kp_card_id UUID NOT NULL REFERENCES public.kp_cards(id) ON DELETE RESTRICT,
  is_effective BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_handover_item_per_tx UNIQUE (handover_id, kp_card_id)
);

-- KRITIS: Satu kartu fisik tidak boleh memiliki dua penyerahan aktif sekaligus
CREATE UNIQUE INDEX IF NOT EXISTS uq_handover_items_one_effective_per_card
  ON public.handover_items(kp_card_id)
  WHERE is_effective = true;

CREATE INDEX IF NOT EXISTS idx_handover_items_handover_id
  ON public.handover_items(handover_id);

-- -----------------------------------------------------------------------------
-- 4. TABLE: kp_renewal_cases & kp_renewal_updates (Perpanjangan & Penggantian KP)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kp_renewal_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kp_card_id UUID NOT NULL REFERENCES public.kp_cards(id) ON DELETE RESTRICT,
  status public.renewal_status NOT NULL DEFAULT 'open',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  replacement_card_id UUID REFERENCES public.kp_cards(id) ON DELETE RESTRICT,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_renewal_one_active_per_card
  ON public.kp_renewal_cases(kp_card_id)
  WHERE status IN ('open', 'in_progress', 'waiting_replacement');

DROP TRIGGER IF EXISTS trg_renewal_cases_updated_at ON public.kp_renewal_cases;
CREATE TRIGGER trg_renewal_cases_updated_at
  BEFORE UPDATE ON public.kp_renewal_cases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.kp_renewal_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  renewal_case_id UUID NOT NULL REFERENCES public.kp_renewal_cases(id) ON DELETE RESTRICT,
  from_status public.renewal_status,
  to_status public.renewal_status NOT NULL,
  note TEXT NOT NULL CHECK (char_length(trim(note)) >= 3),
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 5. TABLE: notifications (Pemberitahuan Otomatis)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kp_card_id UUID REFERENCES public.kp_cards(id) ON DELETE RESTRICT,
  notification_type public.notification_type NOT NULL,
  priority public.notification_priority NOT NULL DEFAULT 'medium',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  deduplication_key TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_notifications_user_dedup UNIQUE (user_id, deduplication_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications(user_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. VIEW: v_kp_cards_enriched (Single Source of Truth Status Real-time WIB)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_kp_cards_enriched
WITH (security_invoker = true)
AS
SELECT
  kp.id,
  kp.card_code,
  kp.employee_id,
  emp.full_name AS employee_name,
  emp.employee_number,
  kp.rig_id,
  r.rig_code,
  r.rig_name,
  kp.permit_number,
  kp.issued_at,
  kp.expired_at,
  kp.received_at,
  kp.previous_card_id,
  kp.lifecycle_status,
  kp.notes,
  kp.created_by,
  kp.created_at,
  kp.updated_at,
  -- Sisa hari dihitung dinamis terhadap tanggal hari ini di Asia/Jakarta
  (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) AS days_remaining,
  CASE
    WHEN (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) < 0 THEN 'expired'
    WHEN (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) = 0 THEN 'last_day'
    WHEN (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) <= 7 THEN 'urgent'
    WHEN (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) <= 14 THEN 'warning'
    WHEN (kp.expired_at - (now() AT TIME ZONE 'Asia/Jakarta')::date) <= 30 THEN 'notice'
    ELSE 'active'
  END AS expiry_status,
  -- Status Penjemputan diturunkan dari handover_items yang efektif
  CASE
    WHEN hi.id IS NOT NULL THEN 'picked_up'
    WHEN kp.received_at IS NULL THEN 'not_received_yet'
    ELSE 'waiting_pickup'
  END AS pickup_status,
  ht.id AS handover_id,
  ht.transaction_number,
  ht.recipient_name,
  ht.handed_over_at AS picked_up_at,
  -- Status Perpanjangan dari kp_renewal_cases terbaru
  rc.id AS renewal_case_id,
  COALESCE(rc.status::text, 'none') AS renewal_status
FROM public.kp_cards kp
JOIN public.employees emp ON emp.id = kp.employee_id
JOIN public.rigs r ON r.id = kp.rig_id
LEFT JOIN public.handover_items hi
  ON hi.kp_card_id = kp.id AND hi.is_effective = true
LEFT JOIN public.handover_transactions ht
  ON ht.id = hi.handover_id AND ht.status = 'completed'
LEFT JOIN LATERAL (
  SELECT id, status
  FROM public.kp_renewal_cases
  WHERE kp_card_id = kp.id
  ORDER BY created_at DESC
  LIMIT 1
) rc ON true;

-- -----------------------------------------------------------------------------
-- 7. FUNGSI RPC ATOMIK: complete_handover (Individu & Massal)
-- -----------------------------------------------------------------------------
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

  -- Idempotency check (cegah double-click / retry menghasilkan transaksi ganda)
  SELECT * INTO v_existing_tx
  FROM public.handover_transactions
  WHERE client_request_id = p_client_request_id;

  IF FOUND THEN
    RETURN v_existing_tx;
  END IF;

  IF char_length(trim(coalesce(p_recipient_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Nama bus driver penerima wajib diisi.';
  END IF;

  IF char_length(trim(coalesce(p_signature_path, ''))) < 5 THEN
    RAISE EXCEPTION 'Bukti tanda tangan digital penerima wajib tersedia.';
  END IF;

  -- Hilangkan duplikasi ID kartu dalam array input
  SELECT ARRAY(SELECT DISTINCT unnest(p_kp_card_ids)) INTO v_unique_ids;

  IF array_length(v_unique_ids, 1) IS NULL OR array_length(v_unique_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu Kartu Pengemudi untuk diserahkan.';
  END IF;

  -- Kunci dan validasi setiap kartu yang dipilih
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

  -- Simpan header transaksi selesai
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
    NULLIF(trim(coalesce(p_recipient_identifier, '')), ''),
    auth.uid(),
    now(),
    p_signature_path,
    NULLIF(trim(coalesce(p_notes, '')), ''),
    'completed'
  )
  RETURNING * INTO v_tx;

  -- Simpan seluruh item kartu sebagai penyerahan efektif
  INSERT INTO public.handover_items (handover_id, kp_card_id, is_effective)
  SELECT v_tx.id, unnest(v_unique_ids), true;

  -- Selesaikan (resolve) notifikasi keterlambatan penjemputan untuk kartu yang baru diserahkan
  UPDATE public.notifications
  SET resolved_at = now()
  WHERE kp_card_id = ANY(v_unique_ids)
    AND notification_type = 'pickup_overdue'
    AND resolved_at IS NULL;

  RETURN v_tx;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. FUNGSI RPC ATOMIK: cancel_handover (Pembatalan Tercatat dengan Alasan)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_handover(
  p_handover_id UUID,
  p_reason TEXT
)
RETURNS public.handover_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.handover_transactions;
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak untuk membatalkan transaksi.';
  END IF;

  IF char_length(trim(coalesce(p_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'Alasan pembatalan wajib diisi minimal 5 karakter.';
  END IF;

  UPDATE public.handover_transactions
  SET status = 'cancelled',
      cancellation_reason = trim(p_reason),
      cancelled_by = auth.uid(),
      cancelled_at = now(),
      updated_at = now()
  WHERE id = p_handover_id
    AND status = 'completed'
  RETURNING * INTO v_tx;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan atau sudah dibatalkan.';
  END IF;

  -- Nonaktifkan efektivitas item agar kartu kembali ke antrean Menunggu Penjemputan
  -- tanpa menghapus riwayat transaksi yang dibatalkan
  UPDATE public.handover_items
  SET is_effective = false
  WHERE handover_id = p_handover_id;

  RETURN v_tx;
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. FUNGSI RPC ATOMIK: issue_replacement_card (Perpanjangan & Penggantian KP)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_replacement_card(
  p_old_card_id UUID,
  p_permit_number TEXT,
  p_issued_at DATE,
  p_expired_at DATE,
  p_received_at TIMESTAMPTZ,
  p_notes TEXT
)
RETURNS public.kp_cards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.kp_cards;
  v_new public.kp_cards;
BEGIN
  IF NOT public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak untuk menerbitkan kartu pengganti.';
  END IF;

  SELECT * INTO v_old
  FROM public.kp_cards
  WHERE id = p_old_card_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kartu lama tidak ditemukan.';
  END IF;

  IF v_old.lifecycle_status <> 'current' THEN
    RAISE EXCEPTION 'Hanya kartu berstatus aktif (current) yang dapat digantikan.';
  END IF;

  -- 1. Tandai kartu lama sebagai replaced (histori dan tanggal expired lama tetap utuh)
  UPDATE public.kp_cards
  SET lifecycle_status = 'replaced',
      replaced_at = now(),
      updated_at = now()
  WHERE id = p_old_card_id;

  -- 2. Buat record penerbitan kartu baru yang terhubung ke kartu lama via previous_card_id
  INSERT INTO public.kp_cards (
    employee_id,
    rig_id,
    permit_number,
    issued_at,
    expired_at,
    received_at,
    previous_card_id,
    lifecycle_status,
    notes,
    created_by
  )
  VALUES (
    v_old.employee_id,
    v_old.rig_id,
    trim(p_permit_number),
    p_issued_at,
    p_expired_at,
    COALESCE(p_received_at, now()),
    v_old.id,
    'current',
    p_notes,
    auth.uid()
  )
  RETURNING * INTO v_new;

  -- 3. Tutup kasus perpanjangan aktif jika ada
  UPDATE public.kp_renewal_cases
  SET status = 'completed',
      completed_at = now(),
      replacement_card_id = v_new.id,
      updated_at = now()
  WHERE kp_card_id = v_old.id
    AND status IN ('open', 'in_progress', 'waiting_replacement');

  -- 4. Tandai notifikasi kartu lama telah selesai (resolved)
  UPDATE public.notifications
  SET resolved_at = now()
  WHERE kp_card_id = v_old.id
    AND resolved_at IS NULL;

  RETURN v_new;
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. RLS POLICIES UNTUK TABEL BARU & PRIVATE STORAGE
-- -----------------------------------------------------------------------------
ALTER TABLE public.handover_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handover_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kp_renewal_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kp_renewal_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "handover_tx_select_policy" ON public.handover_transactions
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "handover_items_select_policy" ON public.handover_items
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "renewal_cases_select_policy" ON public.kp_renewal_cases
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "renewal_cases_write_policy" ON public.kp_renewal_cases
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]));

CREATE POLICY "renewal_updates_select_policy" ON public.kp_renewal_updates
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[]));

CREATE POLICY "renewal_updates_insert_policy" ON public.kp_renewal_updates
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[]));

CREATE POLICY "notifications_select_own_policy" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "notifications_update_own_policy" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Bucket Private Storage untuk Tanda Tangan Penerima
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('handover-signatures', 'handover-signatures', false, 524288, ARRAY['image/png'])
ON CONFLICT (id) DO NOTHING;
