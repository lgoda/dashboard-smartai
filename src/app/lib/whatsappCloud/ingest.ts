/**
 * Ingresso degli eventi: ogni elemento si lega alla connessione per numero (o, in mancanza, per account), si
 * registra in modo durevole e solo dopo si risponde a Meta. L'elaborazione parte dopo, da `processEvents`.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { checkClock } from './clock'
import { handleEchoItem, handleHistoryError, handleHistoryItem, handleMessageItem, handleStatusItem, type HandlerOutcome } from './eventHandlers'
import { downloadPendingMedia } from './media'
import { loadConnection, type ServerConnection } from './serverConnection'
import type { WebhookItem } from './webhookItems'

type ConnectionRef = { id: string; user_id: string; status: string; waba_id: string; phone_number_id: string; created_at: string }

/**
 * Per ogni numero (o account) la connessione: vince quella attiva, poi la piu' recente. Un numero scollegato non
 * archivia piu' nulla: i suoi eventi finiscono tra gli ignorati.
 */
async function connectionsFor(admin: SupabaseClient, items: WebhookItem[]) {
  const phones = [...new Set(items.map((i) => i.phoneNumberId).filter((v): v is string => !!v))]
  const wabas = [...new Set(items.filter((i) => !i.phoneNumberId).map((i) => i.wabaId))]
  const rows: ConnectionRef[] = []
  for (const [column, values] of [['phone_number_id', phones], ['waba_id', wabas]] as const) {
    if (values.length === 0) continue
    const { data, error } = await admin
      .from('whatsapp_cloud_connections')
      .select('id, user_id, status, waba_id, phone_number_id, created_at')
      .in(column, values)
    if (error) throw new Error(`Cannot load WhatsApp connections: ${error.message}`)
    rows.push(...((data ?? []) as ConnectionRef[]).filter((r) => r.status !== 'disconnected'))
  }
  const rank = (r: ConnectionRef) => `${r.status === 'active' ? 1 : 0}${r.created_at}`
  const pick = (matches: ConnectionRef[]) => matches.sort((a, b) => rank(b).localeCompare(rank(a)))[0] ?? null
  return (item: WebhookItem) =>
    item.phoneNumberId
      ? pick(rows.filter((r) => r.phone_number_id === item.phoneNumberId))
      : pick(rows.filter((r) => r.waba_id === item.wabaId))
}

/**
 * Registra gli elementi; gli elementi gia' visti non entrano di nuovo. Torna gli id dei nuovi, da elaborare
 * subito. Se la registrazione fallisce l'errore sale: la rotta non deve rispondere 200.
 */
export async function recordItems(admin: SupabaseClient, items: WebhookItem[]): Promise<number[]> {
  if (items.length === 0) return []
  const connectionOf = await connectionsFor(admin, items)
  const rows = []
  const ignored = new Map<string, number>()
  for (const item of items) {
    const connection = connectionOf(item)
    if (!connection) {
      const target = item.phoneNumberId ? `phone:${item.phoneNumberId}` : `waba:${item.wabaId}`
      ignored.set(target, (ignored.get(target) ?? 0) + 1)
      continue
    }
    rows.push({ connection_id: connection.id, user_id: connection.user_id, kind: item.kind, dedupe_key: item.dedupeKey, payload: item.payload })
  }
  for (const [target, count] of ignored) {
    const { error } = await admin.rpc('whatsapp_cloud_count_ignored', { p_target: target, p_count: count })
    if (error) throw new Error(`Cannot count ignored WhatsApp event: ${error.message}`)
  }
  const ids: number[] = []
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error } = await admin
      .from('whatsapp_cloud_webhook_events')
      .upsert(rows.slice(i, i + 200), { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id')
    if (error) throw new Error(`Cannot record WhatsApp events: ${error.message}`)
    ids.push(...(data ?? []).map((r) => r.id as number))
  }
  const touched = [...new Set(rows.map((r) => r.connection_id))]
  if (touched.length > 0) {
    const { error } = await admin.from('whatsapp_cloud_connections').update({ last_event_at: new Date().toISOString() }).in('id', touched)
    if (error) console.error(`[whatsapp-webhook] ultimo evento non aggiornato: ${error.message}`)
  }
  return ids
}

