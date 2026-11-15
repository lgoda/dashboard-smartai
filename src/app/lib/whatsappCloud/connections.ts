import type { SupabaseClient } from '@supabase/supabase-js'

/** Le colonne che possono uscire verso il browser: mai il token. */
const PUBLIC_COLUMNS =
  'id, label, waba_id, phone_number_id, display_phone_number, verified_name, n8n_webhook_url, status, last_error, connected_at'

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
  }
}

export async function listConnections(admin: SupabaseClient, userId: string): Promise<ConnectionView[]> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(PUBLIC_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Cannot list WhatsApp Business connections: ${error.message}`)
  return ((data ?? []) as ConnectionRow[]).map(toView)
}

export async function getConnection(admin: SupabaseClient, userId: string, id: string): Promise<ConnectionView | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(PUBLIC_COLUMNS)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp Business connection: ${error.message}`)
  return data ? toView(data as ConnectionRow) : null
}
