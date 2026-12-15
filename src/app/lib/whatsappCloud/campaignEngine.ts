/**
 * Il motore delle campagne dirette (CD2), un lavoro dell'orologio di sistema. A ogni giro:
 * - riporta in ordine gli invii interrotti a meta' (AC22, AC23);
 * - fa partire le campagne programmate, riprende le pause per limite di messaggistica, chiude le scadute;
 * - per ogni campagna dovuta prova un solo invio, con presa in carico atomica in Postgres (AC16, AC21).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { campaignAction, MARKETING_RETRY_HOURS, PAUSES, retryDelayMinutes, type PauseInfo, type SendResult } from './campaignErrors'
import { tierLimit } from './campaignReadiness'
import { evaluateThresholds, readMessageState, RECIPIENT_COLUMNS, recipientPatch, updateRecipient, type RecipientRow } from './campaignRecipients'
import {
  autoPause,
  CAMPAIGN_COLUMNS,
  campaignTemplate,
  completeCampaign,
  expireCampaign,
  loadCampaignConnection,
  resumeAfterLimit,
  scheduleOf,
  startScheduled,
  type CampaignConnection,
  type CampaignRow,
} from './campaigns'
import { isSendable, localDayStart, nextDayWindowStart, nextWindowStart, pickInterval } from './campaignSchedule'
import { campaignValues } from './campaignValues'
import { sendMessage, type SendOutcome } from './send'
import { sendSlots } from './templateModel'
import type { TemplateRow } from './templates'

const RECIPIENTS = 'whatsapp_cloud_campaign_recipients'
const CAMPAIGNS = 'whatsapp_cloud_campaigns'
/** Una funzione dura al massimo 60 secondi: oltre i 3 minuti un "in invio" e' certamente interrotto. */
const STALE_CLAIM_MS = 3 * 60 * 1000
const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * MINUTE_MS

type Result = 'sent' | 'failed' | 'paused' | 'waiting' | 'busy' | 'empty' | 'other'

const campaignQuery = (admin: SupabaseClient) => admin.from(CAMPAIGNS).select(CAMPAIGN_COLUMNS)
type CampaignQuery = ReturnType<typeof campaignQuery>

async function campaigns(admin: SupabaseClient, filter: (q: CampaignQuery) => CampaignQuery, limit: number): Promise<CampaignRow[]> {
  const { data, error } = await filter(campaignQuery(admin)).limit(limit)
  if (error) throw new Error(`Cannot list WhatsApp campaigns: ${error.message}`)
  return (data ?? []) as unknown as CampaignRow[]
}

// ---------------------------------------------------------------- manutenzione

/**
 * "In invio" da oltre 3 minuti: senza un messaggio con la sua chiave la richiesta a Meta non e' mai partita e il
 * contatto torna in coda; con il messaggio, l'esito e' quello del messaggio (incerto se Meta non ha risposto).
 */
export async function recoverStale(admin: SupabaseClient, now: Date): Promise<number> {
  const { data, error } = await admin
    .from(RECIPIENTS)
    .select(RECIPIENT_COLUMNS)
    .eq('status', 'sending')
    .lt('last_attempt_at', new Date(now.getTime() - STALE_CLAIM_MS).toISOString())
    .limit(50)
  if (error) throw new Error(`Cannot list stale WhatsApp campaign sends: ${error.message}`)
  for (const r of (data ?? []) as unknown as RecipientRow[]) {
    const { data: message, error: messageError } = await admin
      .from('whatsapp_cloud_messages')
      .select('id')
      .eq('user_id', r.user_id)
      .eq('idempotency_key', `campaign:${r.id}:${r.claims}`)
      .maybeSingle()
    if (messageError) throw new Error(`Cannot load WhatsApp message: ${messageError.message}`)
    const state = message ? await readMessageState(admin, message.id as string) : null
    const patch = state ? { ...recipientPatch(state), attempts: r.attempts + 1 } : { status: 'queued' }
    const { error: updateError } = await admin.from(RECIPIENTS).update(patch).eq('id', r.id).eq('status', 'sending')
    if (updateError) throw new Error(`Cannot recover WhatsApp campaign send: ${updateError.message}`)
  }
  return (data ?? []).length
}

