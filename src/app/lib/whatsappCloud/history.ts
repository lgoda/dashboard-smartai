/**
 * Cronologia della coesistenza: Meta la concede una volta sola, entro 24 ore dal collegamento. Si chiede solo con
 * la ricezione attiva, altrimenti gli eventi andrebbero all'indirizzo dell'app e sarebbero persi per sempre.
 * La rubrica del telefono non si chiede: i suoi eventi verrebbero scartati.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { describeGraphError, graphFetch, isDefinitive } from './graph'
import { connectionToken, markReauth, type ServerConnection } from './serverConnection'

/** Margine sulla scadenza di Meta: oltre 23 ore dal collegamento non si chiede piu'. */
const HISTORY_WINDOW_MS = 23 * 60 * 60 * 1000

export function historyRequestable(connection: ServerConnection): boolean {
  if (connection.receiving !== 'active' || connection.history_status !== null || !connection.connected_at) return false
  return Date.now() - new Date(connection.connected_at).getTime() < HISTORY_WINDOW_MS
}

/**
 * Una richiesta rifiutata da Meta (4xx) chiude la possibilita'; rete e 5xx no: il controllo successivo riprova
 * finche' la finestra di 23 ore e' aperta.
 */
export async function requestHistory(admin: SupabaseClient, connection: ServerConnection) {
  if (!historyRequestable(connection)) return
  const result = await graphFetch(`/${connection.phone_number_id}/smb_app_data`, {
    method: 'POST',
    token: connectionToken(connection),
    body: { messaging_product: 'whatsapp', sync_type: 'history' },
  })
  if (!result.ok) {
    console.warn(`[whatsapp-history] richiesta non riuscita (connessione ${connection.id}): ${describeGraphError(result.error)}`)
    if (result.error.metaCode === 190) await markReauth(admin, connection)
    if (!isDefinitive(result.error)) return
  }
  const { error } = await admin
    .from('whatsapp_cloud_connections')
    .update({ history_status: result.ok ? 'requested' : 'failed', history_requested_at: new Date().toISOString() })
    .eq('id', connection.id)
  if (error) throw new Error(`Cannot update WhatsApp history status: ${error.message}`)
}