type EventRow = { id: number; connection_id: string; kind: string; payload: Record<string, unknown> }

async function handleEvent(admin: SupabaseClient, connection: ServerConnection, event: EventRow): Promise<HandlerOutcome> {
  if (event.kind === 'message') return handleMessageItem(admin, connection, event.payload)
  if (event.kind === 'status') return handleStatusItem(admin, connection, event.payload)
  if (event.kind === 'echo') return handleEchoItem(admin, connection, event.payload)
  if (event.kind === 'history') return handleHistoryItem(admin, connection, event.payload)
  if (event.kind === 'history_error') return handleHistoryError(admin, connection, event.payload)
  return 'ignored'
}

async function finish(admin: SupabaseClient, id: number, status: 'done' | 'ignored' | 'failed', lastError: string | null) {
  const { error } = await admin
    .from('whatsapp_cloud_webhook_events')
    .update({ status, processed_at: new Date().toISOString(), last_error: lastError })
    .eq('id', id)
  if (error) throw new Error(`Cannot close WhatsApp event: ${error.message}`)
}

/** Elementi presi in carico ma non elaborati per mancanza di tempo: tornano subito in attesa. */
async function release(admin: SupabaseClient, ids: number[]) {
  if (ids.length === 0) return
  const { error } = await admin.rpc('whatsapp_cloud_release_events', { p_ids: ids })
  if (error) throw new Error(`Cannot release WhatsApp events: ${error.message}`)
}

const BATCH = 10

/**
 * Elabora gli elementi presi in carico, uno alla volta: un elemento che fallisce resta "fallito" (da rielaborare)
 * e non ferma gli altri. Con `ids` solo quelli appena registrati; senza, anche i falliti da ritentare.
 * La scadenza vale per ogni elemento: oltre, i presi in carico restanti tornano in attesa.
 */
export async function processEvents(admin: SupabaseClient, options: { ids?: number[]; deadline: number }) {
  const connections = new Map<string, ServerConnection | null>()
  const chunks = options.ids ? Array.from({ length: Math.ceil(options.ids.length / BATCH) }, (_, i) => options.ids!.slice(i * BATCH, i * BATCH + BATCH)) : null
  let round = 0
  let processed = 0
  let failed = 0
  while (Date.now() < options.deadline) {
    const ids = chunks ? chunks[round++] : null
    if (chunks && !ids) break
    const { data, error } = await admin.rpc('whatsapp_cloud_claim_events', { p_limit: BATCH, p_ids: ids })
    if (error) throw new Error(`Cannot claim WhatsApp events: ${error.message}`)
    const events = (data ?? []) as EventRow[]
    if (events.length === 0 && !chunks) break
    for (const [index, event] of events.entries()) {
      if (Date.now() > options.deadline) {
        await release(admin, events.slice(index).map((e) => e.id))
        return { processed, failed }
      }
      if (!connections.has(event.connection_id)) connections.set(event.connection_id, await loadConnection(admin, event.connection_id))
      const connection = connections.get(event.connection_id)
      try {
        const outcome = connection ? await handleEvent(admin, connection, event) : 'ignored'
        await finish(admin, event.id, outcome, null)
        processed++
      } catch (handlerError) {
        const message = (handlerError as Error).message.slice(0, 500)
        console.error(`[whatsapp-events] elemento ${event.id} (${event.kind}) non elaborato: ${message}`)
        await finish(admin, event.id, 'failed', message)
        failed++
      }
    }
  }
  return { processed, failed }
}

/** Dopo la risposta a Meta: elabora i nuovi elementi, scarica i loro media e controlla che l'orologio giri. */
export async function afterWebhook(admin: SupabaseClient, ids: number[]) {
  const deadline = Date.now() + 45_000
  if (ids.length > 0) {
    await processEvents(admin, { ids, deadline })
    await downloadPendingMedia(admin, { deadline, limit: 5 })
  }
  await checkClock(admin)
}
