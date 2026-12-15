-- WhatsApp diretto, fase 3: campagne dirette.
-- Tabelle separate da quelle GHL (lo scheduler n8n non le vede), scritte solo dal server: RLS attiva senza policy.
-- Funzioni eseguibili solo da service_role.

CREATE TABLE IF NOT EXISTS whatsapp_cloud_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES whatsapp_cloud_connections(id) ON DELETE CASCADE,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'auto_paused', 'completed', 'expired', 'deleted')),
  template_id uuid REFERENCES whatsapp_cloud_templates(id) ON DELETE SET NULL,
  template_category text,
  variable_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  send_days int[] NOT NULL DEFAULT '{1,2,3,4,5}',
  window_start text NOT NULL DEFAULT '09:00' CHECK (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_end text NOT NULL DEFAULT '19:00' CHECK (window_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL DEFAULT 'Europe/Rome',
  daily_limit int NOT NULL DEFAULT 100 CHECK (daily_limit > 0),
  interval_min_seconds int NOT NULL DEFAULT 60 CHECK (interval_min_seconds >= 60),
  interval_max_seconds int NOT NULL DEFAULT 60,
  start_at timestamptz,
  end_at timestamptz,
  next_send_at timestamptz,
  counting_since timestamptz,
  last_attempt_at timestamptz,
  pause_code text,
  pause_reason text,
  pause_fix text,
  paused_at timestamptz,
  paused_until timestamptz,
  launched_at timestamptz,
  completed_at timestamptz,
  confirmations jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_campaign_id uuid REFERENCES campaigns(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (interval_max_seconds >= interval_min_seconds),
  CHECK (window_end > window_start)
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_due_idx ON whatsapp_cloud_campaigns(status, next_send_at);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_user_idx ON whatsapp_cloud_campaigns(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_connection_idx ON whatsapp_cloud_campaigns(connection_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_template_idx ON whatsapp_cloud_campaigns(template_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_source_idx ON whatsapp_cloud_campaigns(source_campaign_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaigns_created_by_idx ON whatsapp_cloud_campaigns(created_by);

CREATE TABLE IF NOT EXISTS whatsapp_cloud_campaign_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES whatsapp_cloud_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'file' CHECK (source IN ('file', 'ghl')),
  file_name text,
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_rows int NOT NULL DEFAULT 0,
  imported int NOT NULL DEFAULT 0,
  invalid int NOT NULL DEFAULT 0,
  duplicates_in_file int NOT NULL DEFAULT 0,
  already_present int NOT NULL DEFAULT 0,
  excluded int NOT NULL DEFAULT 0,
  consent_text text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  consent_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_imports_campaign_idx ON whatsapp_cloud_campaign_imports(campaign_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_imports_user_idx ON whatsapp_cloud_campaign_imports(user_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_imports_consent_by_idx ON whatsapp_cloud_campaign_imports(consent_by);

CREATE TABLE IF NOT EXISTS whatsapp_cloud_campaign_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  campaign_id uuid NOT NULL REFERENCES whatsapp_cloud_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  import_id uuid REFERENCES whatsapp_cloud_campaign_imports(id) ON DELETE SET NULL,
  phone_e164 text NOT NULL,
  full_name text,
  first_name text,
  last_name text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  contact_id uuid REFERENCES whatsapp_cloud_contacts(id) ON DELETE SET NULL,
  message_id uuid REFERENCES whatsapp_cloud_messages(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'uncertain', 'excluded', 'not_sent')),
  claims int NOT NULL DEFAULT 0,
  attempts int NOT NULL DEFAULT 0,
  retry_at timestamptz,
  marketing_retry_used boolean NOT NULL DEFAULT false,
  error_code int,
  error_reason text,
  excluded_reason text,
  last_attempt_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  replied_at timestamptz,
  opted_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, phone_e164)
);

-- Presa in carico: prima i ritentativi dovuti, poi la coda in ordine d'import.
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_fresh_idx
  ON whatsapp_cloud_campaign_recipients(campaign_id, seq) WHERE status = 'queued' AND retry_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_retry_idx
  ON whatsapp_cloud_campaign_recipients(campaign_id, retry_at) WHERE status = 'queued' AND retry_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_sending_idx
  ON whatsapp_cloud_campaign_recipients(last_attempt_at) WHERE status = 'sending';
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_status_idx ON whatsapp_cloud_campaign_recipients(campaign_id, status, seq);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_attempt_idx ON whatsapp_cloud_campaign_recipients(campaign_id, last_attempt_at);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_contact_idx ON whatsapp_cloud_campaign_recipients(contact_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_message_idx ON whatsapp_cloud_campaign_recipients(message_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_phone_idx ON whatsapp_cloud_campaign_recipients(user_id, phone_e164);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_campaign_recipients_import_idx ON whatsapp_cloud_campaign_recipients(import_id);

-- Messaggi di campagna: soglie d'errore, messaggi a pagamento, vista dell'amministratore.
ALTER TABLE whatsapp_cloud_messages
  ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES whatsapp_cloud_campaigns(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_campaign_idx
  ON whatsapp_cloud_messages(campaign_id, created_at DESC) WHERE campaign_id IS NOT NULL;

-- Contatti GHL spostati in una campagna diretta: lo scheduler GHL prende solo 'queued'.
ALTER TABLE campaign_contacts DROP CONSTRAINT IF EXISTS campaign_contacts_status_check;
ALTER TABLE campaign_contacts ADD CONSTRAINT campaign_contacts_status_check
  CHECK (status IN ('queued', 'processing', 'sent_to_crm', 'error', 'excluded', 'completed', 'moved'));

ALTER TABLE whatsapp_cloud_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_campaign_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_campaign_recipients ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_whatsapp_cloud_campaigns_updated_at ON whatsapp_cloud_campaigns;
CREATE TRIGGER update_whatsapp_cloud_campaigns_updated_at
  BEFORE UPDATE ON whatsapp_cloud_campaigns FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_whatsapp_cloud_campaign_recipients_updated_at ON whatsapp_cloud_campaign_recipients;
CREATE TRIGGER update_whatsapp_cloud_campaign_recipients_updated_at
  BEFORE UPDATE ON whatsapp_cloud_campaign_recipients FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

/**
 * Presa in carico di un destinatario: al più uno per campagna per giro. Blocca la campagna (un altro giro la salta),
 * riverifica stato e ora del prossimo invio, prende il prossimo destinatario, lo segna "in invio" e sposta il
 * prossimo invio di una pausa. Torna outcome 'busy' (campagna non dovuta o presa da un altro giro), 'empty' o
 * 'claimed' con il destinatario.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_campaign_claim(p_campaign_id uuid, p_now timestamptz, p_next_send_at timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  c_id uuid;
  r public.whatsapp_cloud_campaign_recipients%ROWTYPE;
BEGIN
  SELECT id INTO c_id FROM public.whatsapp_cloud_campaigns
   WHERE id = p_campaign_id AND status = 'active' AND (next_send_at IS NULL OR next_send_at <= p_now)
   FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'busy');
  END IF;

  SELECT * INTO r FROM public.whatsapp_cloud_campaign_recipients
   WHERE campaign_id = p_campaign_id AND status = 'queued' AND retry_at IS NOT NULL AND retry_at <= p_now
   ORDER BY retry_at
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    SELECT * INTO r FROM public.whatsapp_cloud_campaign_recipients
     WHERE campaign_id = p_campaign_id AND status = 'queued' AND retry_at IS NULL
     ORDER BY seq
     LIMIT 1
     FOR UPDATE SKIP LOCKED;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'empty');
  END IF;

  UPDATE public.whatsapp_cloud_campaign_recipients
     SET status = 'sending', claims = claims + 1, last_attempt_at = p_now
   WHERE id = r.id
   RETURNING * INTO r;
  UPDATE public.whatsapp_cloud_campaigns
     SET next_send_at = p_next_send_at, last_attempt_at = p_now
   WHERE id = p_campaign_id;
  RETURN jsonb_build_object('outcome', 'claimed', 'recipient', to_jsonb(r));
END
$$;

/** Conteggi della campagna per il dettaglio e il controllo di prontezza. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_campaign_stats(p_campaign_id uuid, p_day_start timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients WHERE campaign_id = p_campaign_id),
    'by_status', (
      SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
        FROM (SELECT status, count(*) AS n FROM public.whatsapp_cloud_campaign_recipients
               WHERE campaign_id = p_campaign_id GROUP BY status) s
    ),
    'replied', (SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients
                 WHERE campaign_id = p_campaign_id AND replied_at IS NOT NULL),
    'opted_out', (SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients
                   WHERE campaign_id = p_campaign_id AND opted_out_at IS NOT NULL),
    'failed_by_reason', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'code', code, 'count', n) ORDER BY n DESC), '[]'::jsonb)
        FROM (SELECT coalesce(error_reason, 'Motivo non disponibile') AS reason, error_code AS code, count(*) AS n
                FROM public.whatsapp_cloud_campaign_recipients
               WHERE campaign_id = p_campaign_id AND status = 'failed' GROUP BY 1, 2) f
    ),
    'excluded_by_reason', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', n) ORDER BY n DESC), '[]'::jsonb)
        FROM (SELECT coalesce(excluded_reason, 'Escluso') AS reason, count(*) AS n
                FROM public.whatsapp_cloud_campaign_recipients
               WHERE campaign_id = p_campaign_id AND status = 'excluded' GROUP BY 1) e
    ),
    'attempted_today', (SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients
                         WHERE campaign_id = p_campaign_id AND last_attempt_at >= p_day_start),
    'billable', (
      SELECT coalesce(jsonb_object_agg(category, n), '{}'::jsonb)
        FROM (SELECT upper(coalesce(pricing->>'category', template_category, 'sconosciuta')) AS category, count(*) AS n
                FROM public.whatsapp_cloud_messages
               WHERE campaign_id = p_campaign_id AND pricing IS NOT NULL
                 AND (pricing->>'type' = 'regular' OR (pricing->>'type' IS NULL AND pricing->>'billable' = 'true'))
               GROUP BY 1) b
    ),
    'us_queued', (SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients
                   WHERE campaign_id = p_campaign_id AND status = 'queued' AND phone_e164 LIKE '+1%'),
    'in_other_active', (
      SELECT count(*) FROM public.whatsapp_cloud_campaign_recipients r
       WHERE r.campaign_id = p_campaign_id AND r.status = 'queued'
         AND EXISTS (
           SELECT 1 FROM public.whatsapp_cloud_campaign_recipients o
             JOIN public.whatsapp_cloud_campaigns oc ON oc.id = o.campaign_id
            WHERE o.user_id = r.user_id AND o.phone_e164 = r.phone_e164 AND o.campaign_id <> p_campaign_id
              AND oc.status IN ('scheduled', 'active', 'paused', 'auto_paused')
         )
    )
  );
$$;

/**
 * Sposta i contatti in coda di una campagna GHL in pausa in una campagna diretta in bozza, in una transazione: i
 * numeri validi diventano destinatari (doppioni saltati) e nella campagna GHL risultano 'moved'. I numeri non validi
 * restano in coda nella campagna GHL.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_campaign_move_from_ghl(
  p_user_id uuid,
  p_ghl_campaign_id uuid,
  p_target_id uuid,
  p_import_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  g_status text;
  added_count int;
  moved_count int;
  invalid_count int;
BEGIN
  SELECT status INTO g_status FROM public.campaigns WHERE id = p_ghl_campaign_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF g_status <> 'paused' THEN
    RETURN jsonb_build_object('error', 'not_paused');
  END IF;
  PERFORM 1 FROM public.whatsapp_cloud_campaigns WHERE id = p_target_id AND user_id = p_user_id AND status = 'draft';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'target_not_found');
  END IF;

  WITH queued AS (
    SELECT id, first_name, last_name, contact_name, raw_data,
           CASE
             WHEN phone_normalized ~ '^\+393[0-9]{8,9}$' THEN phone_normalized
             WHEN phone_normalized ~ '^\+39' THEN NULL
             WHEN phone_normalized ~ '^\+[1-9][0-9]{7,14}$' THEN phone_normalized
             WHEN phone_normalized ~ '^3[0-9]{9}$' THEN '+39' || phone_normalized
             ELSE NULL
           END AS phone
      FROM public.campaign_contacts
     WHERE campaign_id = p_ghl_campaign_id AND status = 'queued'
       FOR UPDATE
  ),
  inserted AS (
    INSERT INTO public.whatsapp_cloud_campaign_recipients (campaign_id, user_id, import_id, phone_e164, first_name, last_name, full_name, data)
    SELECT DISTINCT ON (phone) p_target_id, p_user_id, p_import_id, phone,
           nullif(trim(first_name), ''), nullif(trim(last_name), ''), nullif(trim(contact_name), ''), coalesce(raw_data, '{}'::jsonb)
      FROM queued
     WHERE phone IS NOT NULL
     ORDER BY phone, id
    ON CONFLICT (campaign_id, phone_e164) DO NOTHING
    RETURNING 1
  ),
  marked AS (
    UPDATE public.campaign_contacts c
       SET status = 'moved', updated_at = now()
      FROM queued q
     WHERE c.id = q.id AND q.phone IS NOT NULL
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM inserted), (SELECT count(*) FROM marked), (SELECT count(*) FROM queued WHERE phone IS NULL)
    INTO added_count, moved_count, invalid_count;

  UPDATE public.whatsapp_cloud_campaigns SET source_campaign_id = p_ghl_campaign_id WHERE id = p_target_id;
  RETURN jsonb_build_object('added', added_count, 'moved', moved_count, 'invalid', invalid_count);
END
$$;

REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_claim(uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_stats(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_move_from_ghl(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_claim(uuid, timestamptz, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_stats(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_campaign_move_from_ghl(uuid, uuid, uuid, uuid) TO service_role;
