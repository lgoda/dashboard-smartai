import type { SupabaseClient } from '@supabase/supabase-js'

/** Le colonne che possono uscire verso il browser: mai il token. */
const PUBLIC_COLUMNS =
  'id, label, waba_id, phone_number_id, display_phone_number, verified_name, n8n_webhook_url, status, last_error, connected_at, ' +
  'receiving, receiving_since, receiving_checked_at, receiving_error, last_event_at, can_send, quality_rating, messaging_limit, ' +
  'phone_status, account_review_status, health_errors, health_checked_at, sending_disabled_at, history_status'

export type ConnectionRow = {
  id: string
  label: string | null
  waba_id: string
  phone_number_id: string
  display_phone_number: string | null
  verified_name: string | null
  n8n_webhook_url: string | null
  status: 'active' | 'disconnected' | 'error'
  last_error: string | null
  connected_at: string | null
  receiving: 'off' | 'active' | 'inactive'
  receiving_since: string | null
  receiving_checked_at: string | null
  receiving_error: string | null
  last_event_at: string | null
  can_send: string | null
  quality_rating: string | null
  messaging_limit: string | null
  phone_status: string | null
  account_review_status: string | null
  health_errors: unknown[]
  health_checked_at: string | null
  sending_disabled_at: string | null
  history_status: string | null
}

export type ConnectionView = {
  id: string
  label: string | null
  wabaId: string
  phoneNumberId: string
  displayPhoneNumber: string | null
  verifiedName: string | null
  n8nWebhookUrl: string | null
  status: ConnectionRow['status']
  lastError: string | null
  connectedAt: string | null
  receiving: ConnectionRow['receiving']
  receivingSince: string | null
  receivingCheckedAt: string | null
  receivingError: string | null
  lastEventAt: string | null
  canSend: string | null
  qualityRating: string | null
  messagingLimit: string | null
  phoneStatus: string | null
  accountReviewStatus: string | null
  healthErrors: unknown[]
  healthCheckedAt: string | null
  sendingDisabledAt: string | null
  historyStatus: string | null
}

export function toView(row: ConnectionRow): ConnectionView {
  return {
    id: row.id,
    label: row.label,
    wabaId: row.waba_id,
    phoneNumberId: row.phone_number_id,
    displayPhoneNumber: row.display_phone_number,
    verifiedName: row.verified_name,
    n8nWebhookUrl: row.n8n_webhook_url,
    status: row.status,
    lastError: row.last_error,
    connectedAt: row.connected_at,
    receiving: row.receiving,
    receivingSince: row.receiving_since,
    receivingCheckedAt: row.receiving_checked_at,
    receivingError: row.receiving_error,
    lastEventAt: row.last_event_at,
    canSend: row.can_send,
    qualityRating: row.quality_rating,
    messagingLimit: row.messaging_limit,
    phoneStatus: row.phone_status,
    accountReviewStatus: row.account_review_status,
    healthErrors: row.health_errors,
    healthCheckedAt: row.health_checked_at,
    sendingDisabledAt: row.sending_disabled_at,
    historyStatus: row.history_status,
  }
}

export async function listConnections(admin: SupabaseClient, userId: string): Promise<ConnectionView[]> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(PUBLIC_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Cannot list WhatsApp Business connections: ${error.message}`)
  return ((data ?? []) as unknown as ConnectionRow[]).map(toView)
}

export async function getConnection(admin: SupabaseClient, userId: string, id: string): Promise<ConnectionView | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(PUBLIC_COLUMNS)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp Business connection: ${error.message}`)
  return data ? toView(data as unknown as ConnectionRow) : null
}
