/**
 * Pulizia giornaliera: messaggi oltre il periodo di conservazione del cliente (con i loro file), file dei media oltre
 * il loro periodo, elementi d'ingresso elaborati, contatori e avvisi chiusi vecchi. A blocchi, entro il tempo dato.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { removeStoredFiles } from './contacts'
import { DEFAULT_SETTINGS } from './settings'

const DAY_MS = 24 * 60 * 60 * 1000
/** Gli id viaggiano nell'indirizzo della richiesta (`in`): 100 UUID restano sotto i 4 KB. */
const BATCH = 100

type Rule = { userId: string | null; messageCutoff: string; mediaCutoff: string }

function monthsAgo(months: number): string {
  const date = new Date()
  date.setMonth(date.getMonth() - months)
  return date.toISOString()
}

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString()

/** Una regola per ogni cliente con impostazioni proprie, piu' quella predefinita per tutti gli altri. */
async function rules(admin: SupabaseClient): Promise<{ list: Rule[]; customUsers: string[] }> {
  const { data, error } = await admin.from('whatsapp_cloud_settings').select('user_id, message_retention_months, media_retention_days')
  if (error) throw new Error(`Cannot load WhatsApp settings: ${error.message}`)
  const custom = (data ?? []).map((row) => ({
    userId: row.user_id as string,
    messageCutoff: monthsAgo(row.message_retention_months as number),
    mediaCutoff: daysAgo(row.media_retention_days as number),
  }))
  const fallback = { userId: null, messageCutoff: monthsAgo(DEFAULT_SETTINGS.messageRetentionMonths), mediaCutoff: daysAgo(DEFAULT_SETTINGS.mediaRetentionDays) }
  return { list: [...custom, fallback], customUsers: custom.map((r) => r.userId) }
}

/** Filtro sugli utenti della regola: uno solo, oppure tutti tranne quelli con impostazioni proprie. */
function userFilter(rule: Rule, customUsers: string[]): [string, string, string] | null {
  if (rule.userId) return ['user_id', 'eq', rule.userId]
  return customUsers.length > 0 ? ['user_id', 'not.in', `(${customUsers.join(',')})`] : null
}

async function purgeMessages(admin: SupabaseClient, rule: Rule, customUsers: string[], deadline: number): Promise<number> {
  const scope = userFilter(rule, customUsers)
  let removed = 0
  while (Date.now() < deadline) {
    let query = admin.from('whatsapp_cloud_messages').select('id').lt('occurred_at', rule.messageCutoff)
    if (scope) query = query.filter(...scope)
    const { data, error } = await query.limit(BATCH)
    if (error) throw new Error(`Cannot list old WhatsApp messages: ${error.message}`)
    const ids = (data ?? []).map((r) => r.id as string)
    if (ids.length === 0) break
    const { data: media, error: mediaError } = await admin.from('whatsapp_cloud_media').select('storage_path').in('message_id', ids).not('storage_path', 'is', null)
    if (mediaError) throw new Error(`Cannot list old WhatsApp media: ${mediaError.message}`)
    await removeStoredFiles(admin, (media ?? []).map((m) => m.storage_path as string))
    const { error: deleteError } = await admin.from('whatsapp_cloud_messages').delete().in('id', ids)
    if (deleteError) throw new Error(`Cannot delete old WhatsApp messages: ${deleteError.message}`)
    removed += ids.length
  }
  return removed
}

async function purgeMedia(admin: SupabaseClient, rule: Rule, customUsers: string[], deadline: number): Promise<number> {
  const scope = userFilter(rule, customUsers)
  let removed = 0
  while (Date.now() < deadline) {
    let query = admin.from('whatsapp_cloud_media').select('id, storage_path').eq('status', 'stored').lt('created_at', rule.mediaCutoff)
    if (scope) query = query.filter(...scope)
    const { data, error } = await query.limit(BATCH)
    if (error) throw new Error(`Cannot list old WhatsApp media: ${error.message}`)
    const rows = data ?? []
    if (rows.length === 0) break
    await removeStoredFiles(admin, rows.map((r) => r.storage_path as string).filter(Boolean))
    const { error: updateError } = await admin
      .from('whatsapp_cloud_media')
      .update({ status: 'expired', storage_path: null, last_error: 'File eliminato alla scadenza del periodo di conservazione.' })
      .in('id', rows.map((r) => r.id as string))
    if (updateError) throw new Error(`Cannot expire WhatsApp media: ${updateError.message}`)
    removed += rows.length
  }
  return removed
}

async function purgeHousekeeping(admin: SupabaseClient) {
  const steps = [
    admin.from('whatsapp_cloud_webhook_events').delete().in('status', ['done', 'ignored']).lt('processed_at', daysAgo(7)),
    admin.from('whatsapp_cloud_webhook_events').delete().eq('status', 'failed').lt('received_at', daysAgo(30)),
    admin.from('whatsapp_cloud_webhook_ignored').delete().lt('day', daysAgo(30).slice(0, 10)),
    admin.from('whatsapp_cloud_alerts').delete().lt('resolved_at', daysAgo(90)),
  ]
  for (const step of steps) {
    const { error } = await step
    if (error) throw new Error(`Cannot clean WhatsApp tables: ${error.message}`)
  }
}

export async function runRetention(admin: SupabaseClient, deadline: number) {
  const { list, customUsers } = await rules(admin)
  let messages = 0
  let media = 0
  for (const rule of list) {
    messages += await purgeMessages(admin, rule, customUsers, deadline)
    media += await purgeMedia(admin, rule, customUsers, deadline)
  }
  await purgeHousekeeping(admin)
  return { messages, media, complete: Date.now() < deadline }
}
