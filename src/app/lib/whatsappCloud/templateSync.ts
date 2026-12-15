/**
 * Allineamento del registro dei template con Meta (TD7). Legge l'elenco completo dell'account WhatsApp, applica il
 * confronto di `templateReconcile`, toglie da Meta le versioni sostituite e avvisa ogni utente con una connessione
 * attiva sull'account. Lo usano il lavoro `templates` dell'orologio e il comando "Aggiorna ora".
 */

import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlert, resolveAlert } from './alerts'
import { campaignUsingTemplate } from './campaignUsage'
import { describeGraphError, graphFetch, isDefinitive, type GraphResult } from './graph'
import { connectionToken, markReauth, SERVER_COLUMNS, type ServerConnection } from './serverConnection'
import { LISTED_FIELDS, reconcile, statusNote, type ListedTemplate, type ReconcilePlan, type RegistryRow } from './templateReconcile'

const PENDING_EVERY_MS = 2 * 60 * 1000
const IDLE_EVERY_MS = 15 * 60 * 1000
const MAX_PAGES = 70
const BASE_CAP = 250
const VERIFIED_CAP = 6000

export const REGISTRY_COLUMNS =
  'id, waba_id, family_id, version, source, title, name, language, category, correct_category, status, rejected_reason, quality, meta_template_id, superseded_at'

type Page = { data?: ListedTemplate[]; paging?: { cursors?: { after?: string }; next?: string } }
export type SyncOutcome = { ok: true; count: number } | { ok: false; reason: string }

const later = (ms: number) => new Date(Date.now() + ms).toISOString()

/** Le connessioni attive dell'account, la piu' recente prima: il suo token serve a leggere, tutte ricevono gli avvisi. */
export async function activeConnections(admin: SupabaseClient, wabaId: string): Promise<ServerConnection[]> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select(SERVER_COLUMNS)
    .eq('waba_id', wabaId)
    .eq('status', 'active')
    .order('connected_at', { ascending: false, nullsFirst: false })
  if (error) throw new Error(`Cannot load WhatsApp connections: ${error.message}`)
  return ((data ?? []) as ServerConnection[]).filter((connection) => connection.access_token_enc)
}

async function recordAccount(admin: SupabaseClient, wabaId: string, patch: Record<string, unknown>) {
  const { error } = await admin.from('whatsapp_cloud_template_accounts').upsert({ waba_id: wabaId, ...patch }, { onConflict: 'waba_id' })
  if (error) throw new Error(`Cannot record WhatsApp template account: ${error.message}`)
}

/** L'elenco completo dei template dell'account, pagina per pagina. */
export async function readAll(token: string, wabaId: string): Promise<GraphResult<ListedTemplate[]>> {
  const all: ListedTemplate[] = []
  let after: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await graphFetch<Page>(`/${wabaId}/message_templates`, {
      token,
      query: { fields: LISTED_FIELDS, limit: '100', ...(after ? { after } : {}) },
    })
    if (!result.ok) return result
    all.push(...(result.data.data ?? []))
    after = result.data.paging?.next ? result.data.paging.cursors?.after : undefined
    if (!after) return { ok: true, data: all }
  }
  return { ok: false, error: { httpStatus: null, metaCode: null, metaSubcode: null, message: 'Elenco dei template oltre il numero di pagine previsto.' } }
}

export async function loadRegistry(admin: SupabaseClient, wabaId: string): Promise<RegistryRow[]> {
  const { data, error } = await admin.from('whatsapp_cloud_templates').select(REGISTRY_COLUMNS).eq('waba_id', wabaId)
  if (error) throw new Error(`Cannot load WhatsApp templates: ${error.message}`)
  return (data ?? []) as RegistryRow[]
}

async function updateRow(admin: SupabaseClient, id: string, patch: Record<string, unknown>) {
  const { error } = await admin.from('whatsapp_cloud_templates').update(patch).eq('id', id)
  if (error) throw new Error(`Cannot update WhatsApp template: ${error.message}`)
}

async function applyPlan(admin: SupabaseClient, plan: ReconcilePlan) {
  for (const update of plan.updates) await updateRow(admin, update.id, update.patch)
  for (const row of plan.inserts) {
    const { error } = await admin.from('whatsapp_cloud_templates').insert(row)
    // Un altro giro ha gia' adottato lo stesso template.
    if (error && error.code !== '23505') throw new Error(`Cannot adopt WhatsApp template: ${error.message}`)
  }
}

/** Toglie da Meta una lingua di un template, per identificativo e nome. */
export function deleteOnMeta(token: string, wabaId: string, metaId: string, name: string) {
  return graphFetch<{ success?: boolean }>(`/${wabaId}/message_templates`, { method: 'DELETE', token, query: { hsm_id: metaId, name } })
}

/**
 * Versioni sostituite: segnate e tolte da Meta. Se Meta non risponde, il prossimo giro riprova; una versione usata da
 * una campagna non conclusa resta su Meta e si toglie al primo giro dopo la fine della campagna.
 */
