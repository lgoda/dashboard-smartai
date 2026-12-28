/*
  # WhatsApp Business ufficiale: conversazioni (spec whatsapp-conversazioni)

  Una conversazione e' la coppia numero collegato e contatto. La tabella si tiene allineata da sola con trigger sui
  messaggi: ultimo messaggio, ultimo messaggio vero del contatto (finestra di 24 ore), non letti, ultima campagna e
  ora dell'ultimo cambiamento (per l'aggiornamento della casella). RLS attiva e nessuna policy, come le altre tabelle
  whatsapp_cloud_*: legge e scrive solo il server.

  ## Tabelle
  - whatsapp_cloud_conversations

  ## Funzioni
  - whatsapp_cloud_conversation_on_insert / _on_update / _on_delete: trigger sui messaggi
  - whatsapp_cloud_conversation_list: elenco con filtri, ricerca e pagine, solo ruolo di servizio
*/

CREATE TABLE IF NOT EXISTS whatsapp_cloud_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES whatsapp_cloud_connections(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES whatsapp_cloud_contacts(id) ON DELETE CASCADE,
  last_message_id uuid,
  last_message_at timestamptz NOT NULL,
  last_inbound_at timestamptz,
  unread_count int NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_read_at timestamptz,
  campaign_id uuid REFERENCES whatsapp_cloud_campaigns(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, contact_id)
);

