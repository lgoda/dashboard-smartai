/**
 * Controllo periodico di numero e account su Meta: cio' che gli eventi non portano all'indirizzo dedicato
 * (stato, qualita', limite, possibilita' di inviare, revisione dell'account) e la presenza dell'indirizzo stesso.
 * Tre letture per connessione ogni 15 minuti: dodici l'ora, contro le 200 consentite per account.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlert, resolveAlert } from './alerts'
import { describeGraphError, graphFetch, isDefinitive, type GraphError } from './graph'
import { requestHistory } from './history'
import { connectionLabel, connectionToken, loadConnection, markReauth, SERVER_COLUMNS, type ServerConnection } from './serverConnection'
import { ensureReceiving } from './subscription'

const CHECK_EVERY_MS = 15 * 60 * 1000
const DISCONNECTED = ['DISCONNECTED', 'DELETED', 'BANNED']

type Entity = { entity_type?: string; can_send_message?: string; errors?: unknown[]; additional_info?: unknown[] }
type PhoneHealth = {
  status?: string
  quality_rating?: string
  is_on_biz_app?: boolean
  whatsapp_business_manager_messaging_limit?: string
  health_status?: { can_send_message?: string; entities?: Entity[] }
}
type WabaHealth = { account_review_status?: string; health_status?: { can_send_message?: string; entities?: Entity[] } }

function problems(entities: Entity[] | undefined) {
  return (entities ?? [])
    .filter((e) => e.can_send_message && e.can_send_message !== 'AVAILABLE')
    .map((e) => ({ entity: e.entity_type, canSend: e.can_send_message, errors: e.errors ?? [], info: e.additional_info ?? [] }))
}

async function alertIf(admin: SupabaseClient, connection: ServerConnection, condition: boolean, kind: string, message: string, severity: 'warning' | 'critical') {
  const key = `${kind}:${connection.id}`
  if (condition) await openAlert(admin, { userId: connection.user_id, connectionId: connection.id, kind, severity, message, key })
  else await resolveAlert(admin, key)
}

/** Segna il controllo come fatto anche quando non riesce: una connessione rotta non torna in testa a ogni giro. */
async function touchChecked(admin: SupabaseClient, connectionId: string) {
  const { error } = await admin.from('whatsapp_cloud_connections').update({ health_checked_at: new Date().toISOString() }).eq('id', connectionId)
  if (error) throw new Error(`Cannot update WhatsApp health: ${error.message}`)
}

/** Lettura rifiutata da Meta (4xx): non si sistema da sola, avviso all'amministratore. Rete e 5xx solo nel log. */
async function reportReadError(admin: SupabaseClient, connection: ServerConnection, error: GraphError) {
  console.warn(`[whatsapp-health] lettura non riuscita (connessione ${connection.id}): ${describeGraphError(error)}`)
  if (!isDefinitive(error)) return
  await openAlert(admin, {
    userId: null,
    connectionId: connection.id,
    kind: 'health_read',
    severity: 'warning',
    message: `Controllo del numero ${connectionLabel(connection)} (cliente ${connection.user_id}) rifiutato da Meta: ${describeGraphError(error)}.`,
    key: `health-read:${connection.id}`,
  })
}

/** Legge salute e stato da Meta, aggiorna la connessione, apre o chiude gli avvisi, ripara l'indirizzo dedicato. */
export async function checkConnection(admin: SupabaseClient, connection: ServerConnection) {
  const token = connectionToken(connection)
  const phone = await graphFetch<PhoneHealth>(`/${connection.phone_number_id}`, {
    token,
    query: { fields: 'status,quality_rating,is_on_biz_app,whatsapp_business_manager_messaging_limit,health_status' },
  })
  if (!phone.ok && phone.error.metaCode === 190) return markReauth(admin, connection)
  const waba = await graphFetch<WabaHealth>(`/${connection.waba_id}`, { token, query: { fields: 'account_review_status,health_status' } })
  if (!waba.ok && waba.error.metaCode === 190) return markReauth(admin, connection)

  const readError = !phone.ok ? phone.error : !waba.ok ? waba.error : null
  if (readError) await reportReadError(admin, connection, readError)
  else await resolveAlert(admin, `health-read:${connection.id}`)
  if (!phone.ok) return touchChecked(admin, connection.id)

  const p = phone.data
  const canSend = p.health_status?.can_send_message ?? null
  const disconnected = DISCONNECTED.includes(p.status ?? '')
  const { error } = await admin
    .from('whatsapp_cloud_connections')
    .update({
      can_send: canSend,
      quality_rating: p.quality_rating ?? null,
      messaging_limit: p.whatsapp_business_manager_messaging_limit ?? null,
      phone_status: p.status ?? null,
      // Se l'account non si legge, il dato precedente resta.
      ...(waba.ok ? { account_review_status: waba.data.account_review_status ?? null } : {}),
      health_errors: [...problems(p.health_status?.entities), ...(waba.ok ? problems(waba.data.health_status?.entities) : [])],
      health_checked_at: new Date().toISOString(),
      ...(disconnected ? { status: 'disconnected', last_error: `Meta riporta il numero come ${p.status}.` } : {}),
    })
    .eq('id', connection.id)
  if (error) throw new Error(`Cannot update WhatsApp health: ${error.message}`)

  const label = connectionLabel(connection)
  await alertIf(admin, connection, disconnected, 'disconnected', `Il numero ${label} non è più collegato a WhatsApp (${p.status}): ricollegarlo.`, 'critical')
  await alertIf(admin, connection, canSend === 'BLOCKED', 'blocked', `Meta ha bloccato gli invii del numero ${label}: gli invii sono sospesi.`, 'critical')
  await alertIf(admin, connection, canSend === 'LIMITED', 'limited', `Meta ha limitato gli invii del numero ${label}.`, 'warning')
  await alertIf(admin, connection, p.quality_rating === 'RED', 'quality', `La qualità del numero ${label} è bassa: Meta può limitarne gli invii.`, 'warning')
  await alertIf(admin, connection, p.is_on_biz_app === false, 'coexistence', `Il numero ${label} non risulta più sull'app WhatsApp Business del telefono.`, 'warning')
  if (disconnected) return

  if (connection.receiving !== 'off' && (await ensureReceiving(admin, connection)) === 'reauth') return
  const fresh = await loadConnection(admin, connection.id)
  if (fresh) await requestHistory(admin, fresh)
}

/** Le connessioni attive con il controllo scaduto, le piu' vecchie prima. */
export async function checkDueConnections(admin: SupabaseClient, options: { deadline: number; limit: number }) {
  const due = new Date(Date.now() - CHECK_EVERY_MS).toISOString()
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(SERVER_COLUMNS)
    .eq('status', 'active')
    .or(`health_checked_at.is.null,health_checked_at.lt."${due}"`)
    .order('health_checked_at', { ascending: true, nullsFirst: true })
    .limit(options.limit)
  if (error) throw new Error(`Cannot list WhatsApp connections: ${error.message}`)
  let checked = 0
  for (const connection of (data ?? []) as ServerConnection[]) {
    if (Date.now() > options.deadline) break
    try {
      await checkConnection(admin, connection)
      checked++
    } catch (checkError) {
      console.error(`[whatsapp-health] controllo non riuscito (connessione ${connection.id}): ${(checkError as Error).message}`)
      await touchChecked(admin, connection.id)
    }
  }
  return checked
}