async function applySupersede(admin: SupabaseClient, token: string, wabaId: string, plan: ReconcilePlan) {
  for (const item of plan.supersede) {
    await updateRow(admin, item.id, item.patch)
    if (!item.deleteOnMeta) continue
    if (await campaignUsingTemplate(admin, item.id)) continue
    const result = await deleteOnMeta(token, wabaId, item.metaId, item.name)
    if (result.ok) await updateRow(admin, item.id, { status: 'deleted', status_note: `${item.patch.status_note} ${statusNote('deleted', null)}` })
    else console.warn(`[whatsapp-templates] versione sostituita ${item.name} non tolta da Meta: ${describeGraphError(result.error)}`)
  }
}

/** Ogni avviso a ogni utente con una connessione attiva sull'account, una volta sola finche' resta aperto. */
async function notify(admin: SupabaseClient, connections: ServerConnection[], plan: ReconcilePlan) {
  const byUser = new Map<string, ServerConnection>()
  for (const connection of connections) if (!byUser.has(connection.user_id)) byUser.set(connection.user_id, connection)
  for (const alert of plan.alerts) {
    for (const [userId, connection] of byUser) {
      if (alert.resolveKey) await resolveAlert(admin, `${alert.resolveKey}:${userId}`)
      await openAlert(admin, { userId, connectionId: connection.id, kind: 'template', severity: alert.severity, message: alert.message, key: `${alert.key}:${userId}` })
    }
  }
}

/** Allinea un account con Meta. Se Meta non risponde resta l'ultimo stato noto, con l'ora dell'ultimo controllo riuscito. */
export async function syncAccount(admin: SupabaseClient, wabaId: string): Promise<SyncOutcome> {
  const now = new Date().toISOString()
  const connections = await activeConnections(admin, wabaId)
  const connection = connections[0]
  if (!connection) {
    await recordAccount(admin, wabaId, { last_attempt_at: now, last_error: 'nessuna connessione attiva', next_sync_at: later(IDLE_EVERY_MS) })
    return { ok: false, reason: "Nessun numero collegato attivo su questo account WhatsApp." }
  }

  const token = connectionToken(connection)
  const listed = await readAll(token, wabaId)
  if (!listed.ok) {
    if (listed.error.metaCode === 190) await markReauth(admin, connection)
    console.warn(`[whatsapp-templates] lettura non riuscita (account ${wabaId}): ${describeGraphError(listed.error)}`)
    await recordAccount(admin, wabaId, {
      last_attempt_at: now,
      last_error: describeGraphError(listed.error).slice(0, 300),
      next_sync_at: later(isDefinitive(listed.error) ? IDLE_EVERY_MS : PENDING_EVERY_MS),
    })
    return { ok: false, reason: "Meta non ha risposto: resta l'ultimo stato noto. Riprovare tra qualche minuto." }
  }

  const plan = reconcile(wabaId, await loadRegistry(admin, wabaId), listed.data, now, randomUUID)
  await applyPlan(admin, plan)
  await applySupersede(admin, token, wabaId, plan)
  await notify(admin, connections, plan)
  await recordAccount(admin, wabaId, {
    last_attempt_at: now,
    last_success_at: now,
    last_error: null,
    template_count: plan.count,
    ...(plan.count > BASE_CAP ? { template_cap: VERIFIED_CAP } : {}),
    next_sync_at: later(plan.hasPending ? PENDING_EVERY_MS : IDLE_EVERY_MS),
  })
  return { ok: true, count: plan.count }
}

/** Il prossimo giro di un account arriva prima: dopo un invio a Meta, per vedere presto l'esito. */
export async function syncSoon(admin: SupabaseClient, wabaId: string) {
  await recordAccount(admin, wabaId, { next_sync_at: later(PENDING_EVERY_MS) })
}

/** Gli account con connessioni attive e allineamento scaduto, i piu' vecchi prima. */
export async function syncDueAccounts(admin: SupabaseClient, options: { deadline: number; limit: number }) {
  const { data: connections, error } = await admin.from('whatsapp_cloud_connections').select('waba_id').eq('status', 'active')
  if (error) throw new Error(`Cannot list WhatsApp connections: ${error.message}`)
  const wabaIds = [...new Set((connections ?? []).map((row) => row.waba_id as string))]
  if (!wabaIds.length) return 0

  const { data: accounts, error: accountsError } = await admin
    .from('whatsapp_cloud_template_accounts')
    .select('waba_id, next_sync_at')
    .in('waba_id', wabaIds)
  if (accountsError) throw new Error(`Cannot list WhatsApp template accounts: ${accountsError.message}`)
  const next = new Map((accounts ?? []).map((row) => [row.waba_id as string, new Date(row.next_sync_at as string).getTime()]))
  const due = wabaIds
    .filter((id) => (next.get(id) ?? 0) <= Date.now())
    .sort((a, b) => (next.get(a) ?? 0) - (next.get(b) ?? 0))
    .slice(0, options.limit)

  let synced = 0
  for (const wabaId of due) {
    if (Date.now() > options.deadline) break
    try {
      if ((await syncAccount(admin, wabaId)).ok) synced++
    } catch (syncError) {
      const message = (syncError as Error).message
      console.error(`[whatsapp-templates] allineamento non riuscito (account ${wabaId}): ${message}`)
      await recordAccount(admin, wabaId, { last_attempt_at: new Date().toISOString(), last_error: message.slice(0, 300), next_sync_at: later(IDLE_EVERY_MS) })
    }
  }
  return synced
}
