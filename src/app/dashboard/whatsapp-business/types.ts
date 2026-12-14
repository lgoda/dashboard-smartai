/** Forme delle risposte delle rotte WhatsApp Business lette dalle pagine. */

export type MessageStatus = 'sending' | 'accepted' | 'sent' | 'delivered' | 'read' | 'played' | 'failed' | 'uncertain' | 'received'
export type MediaStatus = 'pending' | 'stored' | 'too_large' | 'failed' | 'expired' | 'not_downloaded'

export type MediaInfo = { id: string; status: MediaStatus; mime_type: string | null; file_name: string | null; size_bytes: number | null }

export type ContactRef = { id: string; phone_e164: string | null; wa_user_id: string | null; profile_name: string | null; display_name: string | null }

export type LogMessage = {
  id: string
  connection_id: string
  contact_id: string
  direction: 'in' | 'out'
  origin: 'contact' | 'phone' | 'dashboard' | 'system' | 'test' | 'campaign' | 'ai'
  type: string
  body: string | null
  /** Per i template: nome e lingua di quello inviato. */
  details: { template?: { name?: string | null; language?: string | null } } | null
  template_category: string | null
  status: MessageStatus
  occurred_at: string
  error_reason: string | null
  is_history: boolean
  edited_at: string | null
  deleted_at: string | null
  contact: ContactRef | null
  media: MediaInfo | MediaInfo[] | null
}

export type MessagesPage = { messages: LogMessage[]; nextBefore: string | null }

export type Contact = ContactRef & { tags: string[]; phone_changed_to: string | null; created_at: string }
export type ContactsPage = { contacts: Contact[]; total: number; excluded: Record<string, true> }

export type ExclusionSource = 'keyword' | 'button' | 'meta' | 'manual' | 'import' | 'ai'
export type Exclusion = {
  id: string
  phone_e164: string | null
  wa_user_id: string | null
  source: ExclusionSource
  created_at: string
  removed_at: string | null
  removed_by: string | null
  removal_note: string | null
}
export type ExclusionsPage = { exclusions: Exclusion[]; total: number }
export type ImportSummary = { added: number; alreadyPresent: number; invalid: number; duplicatesInFile: number }

export type WaSettings = { optoutKeywords: string[]; optoutConfirmation: string; messageRetentionMonths: number; mediaRetentionDays: number }

export type AlertSeverity = 'info' | 'warning' | 'critical'
export type WaAlert = {
  id: string
  connection_id: string | null
  kind: string
  severity: AlertSeverity
  message: string
  created_at: string
  read_at: string | null
  resolved_at: string | null
}

export const PAGE_SIZE = 50
