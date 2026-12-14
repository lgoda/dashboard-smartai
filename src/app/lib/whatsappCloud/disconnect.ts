/**
 * Scollegamento chiesto dal cliente, come in zenith-book: toglie l'iscrizione dell'app agli eventi dell'account
 * WhatsApp, cancella il token e segna la connessione `disconnected`, con la ricezione spenta e gli avvisi chiusi.
 * Non tocca l'app WhatsApp Business del telefono e non cancella messaggi, contatti o template: il numero si
 * ricollega con l'Embedded Signup. Se Meta non risponde si scollega lo stesso: il cliente ha chiesto di smettere.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { describeGraphError, graphFetch } from './graph'
import { connectionLabel, connectionToken, type ServerConnection } from './serverConnection'

/** Un altro numero attivo della dashboard sullo stesso account: l'iscrizione vale per l'account e serve a lui. */
async function accountInUse(admin: SupabaseClient, connection: ServerConnection): Promise<boolean> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select('id')
    .eq('waba_id', connection.waba_id)
    .eq('status', 'active')
    .neq('id', connection.id)
    .limit(1)
  if (error) throw new Error(`Cannot check WhatsApp account: ${error.message}`)
  return (data ?? []).length > 0
}

async function unsubscribe(admin: SupabaseClient, connection: ServerConnection) {
  if (!connection.access_token_enc || (await accountInUse(admin, connection))) return
  const result = await graphFetch(`/${connection.waba_id}/subscribed_apps`, { method: 'DELETE', token: connectionToken(connection) })
  if (!result.ok) console.warn(`[whatsapp-business] disiscrizione dagli eventi non riuscita (connessione ${connection.id}): ${describeGraphError(result.error)}`)
}

export async function disconnectConnection(admin: SupabaseClient, connection: ServerConnection) {
  await unsubscribe(admin, connection)
  const now = new Date().toISOString()
  const { error } = await admin
    .from('whatsapp_cloud_connections')
    .update({
      status: 'disconnected',
      access_token_enc: null,
      last_error: null,
      receiving: 'off',
      receiving_error: null,
      receiving_checked_at: now,
      ...(connection.receiving !== 'off' ? { receiving_since: now } : {}),
    })
    .eq('id', connection.id)
  if (error) throw new Error(`Cannot disconnect WhatsApp connection: ${error.message}`)

  const { error: alertsError } = await admin
    .from('whatsapp_cloud_alerts')
    .update({ resolved_at: now })
    .eq('connection_id', connection.id)
    .is('resolved_at', null)
  if (alertsError) throw new Error(`Cannot resolve WhatsApp alerts: ${alertsError.message}`)
  console.info(`[whatsapp-business] numero ${connectionLabel(connection)} scollegato dal cliente (connessione ${connection.id}, utente ${connection.user_id})`)
}
