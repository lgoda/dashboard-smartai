/*
  # WhatsApp Business ufficiale: studio dei template (spec whatsapp-template-studio)

  Registro locale dei template di ogni account WhatsApp (WABA): bozze dello studio, versioni mandate a Meta e
  template creati altrove, adottati dall'allineamento periodico. RLS attiva e nessuna policy: legge e scrive solo il
  server, che verifica che l'utente abbia una connessione attiva sull'account.

  ## Tabelle
  - whatsapp_cloud_templates: una riga per template, lingua e versione. Le versioni dello stesso template condividono
    family_id; in uso e' la versione approvata piu' recente non sostituita (superseded_at nullo).
  - whatsapp_cloud_template_accounts: allineamento con Meta per account (ultimo giro, conteggio, tetto, prossimo giro).
*/

CREATE TABLE IF NOT EXISTS whatsapp_cloud_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  waba_id text NOT NULL,
  family_id uuid NOT NULL,
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  source text NOT NULL CHECK (source IN ('dashboard', 'external')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL,
  name text,
  language text NOT NULL DEFAULT 'it',
  category text,
  requested_category text,
  correct_category text,
  category_change_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'pending', 'approved', 'rejected', 'paused', 'disabled', 'in_appeal',
    'limit_exceeded', 'pending_deletion', 'deleted', 'archived'
  )),
  rejected_reason text,
  status_note text,
  quality text,
  meta_template_id text,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  meta_components jsonb,
  parameter_format text,
  supported boolean NOT NULL DEFAULT true,
  unsupported_reason text,
  media_path text,
  media_mime text,
  media_name text,
  submitted_at timestamptz,
  approved_at timestamptz,
  superseded_at timestamptz,
  meta_updated_at timestamptz,
  synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_templates_name_idx
  ON whatsapp_cloud_templates(waba_id, name, language) WHERE name IS NOT NULL AND status <> 'deleted';
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_cloud_templates_meta_id_idx
  ON whatsapp_cloud_templates(meta_template_id) WHERE meta_template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS whatsapp_cloud_templates_waba_status_idx ON whatsapp_cloud_templates(waba_id, status);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_templates_family_idx ON whatsapp_cloud_templates(family_id);
CREATE INDEX IF NOT EXISTS whatsapp_cloud_templates_created_by_idx ON whatsapp_cloud_templates(created_by);

CREATE TABLE IF NOT EXISTS whatsapp_cloud_template_accounts (
  waba_id text PRIMARY KEY,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  template_count int NOT NULL DEFAULT 0,
  template_cap int NOT NULL DEFAULT 250,
  next_sync_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE whatsapp_cloud_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_cloud_template_accounts ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_whatsapp_cloud_templates_updated_at ON whatsapp_cloud_templates;
CREATE TRIGGER update_whatsapp_cloud_templates_updated_at
  BEFORE UPDATE ON whatsapp_cloud_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
