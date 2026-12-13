/**
 * La connessione vista dal server, col token cifrato: non esce mai verso il browser. Qui anche i cambi di stato
 * che valgono per tutti i moduli: token rifiutato da Meta e stato della ricezione.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlertForBoth, resolveAlertForBoth } from './alerts'
import { decryptToken } from './tokenCrypto'

export type ServerConnection = {
  id: string
  user_id: string
  waba_id: string
  phone_number_id: string
  display_phone_number: string | null
  access_token_enc: string | null
  status: 'active' | 'disconnected' | 'error'
  receiving: 'off' | 'active' | 'inactive'
  can_send: string | null
  sending_disabled_at: string | null
  connected_at: string | null
  history_status: string | null
}

export const SERVER_COLUMNS =
  'id, user_id, waba_id, phone_number_id, display_phone_number, access_token_enc, status, receiving, can_send, sending_disabled_at, connected_at, history_status'

export async function loadConnection(admin: SupabaseClient, id: string): Promise<ServerConnection | null> {
  const { data, error } = await admin.from('whatsapp_cloud_connections').select(SERVER_COLUMNS).eq('id', id).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp connection: ${error.message}`)
  return data as ServerConnection | null
}

/** Il token in chiaro, solo in memoria e solo per chiamare Meta. */
export function connectionToken(connection: ServerConnection): string {
  if (!connection.access_token_enc) throw new Error('Connessione senza token')
  return decryptToken(connection.access_token_enc)
}

export function connectionLabel(connection: Pick<ServerConnection, 'display_phone_number' | 'phone_number_id'>): string {
  return connection.display_phone_number ?? connection.phone_number_id
}

/** Meta ha rifiutato il token: connessione "da ricollegare", invii bloccati, avviso a cliente e amministratore. */
export async function markReauth(admin: SupabaseClient, connection: ServerConnection) {
  const message = `L'accesso a WhatsApp del numero ${connectionLabel(connection)} non è più valido: ricollegare il numero.`
  const { error } = await admin
    .from('whatsapp_cloud_connections')
    .update({ status: 'error', last_error: message })
    .eq('id', connection.id)
  if (error) throw new Error(`Cannot mark WhatsApp connection: ${error.message}`)
  await openAlertForBoth(
    admin,
    { userId: connection.user_id, connectionId: connection.id, kind: 'token_invalid', severity: 'critical', message, key: `token:${connection.id}` },
    `Token rifiutato da Meta per il numero ${connectionLabel(connection)} (utente ${connection.user_id}).`
  )
}

const RECEIVING_INACTIVE_REASON = "Meta non ha confermato l'indirizzo di ricezione della dashboard: nuovo tentativo al prossimo controllo."

/**
 * Stato della ricezione degli eventi, con l'ora del cambio e l'avviso quando non e' attiva. Il cliente vede un
 * motivo in italiano; il dettaglio tecnico (`detail`) va solo nel log e all'amministratore.
 */
export async function setReceiving(
  admin: SupabaseClient,
  connection: Pick<ServerConnection, 'id' | 'user_id' | 'receiving' | 'display_phone_number' | 'phone_number_id'>,
  receiving: 'off' | 'active' | 'inactive',
  detail: string | null
) {
  const now = new Date().toISOString()
  if (detail) console.warn(`[whatsapp-receiving] connessione ${connection.id}: ${detail}`)
  const { error: updateError } = await admin
    .from('whatsapp_cloud_connections')
    .update({
      receiving,
      receiving_error: receiving === 'inactive' ? RECEIVING_INACTIVE_REASON : null,
      receiving_checked_at: now,
      ...(receiving !== connection.receiving ? { receiving_since: now } : {}),
    })
    .eq('id', connection.id)
  if (updateError) throw new Error(`Cannot update WhatsApp receiving: ${updateError.message}`)

  const key = `receiving:${connection.id}`
  if (receiving === 'inactive') {
    await openAlertForBoth(
      admin,
      {
        userId: connection.user_id,
        connectionId: connection.id,
        kind: 'receiving_inactive',
        message: `La ricezione dei messaggi del numero ${connectionLabel(connection)} non è attiva: la dashboard riprova in automatico.`,
        key,
      },
      `Indirizzo di ricezione non registrato per il numero ${connectionLabel(connection)}: ${detail ?? 'motivo sconosciuto'}.`
    )
  } else if (receiving === 'active') {
    await resolveAlertForBoth(admin, key)
  }
}