async function housekeeping(admin: SupabaseClient, now: Date) {
  const at = now.toISOString()
  for (const c of await campaigns(admin, (q) => q.not('end_at', 'is', null).lte('end_at', at).in('status', ['scheduled', 'active', 'paused', 'auto_paused']), 20)) {
    await expireCampaign(admin, c)
  }
  for (const c of await campaigns(admin, (q) => q.eq('status', 'scheduled').lte('next_send_at', at), 10)) await startScheduled(admin, c, now)
  for (const c of await campaigns(admin, (q) => q.eq('status', 'auto_paused').eq('pause_code', 'messaging_limit').lte('paused_until', at), 20)) {
    await resumeAfterLimit(admin, c, now)
  }
}

// ---------------------------------------------------------------- controlli prima dell'invio

function connectionPause(c: CampaignConnection | null): PauseInfo | null {
  if (!c || c.status === 'disconnected') return PAUSES.connection
  if (c.status === 'error') return PAUSES.reauth
  if (c.sending_disabled_at) return PAUSES.sending_disabled
  if (c.can_send === 'BLOCKED') return PAUSES.meta_blocked
  if (c.receiving !== 'active') return PAUSES.receiving
  return null
}

async function setNextSend(admin: SupabaseClient, c: CampaignRow, at: Date) {
  const { error } = await admin.from(CAMPAIGNS).update({ next_send_at: at.toISOString() }).eq('id', c.id).eq('status', 'active')
  if (error) throw new Error(`Cannot update WhatsApp campaign: ${error.message}`)
}

async function attemptedSince(admin: SupabaseClient, campaignId: string, since: Date): Promise<number> {
  const { count, error } = await admin.from(RECIPIENTS).select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId).gte('last_attempt_at', since.toISOString())
  if (error) throw new Error(`Cannot count WhatsApp campaign sends: ${error.message}`)
  return count ?? 0
}

/**
 * Guardia preventiva del limite di messaggistica (CD8): template in uscita non falliti nelle ultime 24 ore da tutti i
 * numeri dello stesso account, contro il livello letto da Meta. Conta i messaggi, non le persone: si ferma un po'
 * prima, mai dopo.
 */
async function messagingLimitReached(admin: SupabaseClient, connection: CampaignConnection, now: Date): Promise<boolean> {
  const tier = tierLimit(connection.messaging_limit)
  if (tier === null || tier === Infinity) return false
  const { data: ids, error } = await admin.from('whatsapp_cloud_connections').select('id').eq('waba_id', connection.waba_id)
  if (error) throw new Error(`Cannot list WhatsApp connections: ${error.message}`)
  const { count, error: countError } = await admin
    .from('whatsapp_cloud_messages')
    .select('id', { count: 'exact', head: true })
    .in('connection_id', (ids ?? []).map((r) => r.id as string))
    .eq('direction', 'out')
    .eq('type', 'template')
    .neq('status', 'failed')
    .gt('created_at', new Date(now.getTime() - DAY_MS).toISOString())
  if (countError) throw new Error(`Cannot count WhatsApp messages: ${countError.message}`)
  return (count ?? 0) >= tier
}

/** Coda vuota: si aspetta il primo ritentativo, o gli invii in corso, altrimenti la campagna e' completata. */
async function afterEmpty(admin: SupabaseClient, c: CampaignRow, now: Date) {
  const { data, error } = await admin
    .from(RECIPIENTS)
    .select('retry_at')
    .eq('campaign_id', c.id)
    .eq('status', 'queued')
    .not('retry_at', 'is', null)
    .order('retry_at', { ascending: true })
    .limit(1)
  if (error) throw new Error(`Cannot load WhatsApp campaign retries: ${error.message}`)
  if (data?.[0]) return setNextSend(admin, c, new Date(data[0].retry_at as string))
  const { count, error: countError } = await admin.from(RECIPIENTS).select('id', { count: 'exact', head: true }).eq('campaign_id', c.id).eq('status', 'sending')
  if (countError) throw new Error(`Cannot count WhatsApp campaign sends: ${countError.message}`)
  if ((count ?? 0) > 0) return setNextSend(admin, c, new Date(now.getTime() + MINUTE_MS))
  await completeCampaign(admin, c)
}

