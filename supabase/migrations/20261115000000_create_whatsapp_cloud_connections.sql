/*
  # WhatsApp Business ufficiale (Cloud API di Meta)

  Un utente della dashboard puo' collegare piu' numeri WhatsApp Business
  (es. uno per azienda), ognuno col suo workflow n8n. Coesistenza: il numero
  resta usabile anche dall'app WhatsApp Business sul telefono.

  ## whatsapp_cloud_connections
  - waba_id / phone_number_id / business_id: identificativi Meta dell'Embedded Signup
  - access_token_enc: token di Meta cifrato lato app (AES-256-GCM, WHATSAPP_TOKEN_ENC_KEY)
  - n8n_webhook_url: workflow che riceve i messaggi in arrivo
  - status: active | disconnected | error

  ## Sicurezza
  RLS attiva senza policy: legge e scrive solo il server (service role), che
  autentica l'utente e filtra per user_id. Il token non arriva mai al browser.

  ## user_services.has_whatsapp_business
  Flag per mostrare la sezione all'utente.
*/

CREATE TABLE IF NOT EXISTS whatsapp_cloud_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text,
  waba_id text NOT NULL,
  phone_number_id text NOT NULL,
  business_id text,
  display_phone_number text,
  verified_name text,
  access_token_enc text,
  n8n_webhook_url text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disconnected', 'error')),
  last_error text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  connected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Un numero attivo appartiene a un solo utente.
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_connections_active_number_idx
  ON whatsapp_cloud_connections(phone_number_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS whatsapp_cloud_connections_user_idx ON whatsapp_cloud_connections(user_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_connections_waba_idx ON whatsapp_cloud_connections(waba_id);

ALTER TABLE whatsapp_cloud_connections ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_whatsapp_cloud_connections_updated_at ON whatsapp_cloud_connections;
CREATE TRIGGER update_whatsapp_cloud_connections_updated_at
  BEFORE UPDATE ON whatsapp_cloud_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE user_services
  ADD COLUMN IF NOT EXISTS has_whatsapp_business boolean NOT NULL DEFAULT false;
