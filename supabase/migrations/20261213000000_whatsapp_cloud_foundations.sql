/*
  # WhatsApp Business ufficiale: fondamenta (spec whatsapp-fondamenta)

  Ricezione degli eventi di Meta, archivio dei messaggi e dei loro stati, contatti, esclusioni, media, avvisi,
  orologio. Tutte le tabelle hanno RLS attiva e nessuna policy: legge e scrive solo il server (service role), che
  autentica l'utente e filtra per user_id. Le funzioni si eseguono solo col ruolo di servizio.

  ## Tabelle
  - whatsapp_cloud_webhook_events: ingresso durevole, un elemento per messaggio, stato, eco o blocco di cronologia
  - whatsapp_cloud_webhook_ignored: contatore giornaliero degli eventi per numeri o account sconosciuti
  - whatsapp_cloud_contacts: anagrafica minima per cliente (numero e/o identificativo utente di Meta)
  - whatsapp_cloud_messages: messaggi in arrivo e in uscita con stato e orari
  - whatsapp_cloud_media: file dei messaggi, conservati nel bucket privato whatsapp-media
  - whatsapp_cloud_exclusions: lista di esclusione per cliente, valida su tutti i suoi numeri
  - whatsapp_cloud_settings: parole di disiscrizione, conferma, conservazione
  - whatsapp_cloud_alerts: avvisi al cliente (user_id) e di piattaforma (user_id nullo)
  - whatsapp_cloud_jobs: ultimo giro di ogni lavoro dell'orologio

  ## whatsapp_cloud_connections
  Colonne nuove per ricezione, salute, invii disattivati e cronologia. Le righe esistenti partono con
  ricezione 'off': la si attiva con un'azione dell'amministratore.
*/

-- Connessioni: ricezione, salute, invii, cronologia
ALTER TABLE whatsapp_cloud_connections
  ADD COLUMN IF NOT EXISTS receiving text NOT NULL DEFAULT 'off' CHECK (receiving IN ('off', 'active', 'inactive')),
  ADD COLUMN IF NOT EXISTS receiving_since timestamptz,
  ADD COLUMN IF NOT EXISTS receiving_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS receiving_error text,
  ADD COLUMN IF NOT EXISTS last_event_at timestamptz,
  ADD COLUMN IF NOT EXISTS can_send text,
  ADD COLUMN IF NOT EXISTS quality_rating text,
  ADD COLUMN IF NOT EXISTS messaging_limit text,
  ADD COLUMN IF NOT EXISTS phone_status text,
  ADD COLUMN IF NOT EXISTS account_review_status text,
  ADD COLUMN IF NOT EXISTS health_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS health_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS sending_disabled_at timestamptz,
  ADD COLUMN IF NOT EXISTS sending_disabled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS history_status text CHECK (history_status IN ('requested', 'refused', 'expired', 'failed', 'completed')),
  ADD COLUMN IF NOT EXISTS history_requested_at timestamptz;

CREATE INDEX IF NOT EXISTS whatsapp_cloud_connections_phone_idx ON whatsapp_cloud_connections(phone_number_id);

-- Ingresso
CREATE TABLE IF NOT EXISTS whatsapp_cloud_webhook_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  connection_id uuid NOT NULL REFERENCES whatsapp_cloud_connections(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('message', 'status', 'echo', 'history', 'history_error', 'other')),
  dedupe_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed', 'ignored')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_webhook_events_open_idx
  ON whatsapp_cloud_webhook_events(id) WHERE status IN ('pending', 'processing', 'failed');
CREATE INDEX IF NOT EXISTS whatsapp_cloud_webhook_events_connection_idx ON whatsapp_cloud_webhook_events(connection_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_webhook_events_user_idx ON whatsapp_cloud_webhook_events(user_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_webhook_events_processed_idx
  ON whatsapp_cloud_webhook_events(processed_at) WHERE status IN ('done', 'ignored');

CREATE TABLE IF NOT EXISTS whatsapp_cloud_webhook_ignored (
  day date NOT NULL,
  target text NOT NULL,
  count int NOT NULL DEFAULT 0,
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, target)
);

-- Contatti
CREATE TABLE IF NOT EXISTS whatsapp_cloud_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_e164 text,
  wa_user_id text,
  profile_name text,
  display_name text,
  tags text[] NOT NULL DEFAULT '{}',
  phone_changed_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (phone_e164 IS NOT NULL OR wa_user_id IS NOT NULL),
  UNIQUE (user_id, phone_e164),
  UNIQUE (user_id, wa_user_id)
);