// ---------------------------------------------------------------- invio

function toSendResult(outcome: SendOutcome): SendResult {
  if (outcome.ok) return { ok: true }
  const metaCode = outcome.message?.error_code
  return { ok: false, code: outcome.code, error: outcome.error, metaCode: typeof metaCode === 'number' ? metaCode : null }
}

/** L'esito dell'invio sul destinatario e sulla campagna (CD6). */
export async function applyOutcome(admin: SupabaseClient, c: CampaignRow, r: RecipientRow, outcome: SendOutcome, now: Date): Promise<Result> {
  const action = campaignAction(toSendResult(outcome))
  const messageId = (outcome.message?.id as string | undefined) ?? null
  const contactId = (outcome.message?.contact_id as string | undefined) ?? null
  const attempts = r.attempts + 1
  const at = now.toISOString()
  const failed = (reason: string, code: number | null) => ({ status: 'failed', failed_at: at, error_code: code, error_reason: reason, retry_at: null })

  switch (action.kind) {
    case 'sent':
    case 'uncertain': {
      const state = messageId ? await readMessageState(admin, messageId) : null
      await updateRecipient(admin, r.id, state ? { ...recipientPatch(state), attempts } : { status: action.kind, sent_at: at, attempts })
      break
    }
    case 'excluded':
      await updateRecipient(admin, r.id, { status: 'excluded', excluded_reason: action.reason })
      return 'other'
    case 'failed':
      await updateRecipient(admin, r.id, { ...failed(action.reason, action.code), message_id: messageId, contact_id: contactId, attempts: messageId ? attempts : r.attempts })
      break
    case 'retry': {
      const delay = retryDelayMinutes(attempts)
      const patch = delay === null
        ? failed(action.reason, action.code)
        : { status: 'queued', retry_at: new Date(now.getTime() + delay * MINUTE_MS).toISOString(), error_code: action.code, error_reason: action.reason }
      await updateRecipient(admin, r.id, { ...patch, message_id: messageId, contact_id: contactId, attempts })
      break
    }
    case 'retry_24h': {
      const patch = r.marketing_retry_used
        ? failed(action.reason, action.code)
        : { status: 'queued', retry_at: new Date(now.getTime() + MARKETING_RETRY_HOURS * 60 * MINUTE_MS).toISOString(), marketing_retry_used: true, error_code: action.code, error_reason: action.reason }
      await updateRecipient(admin, r.id, { ...patch, message_id: messageId, contact_id: contactId, attempts })
      break
    }
    case 'stop':
      await updateRecipient(admin, r.id, { status: 'queued', retry_at: null })
      await autoPause(admin, c, action.pause)
      return 'paused'
    case 'messaging_limit':
      await updateRecipient(admin, r.id, { status: 'queued', retry_at: null })
      await autoPause(admin, c, PAUSES.messaging_limit, nextDayWindowStart(now, scheduleOf(c)) ?? new Date(now.getTime() + DAY_MS))
      return 'paused'
    case 'later':
      await updateRecipient(admin, r.id, { status: 'queued', retry_at: new Date(now.getTime() + 5 * MINUTE_MS).toISOString() })
      return 'other'
  }
  await evaluateThresholds(admin, c)
  return action.kind === 'sent' ? 'sent' : 'failed'
}