CREATE INDEX IF NOT EXISTS whatsapp_cloud_conversations_list_idx
  ON whatsapp_cloud_conversations(connection_id, last_message_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_conversations_changed_idx ON whatsapp_cloud_conversations(connection_id, changed_at);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_conversations_user_idx ON whatsapp_cloud_conversations(user_id) WHERE unread_count > 0;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_conversations_contact_idx ON whatsapp_cloud_conversations(contact_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_conversations_campaign_idx ON whatsapp_cloud_conversations(campaign_id);

-- I messaggi di una conversazione, dal piu' recente: pagina della conversazione e ricalcolo dell'ultimo messaggio.
CREATE INDEX IF NOT EXISTS whatsapp_cloud_messages_conversation_idx
  ON whatsapp_cloud_messages(connection_id, contact_id, occurred_at DESC, id DESC);

ALTER TABLE whatsapp_cloud_conversations ENABLE ROW LEVEL SECURITY;

/**
 * Un messaggio nuovo: crea la conversazione o ne aggiorna l'ultimo messaggio. Solo un messaggio vero del contatto
 * apre la finestra; solo quelli che non sono cronologia ne' reazioni contano come non letti.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_conversation_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  opens boolean := NEW.direction = 'in' AND NOT NEW.is_history;
  counts boolean := NEW.direction = 'in' AND NOT NEW.is_history AND NEW.type <> 'reaction';
BEGIN
  INSERT INTO public.whatsapp_cloud_conversations AS c
    (user_id, connection_id, contact_id, last_message_id, last_message_at, last_inbound_at, unread_count, campaign_id)
  VALUES (
    NEW.user_id, NEW.connection_id, NEW.contact_id, NEW.id, NEW.occurred_at,
    CASE WHEN opens THEN NEW.occurred_at END,
    CASE WHEN counts THEN 1 ELSE 0 END,
    NEW.campaign_id
  )
  ON CONFLICT (connection_id, contact_id) DO UPDATE SET
    last_message_id = CASE WHEN NEW.occurred_at >= c.last_message_at THEN NEW.id ELSE c.last_message_id END,
    last_message_at = greatest(c.last_message_at, NEW.occurred_at),
    last_inbound_at = CASE WHEN opens THEN greatest(c.last_inbound_at, NEW.occurred_at) ELSE c.last_inbound_at END,
    unread_count = c.unread_count
      + CASE WHEN counts AND NEW.occurred_at > coalesce(c.last_read_at, '-infinity'::timestamptz) THEN 1 ELSE 0 END,
    campaign_id = coalesce(NEW.campaign_id, c.campaign_id),
    changed_at = now();
  RETURN NULL;
END
$$;

/** Stato, testo o media di un messaggio cambiati: la casella deve rileggere la conversazione. */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_conversation_on_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.whatsapp_cloud_conversations
     SET changed_at = now()
   WHERE connection_id = NEW.connection_id AND contact_id = NEW.contact_id;
  RETURN NULL;
END
$$;

/**
 * Un messaggio eliminato (conservazione, cancellazione): se era l'ultimo, l'ultimo diventa il precedente; se non ne
 * restano, la conversazione sparisce.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_conversation_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  latest record;
BEGIN
  PERFORM 1 FROM public.whatsapp_cloud_conversations
    WHERE connection_id = OLD.connection_id AND contact_id = OLD.contact_id AND last_message_id = OLD.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT id, occurred_at INTO latest FROM public.whatsapp_cloud_messages
   WHERE connection_id = OLD.connection_id AND contact_id = OLD.contact_id
   ORDER BY occurred_at DESC, id DESC
   LIMIT 1;
  IF NOT FOUND THEN
    DELETE FROM public.whatsapp_cloud_conversations WHERE connection_id = OLD.connection_id AND contact_id = OLD.contact_id;
  ELSE
    UPDATE public.whatsapp_cloud_conversations
       SET last_message_id = latest.id, last_message_at = latest.occurred_at, changed_at = now()
     WHERE connection_id = OLD.connection_id AND contact_id = OLD.contact_id;
  END IF;
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS whatsapp_cloud_conversation_insert ON whatsapp_cloud_messages;
CREATE TRIGGER whatsapp_cloud_conversation_insert
  AFTER INSERT ON whatsapp_cloud_messages FOR EACH ROW EXECUTE FUNCTION public.whatsapp_cloud_conversation_on_insert();
DROP TRIGGER IF EXISTS whatsapp_cloud_conversation_update ON whatsapp_cloud_messages;
CREATE TRIGGER whatsapp_cloud_conversation_update
  AFTER UPDATE ON whatsapp_cloud_messages FOR EACH ROW EXECUTE FUNCTION public.whatsapp_cloud_conversation_on_update();
DROP TRIGGER IF EXISTS whatsapp_cloud_conversation_delete ON whatsapp_cloud_messages;
CREATE TRIGGER whatsapp_cloud_conversation_delete
  AFTER DELETE ON whatsapp_cloud_messages FOR EACH ROW EXECUTE FUNCTION public.whatsapp_cloud_conversation_on_delete();

-- Conversazioni dei messaggi gia' in archivio: partono lette, il cliente li ha gia' visti nel registro.
INSERT INTO whatsapp_cloud_conversations
  (user_id, connection_id, contact_id, last_message_id, last_message_at, last_inbound_at, unread_count, last_read_at, campaign_id)
SELECT DISTINCT ON (m.connection_id, m.contact_id)
       m.user_id, m.connection_id, m.contact_id, m.id, m.occurred_at,
       (SELECT max(i.occurred_at) FROM whatsapp_cloud_messages i
         WHERE i.connection_id = m.connection_id AND i.contact_id = m.contact_id AND i.direction = 'in' AND NOT i.is_history),
       0,
       now(),
       (SELECT k.campaign_id FROM whatsapp_cloud_messages k
         WHERE k.connection_id = m.connection_id AND k.contact_id = m.contact_id AND k.campaign_id IS NOT NULL
         ORDER BY k.occurred_at DESC LIMIT 1)
  FROM whatsapp_cloud_messages m
 ORDER BY m.connection_id, m.contact_id, m.occurred_at DESC, m.id DESC
ON CONFLICT (connection_id, contact_id) DO NOTHING;

/**
 * Elenco delle conversazioni di un numero, dalla piu' recente, a pagine per (ultimo messaggio, id).
 * p_filter: 'unread' (non lette), 'open' (finestra aperta da p_open_since), 'optout' (contatto escluso), o null.
 * p_campaign_id: solo i contatti di quella campagna; con p_replied_only, solo quelli che le hanno risposto.
 * p_query: nome, numero o testo dei messaggi; match_body e' il messaggio piu' recente che contiene il testo.
 * p_changed_since: solo le conversazioni cambiate da allora (aggiornamento della casella), dalla meno recente.
 */
CREATE OR REPLACE FUNCTION public.whatsapp_cloud_conversation_list(
  p_user_id uuid,
  p_connection_id uuid,
  p_filter text DEFAULT NULL,
  p_open_since timestamptz DEFAULT NULL,
  p_campaign_id uuid DEFAULT NULL,
  p_replied_only boolean DEFAULT false,
  p_query text DEFAULT NULL,
  p_before_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_changed_since timestamptz DEFAULT NULL,
  p_limit int DEFAULT 30
)
RETURNS TABLE (
  id uuid,
  contact_id uuid,
  last_message_at timestamptz,
  last_inbound_at timestamptz,
  unread_count int,
  changed_at timestamptz,
  campaign_id uuid,
  campaign_name text,
  phone_e164 text,
  wa_user_id text,
  profile_name text,
  display_name text,
  tags text[],
  excluded boolean,
  last_direction text,
  last_origin text,
  last_type text,
  last_body text,
  last_status text,
  last_is_history boolean,
  last_deleted_at timestamptz,
  match_body text
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH params AS (
    SELECT nullif(btrim(p_query), '') AS q,
           '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pattern,
           nullif(regexp_replace(coalesce(p_query, ''), '\D', '', 'g'), '') AS digits
  )
  SELECT c.id, c.contact_id, c.last_message_at, c.last_inbound_at, c.unread_count, c.changed_at,
         c.campaign_id, camp.name,
         ct.phone_e164, ct.wa_user_id, ct.profile_name, ct.display_name, ct.tags,
         EXISTS (
           SELECT 1 FROM public.whatsapp_cloud_exclusions x
            WHERE x.user_id = c.user_id AND x.removed_at IS NULL
              AND ((ct.phone_e164 IS NOT NULL AND x.phone_e164 = ct.phone_e164)
                OR (ct.wa_user_id IS NOT NULL AND x.wa_user_id = ct.wa_user_id))
         ),
         lm.direction, lm.origin, lm.type, left(lm.body, 200), lm.status, lm.is_history, lm.deleted_at,
         found.body
    FROM public.whatsapp_cloud_conversations c
    CROSS JOIN params p
    JOIN public.whatsapp_cloud_contacts ct ON ct.id = c.contact_id
    LEFT JOIN public.whatsapp_cloud_messages lm ON lm.id = c.last_message_id
    LEFT JOIN public.whatsapp_cloud_campaigns camp ON camp.id = c.campaign_id
    LEFT JOIN LATERAL (
      SELECT left(m.body, 300) AS body FROM public.whatsapp_cloud_messages m
       WHERE p.q IS NOT NULL AND m.connection_id = c.connection_id AND m.contact_id = c.contact_id
         AND m.deleted_at IS NULL AND m.body ILIKE p.pattern
       ORDER BY m.occurred_at DESC
       LIMIT 1
    ) found ON true
   WHERE c.user_id = p_user_id AND c.connection_id = p_connection_id
     AND (p_changed_since IS NULL OR c.changed_at > p_changed_since)
     AND (p_filter IS DISTINCT FROM 'unread' OR c.unread_count > 0)
     AND (p_filter IS DISTINCT FROM 'open' OR c.last_inbound_at >= p_open_since)
     AND (p_filter IS DISTINCT FROM 'optout' OR EXISTS (
           SELECT 1 FROM public.whatsapp_cloud_exclusions x
            WHERE x.user_id = c.user_id AND x.removed_at IS NULL
              AND ((ct.phone_e164 IS NOT NULL AND x.phone_e164 = ct.phone_e164)
                OR (ct.wa_user_id IS NOT NULL AND x.wa_user_id = ct.wa_user_id))))
     AND (p_campaign_id IS NULL OR EXISTS (
           SELECT 1 FROM public.whatsapp_cloud_campaign_recipients r
            WHERE r.campaign_id = p_campaign_id AND r.contact_id = c.contact_id
              AND (NOT p_replied_only OR r.replied_at IS NOT NULL)))
     AND (p.q IS NULL
          OR found.body IS NOT NULL
          OR ct.display_name ILIKE p.pattern
          OR ct.profile_name ILIKE p.pattern
          OR (p.digits IS NOT NULL AND length(p.digits) >= 3 AND ct.phone_e164 LIKE '%' || p.digits || '%'))
     AND (p_before_at IS NULL OR (c.last_message_at, c.id) < (p_before_at, p_before_id))
   ORDER BY
     CASE WHEN p_changed_since IS NOT NULL THEN c.changed_at END ASC,
     c.last_message_at DESC, c.id DESC
   LIMIT p_limit;
$$;

REVOKE EXECUTE ON FUNCTION public.whatsapp_cloud_conversation_list(uuid, uuid, text, timestamptz, uuid, boolean, text, timestamptz, uuid, timestamptz, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_cloud_conversation_list(uuid, uuid, text, timestamptz, uuid, boolean, text, timestamptz, uuid, timestamptz, int) TO service_role;