-- Messaggi
CREATE TABLE IF NOT EXISTS whatsapp_cloud_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES whatsapp_cloud_connections(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES whatsapp_cloud_contacts(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  origin text NOT NULL CHECK (origin IN ('contact', 'dashboard', 'phone', 'system', 'test', 'campaign', 'ai')),
  wamid text,
  idempotency_key text,
  type text NOT NULL,
  body text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  template_category text,
  status text NOT NULL CHECK (status IN ('sending', 'accepted', 'sent', 'delivered', 'read', 'played', 'failed', 'uncertain', 'received')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  played_at timestamptz,
  failed_at timestamptz,
  error_code int,
  error_reason text,
  pricing jsonb,
  is_history boolean NOT NULL DEFAULT false,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, wamid),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_connection_idx ON whatsapp_cloud_messages(connection_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_contact_idx ON whatsapp_cloud_messages(contact_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_user_idx ON whatsapp_cloud_messages(user_id, occurred_at);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_created_by_idx ON whatsapp_cloud_messages(created_by);
-- Finestra di 24 ore: ultimo messaggio vero del contatto su quel numero.
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_window_idx
  ON whatsapp_cloud_messages(connection_id, contact_id, occurred_at DESC)
  WHERE direction = 'in' AND is_history = false;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_sending_idx
  ON whatsapp_cloud_messages(created_at) WHERE status = 'sending';

-- Media
CREATE TABLE IF NOT EXISTS whatsapp_cloud_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid NOT NULL UNIQUE REFERENCES whatsapp_cloud_messages(id) ON DELETE CASCADE,
  media_id text,
  mime_type text,
  file_name text,
  sha256 text,
  size_bytes bigint,
  storage_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'stored', 'too_large', 'failed', 'expired', 'not_downloaded')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_media_user_idx ON whatsapp_cloud_media(user_id, created_at);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_media_pending_idx ON whatsapp_cloud_media(created_at) WHERE status = 'pending';

-- Esclusioni
CREATE TABLE IF NOT EXISTS whatsapp_cloud_exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_e164 text,
  wa_user_id text,
  source text NOT NULL CHECK (source IN ('keyword', 'button', 'meta', 'manual', 'import', 'ai')),
  connection_id uuid REFERENCES whatsapp_cloud_connections(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  removal_note text,
  CHECK (phone_e164 IS NOT NULL OR wa_user_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_phone_idx
  ON whatsapp_cloud_exclusions(user_id, phone_e164) WHERE removed_at IS NULL AND phone_e164 IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_user_id_idx
  ON whatsapp_cloud_exclusions(user_id, wa_user_id) WHERE removed_at IS NULL AND wa_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_user_idx ON whatsapp_cloud_exclusions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_connection_idx ON whatsapp_cloud_exclusions(connection_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_created_by_idx ON whatsapp_cloud_exclusions(created_by);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_exclusions_removed_by_idx ON whatsapp_cloud_exclusions(removed_by);

-- Impostazioni
CREATE TABLE IF NOT EXISTS whatsapp_cloud_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  optout_keywords text[] NOT NULL DEFAULT '{}',
  optout_confirmation text,
  message_retention_months int NOT NULL DEFAULT 12 CHECK (message_retention_months BETWEEN 1 AND 120),
  media_retention_days int NOT NULL DEFAULT 90 CHECK (media_retention_days BETWEEN 1 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Avvisi
CREATE TABLE IF NOT EXISTS whatsapp_cloud_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES whatsapp_cloud_connections(id) ON DELETE CASCADE,
  kind text NOT NULL,
  severity text NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  message text NOT NULL,
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  resolved_at timestamptz
);

-- Lo stesso avviso non si ripete finché è aperto.
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_alerts_open_idx ON whatsapp_cloud_alerts(dedupe_key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_alerts_user_idx ON whatsapp_cloud_alerts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_alerts_connection_idx ON whatsapp_cloud_alerts(connection_id);

-- Orologio
CREATE TABLE IF NOT EXISTS whatsapp_cloud_jobs (
  name text PRIMARY KEY,
  last_run_at timestamptz,
  last_success_at timestamptz,
  last_note text
);

-- RLS: nessuna policy, solo il ruolo di servizio
ALTER TABLE whatsapp_cloud_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_webhook_ignored ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_jobs ENABLE ROW LEVEL SECURITY;

-- updated_at
DROP TRIGGER IF EXISTS update_whatsapp_cloud_contacts_updated_at ON whatsapp_cloud_contacts;
CREATE TRIGGER update_whatsapp_cloud_contacts_updated_at
  BEFORE UPDATE ON whatsapp_cloud_contacts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_whatsapp_cloud_messages_updated_at ON whatsapp_cloud_messages;
CREATE TRIGGER update_whatsapp_cloud_messages_updated_at
  BEFORE UPDATE ON whatsapp_cloud_messages FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_whatsapp_cloud_media_updated_at ON whatsapp_cloud_media;
CREATE TRIGGER update_whatsapp_cloud_media_updated_at
  BEFORE UPDATE ON whatsapp_cloud_media FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_whatsapp_cloud_settings_updated_at ON whatsapp_cloud_settings;
CREATE TRIGGER update_whatsapp_cloud_settings_updated_at
  BEFORE UPDATE ON whatsapp_cloud_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Funzioni

/** Ordine degli stati in uscita: uno stato avanza soltanto. 'failed' si tratta a parte. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_status_rank(p_status text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_status
    WHEN 'sending' THEN 0
    WHEN 'accepted' THEN 1
    WHEN 'uncertain' THEN 1
    WHEN 'sent' THEN 2
    WHEN 'delivered' THEN 3
    WHEN 'read' THEN 4
    WHEN 'played' THEN 5
    ELSE -1
  END
$$;

/**
 * Presa in carico degli elementi in ingresso. Con p_ids prende solo quelli ancora in attesa (elaborazione subito
 * dopo la risposta a Meta); senza, prende in attesa, falliti da ritentare (attesa 2^tentativi minuti, al massimo 5
 * tentativi) e quelli fermi in lavorazione da più di 5 minuti. Chi resta fermo dopo 5 tentativi diventa fallito.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_claim_events(p_limit int, p_ids bigint[] DEFAULT NULL)
RETURNS SETOF public.whatsapp_cloud_webhook_events
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_ids IS NULL THEN
    UPDATE public.whatsapp_cloud_webhook_events
       SET status = 'failed', processed_at = now(), last_error = coalesce(last_error, 'Elaborazione interrotta più volte')
     WHERE status = 'processing' AND attempts >= 5 AND claimed_at < now() - interval '5 minutes';
  END IF;

  RETURN QUERY
  UPDATE public.whatsapp_cloud_webhook_events e
     SET status = 'processing', claimed_at = now(), attempts = e.attempts + 1
   WHERE e.id IN (
     SELECT c.id FROM public.whatsapp_cloud_webhook_events c
      WHERE CASE
              WHEN p_ids IS NOT NULL THEN c.id = ANY(p_ids) AND c.status = 'pending'
              ELSE c.status = 'pending'
                OR (c.status = 'failed' AND c.attempts < 5
                    AND coalesce(c.processed_at, c.received_at) < now() - make_interval(mins => (2 ^ c.attempts)::int))
                OR (c.status = 'processing' AND c.attempts < 5 AND c.claimed_at < now() - interval '5 minutes')
            END
      ORDER BY c.id
      LIMIT p_limit
      FOR UPDATE SKIP LOCKED
   )
  RETURNING e.*;
END
$$;

/** Vista dell'amministratore: per connessione, invii falliti dal momento indicato ed elementi d'ingresso aperti. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_admin_counts(p_since timestamptz)
RETURNS TABLE (connection_id uuid, failed_since bigint, events_pending bigint, events_failed bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT c.id,
         (SELECT count(*) FROM public.whatsapp_cloud_messages m
           WHERE m.connection_id = c.id AND m.status = 'failed' AND m.failed_at >= p_since),
         (SELECT count(*) FROM public.whatsapp_cloud_webhook_events e
           WHERE e.connection_id = c.id AND e.status IN ('pending', 'processing')),
         (SELECT count(*) FROM public.whatsapp_cloud_webhook_events e
           WHERE e.connection_id = c.id AND e.status = 'failed')
    FROM public.whatsapp_cloud_connections c;
$$;

/** Elementi presi in carico ma non elaborati per mancanza di tempo: tornano in attesa e il tentativo non conta. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_release_events(p_ids bigint[])
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.whatsapp_cloud_webhook_events
     SET status = 'pending', attempts = greatest(attempts - 1, 0)
   WHERE id = ANY(p_ids) AND status = 'processing';
$$;

/**
 * Applica uno stato di Meta a un messaggio in uscita, cercato per identificativo di Meta o, se manca, per il
 * riferimento interno (id del messaggio). Lo stato avanza soltanto; ogni orario si scrive solo se vuoto; 'failed'
 * vale solo prima della consegna. Torna null se il messaggio non è noto.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_apply_status(
  p_connection_id uuid,
  p_wamid text,
  p_message_id uuid,
  p_status text,
  p_at timestamptz,
  p_error_code int DEFAULT NULL,
  p_error_reason text DEFAULT NULL,
  p_pricing jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  m public.whatsapp_cloud_messages%ROWTYPE;
  next_status text;
  became_failed boolean := false;
BEGIN
  SELECT * INTO m FROM public.whatsapp_cloud_messages
   WHERE connection_id = p_connection_id AND wamid = p_wamid
   FOR UPDATE;
  IF NOT FOUND AND p_message_id IS NOT NULL THEN
    SELECT * INTO m FROM public.whatsapp_cloud_messages
     WHERE id = p_message_id AND connection_id = p_connection_id AND direction = 'out'
     FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  next_status := m.status;
  IF p_status = 'failed' THEN
    IF m.status <> 'failed' AND public.whatsapp_cloud_status_rank(m.status) < 3 THEN
      next_status := 'failed';
      became_failed := true;
    END IF;
  ELSIF m.status = 'failed' THEN
    -- Una consegna dopo un fallimento prova che il messaggio è arrivato.
    IF public.whatsapp_cloud_status_rank(p_status) >= 3 THEN
      next_status := p_status;
    END IF;
  ELSIF public.whatsapp_cloud_status_rank(p_status) > public.whatsapp_cloud_status_rank(m.status) THEN
    next_status := p_status;
  END IF;

  UPDATE public.whatsapp_cloud_messages SET
    status = next_status,
    wamid = coalesce(wamid, p_wamid),
    sent_at = CASE WHEN p_status = 'sent' THEN coalesce(sent_at, p_at) ELSE sent_at END,
    delivered_at = CASE WHEN p_status = 'delivered' THEN coalesce(delivered_at, p_at) ELSE delivered_at END,
    read_at = CASE WHEN p_status = 'read' THEN coalesce(read_at, p_at) ELSE read_at END,
    played_at = CASE WHEN p_status = 'played' THEN coalesce(played_at, p_at) ELSE played_at END,
    failed_at = CASE WHEN became_failed THEN p_at ELSE failed_at END,
    error_code = CASE WHEN became_failed THEN p_error_code ELSE error_code END,
    error_reason = CASE WHEN became_failed THEN p_error_reason ELSE error_reason END,
    pricing = coalesce(p_pricing, pricing)
  WHERE id = m.id;

  RETURN jsonb_build_object(
    'message_id', m.id,
    'user_id', m.user_id,
    'contact_id', m.contact_id,
    'origin', m.origin,
    'template_category', m.template_category,
    'previous', m.status,
    'status', next_status,
    'became_failed', became_failed
  );
END
$$;

/** Un evento per un numero o un account che la dashboard non conosce: solo un contatore al giorno. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_count_ignored(p_target text, p_count int DEFAULT 1)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  INSERT INTO public.whatsapp_cloud_webhook_ignored (day, target, count, last_at)
  VALUES ((now() AT TIME ZONE 'Europe/Rome')::date, p_target, p_count, now())
  ON CONFLICT (day, target) DO UPDATE
    SET count = public.whatsapp_cloud_webhook_ignored.count + p_count, last_at = now();
$$;

REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_status_rank(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_claim_events(int, bigint[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_release_events(bigint[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_admin_counts(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_apply_status(uuid, text, uuid, text, timestamptz, int, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_count_ignored(text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_status_rank(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_claim_events(int, bigint[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_release_events(bigint[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_admin_counts(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_apply_status(uuid, text, uuid, text, timestamptz, int, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_count_ignored(text, int) TO service_role;

-- Bucket privato dei media: nessuna policy su storage.objects, legge e scrive solo il server.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('whatsapp-media', 'whatsapp-media', false, 16777216)
ON CONFLICT (id) DO NOTHING;