async function sendOne(admin: SupabaseClient, c: CampaignRow, template: TemplateRow, r: RecipientRow, now: Date): Promise<Result> {
  const { values, missing } = campaignValues(c.variable_map, sendSlots(template.content), r)
  if (missing.length) {
    await updateRecipient(admin, r.id, { status: 'failed', failed_at: now.toISOString(), error_code: null, error_reason: `Dati mancanti: ${missing.join(', ')} senza valore né riserva.` })
    return 'failed'
  }
  const outcome = await sendMessage(admin, {
    userId: c.user_id,
    connectionId: c.connection_id,
    phone: r.phone_e164,
    template: { id: template.id, variables: values },
    origin: 'campaign',
    idempotencyKey: `campaign:${r.id}:${r.claims}`,
    campaignId: c.id,
  })
  return applyOutcome(admin, c, r, outcome, now)
}

/** Un giro per una campagna dovuta: controlli, presa in carico di un destinatario, invio. */
export async function runCampaign(admin: SupabaseClient, c: CampaignRow, now: Date): Promise<Result> {
  const connection = await loadCampaignConnection(admin, c.connection_id)
  const stop = connectionPause(connection)
  if (stop || !connection) return (await autoPause(admin, c, stop ?? PAUSES.connection)) ? 'paused' : 'other'
  const template = await campaignTemplate(admin, c, connection)
  if (!template || template.status !== 'approved' || !template.supported) return (await autoPause(admin, c, PAUSES.template)) ? 'paused' : 'other'

  const s = scheduleOf(c)
  if (!isSendable(now, s)) {
    await setNextSend(admin, c, nextWindowStart(now, s) ?? new Date(now.getTime() + DAY_MS))
    return 'waiting'
  }
  if ((await attemptedSince(admin, c.id, localDayStart(now, c.timezone))) >= c.daily_limit) {
    await setNextSend(admin, c, nextDayWindowStart(now, s) ?? new Date(now.getTime() + DAY_MS))
    return 'waiting'
  }
  if (await messagingLimitReached(admin, connection, now)) {
    await autoPause(admin, c, PAUSES.messaging_limit, nextDayWindowStart(now, s) ?? new Date(now.getTime() + DAY_MS))
    return 'paused'
  }
  if (template.category !== c.template_category) {
    const { error } = await admin.from(CAMPAIGNS).update({ template_category: template.category }).eq('id', c.id)
    if (error) throw new Error(`Cannot update WhatsApp campaign: ${error.message}`)
  }

  const next = new Date(now.getTime() + pickInterval(s) * 1000)
  const { data, error } = await admin.rpc('whatsapp_cloud_campaign_claim', { p_campaign_id: c.id, p_now: now.toISOString(), p_next_send_at: next.toISOString() })
  if (error) throw new Error(`Cannot claim WhatsApp campaign recipient: ${error.message}`)
  const claim = data as { outcome: 'busy' | 'empty' | 'claimed'; recipient?: RecipientRow }
  if (claim.outcome === 'busy') return 'busy'
  if (claim.outcome === 'empty') {
    await afterEmpty(admin, c, now)
    return 'empty'
  }
  return sendOne(admin, c, template, claim.recipient as RecipientRow, now)
}

/** Il lavoro `campaigns` dell'orologio. La scadenza vale per l'inizio di ogni invio. */
export async function runCampaigns(admin: SupabaseClient, options: { deadline: number; limit: number }): Promise<string> {
  const start = new Date()
  const recovered = await recoverStale(admin, start)
  await housekeeping(admin, start)
  const due = await campaigns(admin, (q) => q.eq('status', 'active').lte('next_send_at', start.toISOString()).order('next_send_at', { ascending: true }), options.limit)
  const tally: Record<string, number> = {}
  for (const c of due) {
    if (Date.now() > options.deadline) break
    try {
      const result = await runCampaign(admin, c, new Date())
      tally[result] = (tally[result] ?? 0) + 1
    } catch (error) {
      tally.errori = (tally.errori ?? 0) + 1
      console.error(`[whatsapp-campaigns] campagna ${c.id} non riuscita: ${(error as Error).message}`)
    }
  }
  return `inviati ${tally.sent ?? 0}, falliti ${tally.failed ?? 0}, pause ${tally.paused ?? 0}, errori ${tally.errori ?? 0}, recuperati ${recovered}`
}
