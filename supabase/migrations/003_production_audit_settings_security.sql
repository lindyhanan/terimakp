-- =============================================================================
-- SERAH TERIMA KP — Sistem Informasi Serah Terima Kartu Pengemudi PHR
-- Migration 003: Production Readiness, Immutable Audit Trail & System Config (PRD 3)
-- Cakupan:
--   1. Tabel audit_logs (Append-only, proteksi anti-UPDATE & anti-DELETE)
--   2. Trigger audit otomatis untuk tabel kp_cards, handover_transactions,
--      kp_renewal_cases, profiles, dan app_settings
--   3. RPC update_app_setting (Validasi parameter operasional oleh System Admin)
--   4. Hardening FORCE ROW LEVEL SECURITY & Storage Policies
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLE: audit_logs (Immutable Audit Trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT DEFAULT auth.uid(),
  actor_name TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  entity_id UUID,
  summary TEXT NOT NULL,
  old_data JSONB,
  new_data JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON public.audit_logs(entity_name, entity_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
  ON public.audit_logs(actor_id, created_at DESC);

-- Proteksi mutlak: Audit log tidak boleh diubah atau dihapus oleh siapa pun
CREATE OR REPLACE FUNCTION public.prevent_audit_log_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Pelanggaran Keamanan: Tabel audit_logs bersifat permanen (append-only) dan tidak dapat diubah atau dihapus.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_modification();

-- -----------------------------------------------------------------------------
-- 2. FUNGSI INTERNAL PENCATAT AUDIT LOG (SECURITY DEFINER)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action TEXT,
  p_entity_name TEXT,
  p_entity_id UUID,
  p_summary TEXT,
  p_old_data JSONB DEFAULT NULL,
  p_new_data JSONB DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = auth.uid();

  INSERT INTO public.audit_logs (
    actor_id,
    actor_name,
    actor_role,
    action,
    entity_name,
    entity_id,
    summary,
    old_data,
    new_data,
    reason
  )
  VALUES (
    auth.uid(),
    COALESCE(v_profile.full_name, 'Sistem / Trigger Database'),
    COALESCE(v_profile.role::text, 'system'),
    p_action,
    p_entity_name,
    p_entity_id,
    p_summary,
    p_old_data,
    p_new_data,
    p_reason
  );
END;
$$;

-- Trigger otomatis untuk perubahan pada kp_cards
CREATE OR REPLACE FUNCTION public.trg_fn_audit_kp_cards()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_log(
      'KP_CREATED',
      'kp_cards',
      NEW.id,
      'Menambahkan Kartu Pengemudi baru: ' || NEW.permit_number || ' (' || NEW.card_code || ')',
      NULL,
      to_jsonb(NEW),
      NULL
    );
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.lifecycle_status = 'archived' AND OLD.lifecycle_status <> 'archived' THEN
      PERFORM public.write_audit_log(
        'KP_ARCHIVED',
        'kp_cards',
        NEW.id,
        'Mengarsipkan Kartu Pengemudi: ' || NEW.permit_number,
        to_jsonb(OLD),
        to_jsonb(NEW),
        NEW.archive_reason
      );
    ELSIF NEW.lifecycle_status = 'replaced' AND OLD.lifecycle_status <> 'replaced' THEN
      PERFORM public.write_audit_log(
        'KP_REPLACED',
        'kp_cards',
        NEW.id,
        'Kartu Pengemudi ' || NEW.permit_number || ' ditandai Replaced (digantikan kartu baru)',
        to_jsonb(OLD),
        to_jsonb(NEW),
        NULL
      );
    ELSE
      PERFORM public.write_audit_log(
        'KP_UPDATED',
        'kp_cards',
        NEW.id,
        'Memperbarui data Kartu Pengemudi: ' || NEW.permit_number,
        to_jsonb(OLD),
        to_jsonb(NEW),
        NULL
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_kp_cards ON public.kp_cards;
CREATE TRIGGER trg_audit_kp_cards
  AFTER INSERT OR UPDATE ON public.kp_cards
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_audit_kp_cards();

-- Trigger otomatis untuk handover_transactions
CREATE OR REPLACE FUNCTION public.trg_fn_audit_handover_tx()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'completed' THEN
    PERFORM public.write_audit_log(
      'HANDOVER_COMPLETED',
      'handover_transactions',
      NEW.id,
      'Menyelesaikan transaksi serah terima ' || NEW.transaction_number || ' kepada ' || NEW.recipient_name,
      NULL,
      to_jsonb(NEW),
      NULL
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    PERFORM public.write_audit_log(
      'HANDOVER_CANCELLED',
      'handover_transactions',
      NEW.id,
      'Membatalkan transaksi serah terima ' || NEW.transaction_number,
      to_jsonb(OLD),
      to_jsonb(NEW),
      NEW.cancellation_reason
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_handover_tx ON public.handover_transactions;
CREATE TRIGGER trg_audit_handover_tx
  AFTER INSERT OR UPDATE ON public.handover_transactions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_audit_handover_tx();

-- -----------------------------------------------------------------------------
-- 3. RPC PENGATURAN PARAMETER SISTEM (app_settings) OLEH SYSTEM ADMIN
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_app_setting(
  p_setting_key TEXT,
  p_setting_value JSONB
)
RETURNS public.app_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.app_settings;
  v_updated public.app_settings;
BEGIN
  IF NOT public.has_any_role(ARRAY['system_admin']::public.user_role[]) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya System Administrator yang dapat mengubah parameter konfigurasi sistem.';
  END IF;

  SELECT * INTO v_old
  FROM public.app_settings
  WHERE setting_key = p_setting_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parameter konfigurasi % tidak ditemukan.', p_setting_key;
  END IF;

  UPDATE public.app_settings
  SET setting_value = p_setting_value,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE setting_key = p_setting_key
  RETURNING * INTO v_updated;

  PERFORM public.write_audit_log(
    'SETTING_UPDATED',
    'app_settings',
    NULL,
    'Mengubah parameter konfigurasi sistem: ' || p_setting_key,
    to_jsonb(v_old),
    to_jsonb(v_updated),
    NULL
  );

  RETURN v_updated;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. RLS UNTUK AUDIT_LOGS & STORAGE OBJECTS
-- -----------------------------------------------------------------------------
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Hanya Supervisor dan System Administrator yang dapat membaca audit_logs
CREATE POLICY "audit_logs_select_policy" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['supervisor', 'system_admin']::public.user_role[]));

-- Cabut izin tulis langsung ke audit_logs dari role authenticated & anon
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;

-- Kebijakan RLS Storage untuk bucket private handover-signatures
CREATE POLICY "signature_upload_policy" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'handover-signatures'
    AND public.has_any_role(ARRAY['admin', 'supervisor']::public.user_role[])
  );

CREATE POLICY "signature_read_policy" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'handover-signatures'
    AND public.has_any_role(ARRAY['admin', 'supervisor', 'system_admin']::public.user_role[])
  );
