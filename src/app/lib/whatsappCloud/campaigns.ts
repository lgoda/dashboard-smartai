/**
 * Le campagne dirette lato server: lettura con controllo del proprietario, creazione e modifica, controllo di
 * prontezza, cambi di stato (lancio, pausa, ripresa, eliminazione, riapertura) e pausa automatica con avviso. Le
 * tabelle non hanno policy: solo il server legge e scrive, ogni funzione riceve una campagna già verificata.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlertForBoth, resolveAlertForBoth } from './alerts'
import type { PauseInfo } from './campaignErrors'
import { FINAL_STATUSES } from './campaignLabels'
import { checkReadiness, type Readiness } from './campaignReadiness'
import { localDayStart, scheduleProblems, type ScheduleInput } from './campaignSchedule'
import { sanitizeMap, type VariableMap } from './campaignValues'
import { connectionLabel } from './serverConnection'
import { isMediaHeader, mediaFits } from './templateContent'
import { sendSlots } from './templateModel'
import { loadTemplate, type TemplateRow } from './templates'

const TABLE = 'whatsapp_cloud_campaigns'
export const CAMPAIGN_COLUMNS =
  'id, user_id, connection_id, name, status, template_id, template_category, variable_map, send_days, window_start, window_end, ' +
  'timezone, daily_limit, interval_min_seconds, interval_max_seconds, start_at, end_at, next_send_at, counting_since, ' +
  'last_attempt_at, pause_code, pause_reason, pause_fix, paused_at, paused_until, launched_at, completed_at, confirmations, ' +
  'source_campaign_id, created_at, updated_at'

export type CampaignStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'auto_paused' | 'completed' | 'expired' | 'deleted'

export type CampaignRow = {
  id: string
  user_id: string
  connection_id: string
  name: string
  status: CampaignStatus
  template_id: string | null
  template_category: string | null
  variable_map: VariableMap
  send_days: number[]
  window_start: string
  window_end: string
  timezone: string
  daily_limit: number
  interval_min_seconds: number
  interval_max_seconds: number
  start_at: string | null
  end_at: string | null
  next_send_at: string | null
  counting_since: string | null
  last_attempt_at: string | null
  pause_code: string | null
  pause_reason: string | null
  pause_fix: string | null
  paused_at: string | null
  paused_until: string | null
  launched_at: string | null
  completed_at: string | null
  confirmations: unknown[]
  source_campaign_id: string | null
  created_at: string
  updated_at: string
}

export type CampaignStats = {
  total: number
  by_status: Record<string, number>
  replied: number
  opted_out: number
  failed_by_reason: Array<{ reason: string; code: number | null; count: number }>
  excluded_by_reason: Array<{ reason: string; count: number }>
  attempted_today: number
  billable: Record<string, number>
  us_queued: number
  in_other_active: number
}

/** Cio' che serve della connessione per salute e prontezza, senza token. */
export type CampaignConnection = {
  id: string
  user_id: string
  waba_id: string
  phone_number_id: string
  display_phone_number: string | null
  status: string
  receiving: string
  can_send: string | null
  sending_disabled_at: string | null
  messaging_limit: string | null
}
const CONNECTION_COLUMNS = 'id, user_id, waba_id, phone_number_id, display_phone_number, status, receiving, can_send, sending_disabled_at, messaging_limit'

export type Failure = { ok: false; status: number; error: string; code?: string; readiness?: Readiness }
const fail = (status: number, error: string, code?: string): Failure => ({ ok: false, status, error, ...(code ? { code } : {}) })

/** Stati in cui la campagna puo' ancora inviare o essere lanciata. */
export const OPEN_STATUSES: CampaignStatus[] = ['draft', 'scheduled', 'active', 'paused', 'auto_paused']
const EDITABLE_MESSAGE: CampaignStatus[] = ['draft', 'paused', 'auto_paused']
const LAUNCHABLE: CampaignStatus[] = ['draft', 'paused', 'auto_paused']

export function scheduleOf(c: CampaignRow): ScheduleInput {
  return {
    sendDays: c.send_days,
    windowStart: c.window_start,
    windowEnd: c.window_end,
    timezone: c.timezone,
    dailyLimit: c.daily_limit,
    intervalMinSeconds: c.interval_min_seconds,
    intervalMaxSeconds: c.interval_max_seconds,
    startAt: c.start_at ? new Date(c.start_at) : null,
    endAt: c.end_at ? new Date(c.end_at) : null,
  }
}

// ---------------------------------------------------------------- lettura

/** La campagna dell'utente, eliminate escluse; null se non esiste o e' di un altro (AC40). */
export async function loadCampaign(admin: SupabaseClient, userId: string, id: string): Promise<CampaignRow | null> {
  const { data, error } = await admin.from(TABLE).select(CAMPAIGN_COLUMNS).eq('id', id).eq('user_id', userId).neq('status', 'deleted').maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp campaign: ${error.message}`)
  return data as unknown as CampaignRow | null
}

export async function loadCampaignById(admin: SupabaseClient, id: string): Promise<CampaignRow | null> {
  const { data, error } = await admin.from(TABLE).select(CAMPAIGN_COLUMNS).eq('id', id).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp campaign: ${error.message}`)
  return data as unknown as CampaignRow | null
}

export async function loadCampaignConnection(admin: SupabaseClient, connectionId: string): Promise<CampaignConnection | null> {
  const { data, error } = await admin.from('whatsapp_cloud_connections').select(CONNECTION_COLUMNS).eq('id', connectionId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp connection: ${error.message}`)
  return data as CampaignConnection | null
}

export async function campaignStats(admin: SupabaseClient, c: CampaignRow, now = new Date()): Promise<CampaignStats> {
  const { data, error } = await admin.rpc('whatsapp_cloud_campaign_stats', { p_campaign_id: c.id, p_day_start: localDayStart(now, c.timezone).toISOString() })
  if (error) throw new Error(`Cannot load WhatsApp campaign stats: ${error.message}`)
  return data as CampaignStats
}

/** Il template della campagna dal registro, solo se e' dell'account WhatsApp del suo numero. */
export async function campaignTemplate(admin: SupabaseClient, c: CampaignRow, connection: CampaignConnection | null): Promise<TemplateRow | null> {
  if (!c.template_id || !connection) return null
  return loadTemplate(admin, connection.waba_id, c.template_id)
}

export async function listCampaigns(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from(TABLE).select(CAMPAIGN_COLUMNS).eq('user_id', userId).neq('status', 'deleted').order('created_at', { ascending: false })
  if (error) throw new Error(`Cannot list WhatsApp campaigns: ${error.message}`)
  const rows = (data ?? []) as unknown as CampaignRow[]
  const connections = new Map<string, CampaignConnection | null>()
  for (const id of new Set(rows.map((r) => r.connection_id))) connections.set(id, await loadCampaignConnection(admin, id))
  return Promise.all(
    rows.map(async (c) => ({ campaign: c, stats: await campaignStats(admin, c), number: labelOf(connections.get(c.connection_id) ?? null) }))
  )
}

export const labelOf = (connection: CampaignConnection | null) => (connection ? connectionLabel(connection) : 'Numero non disponibile')

// ---------------------------------------------------------------- creazione e modifica

async function activeOwnConnection(admin: SupabaseClient, userId: string, connectionId: unknown): Promise<CampaignConnection | null> {
  if (typeof connectionId !== 'string') return null
  const connection = await loadCampaignConnection(admin, connectionId).catch(() => null)
  return connection && connection.user_id === userId && connection.status === 'active' ? connection : null
}

/** Nuova campagna in bozza su un numero attivo dell'utente; `sourceCampaignId` per quelle spostate da GHL. */
export async function createCampaign(
  admin: SupabaseClient,
  userId: string,
  input: { name: unknown; connectionId: unknown; sourceCampaignId?: string }
): Promise<{ ok: true; campaign: CampaignRow } | Failure> {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : ''
  if (!name) return fail(400, 'Dai un nome alla campagna.')
  const connection = await activeOwnConnection(admin, userId, input.connectionId)
  if (!connection) return fail(400, 'Scegli un tuo numero collegato e attivo.')
  const { data, error } = await admin
    .from(TABLE)
    .insert({ user_id: userId, connection_id: connection.id, name, created_by: userId, source_campaign_id: input.sourceCampaignId ?? null })
    .select(CAMPAIGN_COLUMNS)
    .single()
  if (error) throw new Error(`Cannot create WhatsApp campaign: ${error.message}`)
  return { ok: true, campaign: data as unknown as CampaignRow }
}

type CampaignInput = Partial<{
  name: unknown
  connectionId: unknown
  templateId: unknown
  variableMap: unknown
  sendDays: unknown
  windowStart: unknown
  windowEnd: unknown
  timezone: unknown
  dailyLimit: unknown
  intervalMinSeconds: unknown
  intervalMaxSeconds: unknown
  startAt: unknown
  endAt: unknown
}>

const SCHEDULE_FIELDS = ['sendDays', 'windowStart', 'windowEnd', 'timezone', 'dailyLimit', 'intervalMinSeconds', 'intervalMaxSeconds', 'startAt', 'endAt'] as const

function dateOrNull(value: unknown): Date | null | 'invalid' {
  if (value === null || value === '' || value === undefined) return null
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? 'invalid' : date
}

/** Il template scelto, se approvato e di struttura supportata, dell'account del numero della campagna (AC1). */
async function usableTemplate(admin: SupabaseClient, connection: CampaignConnection, templateId: unknown): Promise<TemplateRow | null> {
  if (typeof templateId !== 'string' || !/^[0-9a-f-]{36}$/i.test(templateId)) return null
  const row = await loadTemplate(admin, connection.waba_id, templateId)
  return row && row.status === 'approved' && row.supported ? row : null
}

/**
 * Modifica con le regole della spec: nome sempre; tempi finche' la campagna non e' conclusa (valgono dal prossimo
 * invio); template e variabili solo in bozza o in pausa; numero solo in bozza e prima di qualunque invio.
 */
export async function updateCampaign(admin: SupabaseClient, c: CampaignRow, input: CampaignInput, now = new Date()): Promise<{ ok: true; campaign: CampaignRow } | Failure> {
  if (FINAL_STATUSES.includes(c.status)) return fail(409, 'La campagna è conclusa: non si può modificare.')
  const patch: Record<string, unknown> = {}

  if (input.name !== undefined) {
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : ''
    if (!name) return fail(400, 'Dai un nome alla campagna.')
    patch.name = name
  }

  let connection = await loadCampaignConnection(admin, c.connection_id)
  if (input.connectionId !== undefined && input.connectionId !== c.connection_id) {
    if (c.status !== 'draft' || c.last_attempt_at) return fail(409, 'Il numero non si può cambiare dopo il primo invio.')
    const next = await activeOwnConnection(admin, c.user_id, input.connectionId)
    if (!next) return fail(400, 'Scegli un tuo numero collegato e attivo.')
    connection = next
    patch.connection_id = next.id
    if (input.templateId === undefined) Object.assign(patch, { template_id: null, template_category: null, variable_map: {} })
  }

  if (input.templateId !== undefined || input.variableMap !== undefined) {
    if (!EDITABLE_MESSAGE.includes(c.status)) return fail(409, 'Metti in pausa la campagna per cambiare il messaggio.')
    const templateId = input.templateId !== undefined ? input.templateId : c.template_id
    if (templateId === null) {
      Object.assign(patch, { template_id: null, template_category: null, variable_map: {} })
    } else {
      const template = connection ? await usableTemplate(admin, connection, templateId) : null
      if (!template) return fail(400, 'Scegli un template approvato da Meta del numero della campagna.')
      const slots = sendSlots(template.content)
      const map = input.variableMap !== undefined ? input.variableMap : template.id === c.template_id ? c.variable_map : {}
      Object.assign(patch, { template_id: template.id, template_category: template.category, variable_map: sanitizeMap(map, slots) })
    }
  }

  if (SCHEDULE_FIELDS.some((field) => input[field] !== undefined)) {
    const current = scheduleOf(c)
    const startAt = input.startAt !== undefined ? dateOrNull(input.startAt) : current.startAt
    const endAt = input.endAt !== undefined ? dateOrNull(input.endAt) : current.endAt
    if (startAt === 'invalid' || endAt === 'invalid') return fail(400, 'Data non valida.')
    const next: ScheduleInput = {
      sendDays: input.sendDays !== undefined ? (Array.isArray(input.sendDays) ? [...new Set(input.sendDays.map(Number))].sort() : []) : current.sendDays,
      windowStart: input.windowStart !== undefined ? String(input.windowStart) : current.windowStart,
      windowEnd: input.windowEnd !== undefined ? String(input.windowEnd) : current.windowEnd,
      timezone: input.timezone !== undefined ? String(input.timezone) : current.timezone,
      dailyLimit: input.dailyLimit !== undefined ? Number(input.dailyLimit) : current.dailyLimit,
      intervalMinSeconds: input.intervalMinSeconds !== undefined ? Number(input.intervalMinSeconds) : current.intervalMinSeconds,
      intervalMaxSeconds: input.intervalMaxSeconds !== undefined ? Number(input.intervalMaxSeconds) : current.intervalMaxSeconds,
      startAt,
      endAt,
    }
    const endChanged = input.endAt !== undefined && endAt !== null
    const problems = scheduleProblems(next, endChanged ? now : null)
    if (problems.length) return fail(400, problems.join(' '))
    if (input.startAt !== undefined && c.status === 'active') return fail(409, "La campagna è già partita: l'inizio non si cambia.")
    Object.assign(patch, {
      send_days: next.sendDays,
      window_start: next.windowStart,
      window_end: next.windowEnd,
      timezone: next.timezone,
      daily_limit: next.dailyLimit,
      interval_min_seconds: next.intervalMinSeconds,
      interval_max_seconds: next.intervalMaxSeconds,
      start_at: next.startAt?.toISOString() ?? null,
      end_at: next.endAt?.toISOString() ?? null,
      ...(c.status === 'scheduled' ? { next_send_at: (next.startAt ?? now).toISOString() } : {}),
    })
  }

  if (Object.keys(patch).length === 0) return { ok: true, campaign: c }
  const { data, error } = await admin.from(TABLE).update(patch).eq('id', c.id).eq('status', c.status).select(CAMPAIGN_COLUMNS)
  if (error) throw new Error(`Cannot update WhatsApp campaign: ${error.message}`)
  const saved = (data ?? [])[0] as unknown as CampaignRow | undefined
  return saved ? { ok: true, campaign: saved } : fail(409, 'La campagna è cambiata nel frattempo: ricarica la pagina.')
}

// ---------------------------------------------------------------- prontezza

async function otherDailyLimits(admin: SupabaseClient, c: CampaignRow, wabaId: string): Promise<number> {
  const { data: connections, error } = await admin.from('whatsapp_cloud_connections').select('id').eq('waba_id', wabaId)
  if (error) throw new Error(`Cannot list WhatsApp connections: ${error.message}`)
  const { data, error: campaignsError } = await admin
    .from(TABLE)
    .select('daily_limit')
    .in('connection_id', (connections ?? []).map((r) => r.id as string))
    .in('status', ['scheduled', 'active'])
    .neq('id', c.id)
  if (campaignsError) throw new Error(`Cannot list WhatsApp campaigns: ${campaignsError.message}`)
  return (data ?? []).reduce((sum, r) => sum + (r.daily_limit as number), 0)
}

async function paymentAlertOpen(admin: SupabaseClient, connectionId: string): Promise<boolean> {
  const { data, error } = await admin.from('whatsapp_cloud_alerts').select('id').eq('dedupe_key', `payment:${connectionId}`).is('resolved_at', null).limit(1)
  if (error) throw new Error(`Cannot check WhatsApp alerts: ${error.message}`)
  return (data ?? []).length > 0
}

/** Un 131063 negli ultimi 7 giorni senza un template Marketing accettato dopo. */
async function marketingRejectedRecently(admin: SupabaseClient, connectionId: string): Promise<boolean> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('created_at')
    .eq('connection_id', connectionId)
    .eq('error_code', 131063)
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw new Error(`Cannot check WhatsApp messages: ${error.message}`)
  const rejected = data?.[0]?.created_at as string | undefined
  if (!rejected) return false
  const { data: later, error: laterError } = await admin
    .from('whatsapp_cloud_messages')
    .select('id')
    .eq('connection_id', connectionId)
    .eq('template_category', 'MARKETING')
    .in('status', ['accepted', 'sent', 'delivered', 'read'])
    .gt('created_at', rejected)
    .limit(1)
  if (laterError) throw new Error(`Cannot check WhatsApp messages: ${laterError.message}`)
  return (later ?? []).length === 0
}

async function consentImports(admin: SupabaseClient, campaignId: string): Promise<number> {
  const { count, error } = await admin.from('whatsapp_cloud_campaign_imports').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId)
  if (error) throw new Error(`Cannot count WhatsApp campaign imports: ${error.message}`)
  return count ?? 0
}

export async function readinessFor(admin: SupabaseClient, c: CampaignRow, now = new Date()): Promise<Readiness> {
  const connection = await loadCampaignConnection(admin, c.connection_id)
  const template = await campaignTemplate(admin, c, connection)
  const stats = await campaignStats(admin, c, now)
  return checkReadiness({
    now,
    connection,
    template: template && {
      status: template.status,
      supported: template.supported,
      unsupported_reason: template.unsupported_reason,
      category: template.category,
      hasMediaHeader: isMediaHeader(template.content.header),
      mediaReady: mediaFits(template.content.header, template.media_mime) && !!template.media_path,
      hasOptoutButton: template.content.buttons.some((b) => b.type === 'optout'),
      slots: sendSlots(template.content),
    },
    variableMap: c.variable_map,
    schedule: scheduleOf(c),
    counts: {
      queued: stats.by_status.queued ?? 0,
      consentImports: await consentImports(admin, c.id),
      usQueued: stats.us_queued,
      inOtherActive: stats.in_other_active,
      attemptedToday: stats.attempted_today,
    },
    otherDailyLimits: connection ? await otherDailyLimits(admin, c, connection.waba_id) : 0,
    paymentAlertOpen: await paymentAlertOpen(admin, c.connection_id),
    marketingRejectedRecently: await marketingRejectedRecently(admin, c.connection_id),
  })
}

// ---------------------------------------------------------------- stati

async function setStatus(admin: SupabaseClient, c: CampaignRow, from: CampaignStatus[], patch: Record<string, unknown>): Promise<CampaignRow | null> {
  const { data, error } = await admin.from(TABLE).update(patch).eq('id', c.id).in('status', from).select(CAMPAIGN_COLUMNS)
  if (error) throw new Error(`Cannot update WhatsApp campaign: ${error.message}`)
  return ((data ?? [])[0] as unknown as CampaignRow | undefined) ?? null
}

const CLEAR_PAUSE = { pause_code: null, pause_reason: null, pause_fix: null, paused_at: null, paused_until: null }
const alertKey = (id: string) => `campaign:${id}`

/**
 * Lancio o ripresa (AC7, AC18): il controllo di prontezza si rifa' sul server; con voci bloccanti si ferma, con
 * avvisi servono le conferme di tutti. Riparte il conteggio delle soglie d'errore.
 */
export async function launchCampaign(
  admin: SupabaseClient,
  c: CampaignRow,
  userId: string,
  confirmed: unknown,
  now = new Date()
): Promise<{ ok: true; campaign: CampaignRow; readiness: Readiness } | Failure> {
  if (!LAUNCHABLE.includes(c.status)) return fail(409, 'La campagna non si può lanciare nel suo stato attuale.')
  const readiness = await readinessFor(admin, c, now)
  if (readiness.blocking) return { ...fail(409, 'Il controllo di prontezza non è superato: correggi le voci bloccanti.', 'not_ready'), readiness }
  const accepted = Array.isArray(confirmed) ? confirmed.map(String) : []
  if (readiness.warnings.some((key) => !accepted.includes(key))) {
    return { ...fail(409, 'Conferma ogni avviso del controllo di prontezza per lanciare.', 'confirm'), readiness }
  }
  const resuming = c.status !== 'draft'
  const startAt = c.start_at ? new Date(c.start_at) : null
  const scheduled = !resuming && startAt !== null && startAt > now
  const nextSend = scheduled ? startAt : resuming ? new Date(now.getTime() + c.interval_min_seconds * 1000) : now
  const saved = await setStatus(admin, c, [c.status], {
    status: scheduled ? 'scheduled' : 'active',
    next_send_at: nextSend.toISOString(),
    counting_since: now.toISOString(),
    launched_at: c.launched_at ?? now.toISOString(),
    confirmations: [...(c.confirmations ?? []), { at: now.toISOString(), by: userId, action: resuming ? 'resume' : 'launch', warnings: readiness.warnings }],
    ...CLEAR_PAUSE,
  })
  if (!saved) return fail(409, 'La campagna è cambiata nel frattempo: ricarica la pagina.')
  await resolveAlertForBoth(admin, alertKey(c.id))
  return { ok: true, campaign: saved, readiness }
}

/** Pausa manuale: la presa in carico richiede una campagna attiva, quindi da subito non parte piu' nulla (AC17). */
export async function pauseCampaign(admin: SupabaseClient, c: CampaignRow): Promise<{ ok: true; campaign: CampaignRow } | Failure> {
  const saved = await setStatus(admin, c, ['active', 'scheduled'], { status: 'paused', ...CLEAR_PAUSE, paused_at: new Date().toISOString() })
  return saved ? { ok: true, campaign: saved } : fail(409, 'La campagna non è attiva.')
}

async function closeQueue(admin: SupabaseClient, campaignId: string) {
  const { error } = await admin.from('whatsapp_cloud_campaign_recipients').update({ status: 'not_sent', retry_at: null }).eq('campaign_id', campaignId).eq('status', 'queued')
  if (error) throw new Error(`Cannot close WhatsApp campaign queue: ${error.message}`)
}

/** Eliminata: sparisce dall'elenco, i contatti in coda non partono piu', dati e registro restano. */
export async function deleteCampaign(admin: SupabaseClient, c: CampaignRow): Promise<{ ok: true } | Failure> {
  const saved = await setStatus(admin, c, ['draft', 'scheduled', 'active', 'paused', 'auto_paused', 'completed', 'expired'], { status: 'deleted', next_send_at: null })
  if (!saved) return fail(409, 'La campagna è già eliminata.')
  await closeQueue(admin, c.id)
  await resolveAlertForBoth(admin, alertKey(c.id))
  return { ok: true }
}

/** Scaduta (AC15): i contatti ancora in coda diventano "non inviati". */
export async function expireCampaign(admin: SupabaseClient, c: CampaignRow): Promise<boolean> {
  const saved = await setStatus(admin, c, ['scheduled', 'active', 'paused', 'auto_paused'], { status: 'expired', next_send_at: null })
  if (!saved) return false
  await closeQueue(admin, c.id)
  await resolveAlertForBoth(admin, alertKey(c.id))
  return true
}

/** Riapre una campagna scaduta con una nuova data di fine: i "non inviati" tornano in coda, la campagna in pausa. */
export async function reopenCampaign(admin: SupabaseClient, c: CampaignRow, endAt: unknown, now = new Date()): Promise<{ ok: true; campaign: CampaignRow } | Failure> {
  if (c.status !== 'expired') return fail(409, 'Si riapre solo una campagna scaduta.')
  const end = dateOrNull(endAt)
  if (end === null || end === 'invalid' || end <= now) return fail(400, 'Indica una nuova data di fine nel futuro.')
  const saved = await setStatus(admin, c, ['expired'], { status: 'paused', end_at: end.toISOString(), ...CLEAR_PAUSE, paused_at: now.toISOString() })
  if (!saved) return fail(409, 'La campagna è cambiata nel frattempo: ricarica la pagina.')
  const { error } = await admin.from('whatsapp_cloud_campaign_recipients').update({ status: 'queued' }).eq('campaign_id', c.id).eq('status', 'not_sent')
  if (error) throw new Error(`Cannot reopen WhatsApp campaign queue: ${error.message}`)
  return { ok: true, campaign: saved }
}

export async function completeCampaign(admin: SupabaseClient, c: CampaignRow): Promise<boolean> {
  return !!(await setStatus(admin, c, ['active'], { status: 'completed', completed_at: new Date().toISOString(), next_send_at: null }))
}

/**
 * Pausa automatica con motivo e rimedio, e avviso al cliente e all'amministratore (AC35-AC39). `until` solo per il
 * limite di messaggistica, l'unica che riparte da sola. Torna false se la campagna non era attiva o programmata.
 */
export async function autoPause(
  admin: SupabaseClient,
  c: Pick<CampaignRow, 'id' | 'user_id' | 'connection_id' | 'name'>,
  pause: PauseInfo,
  until: Date | null = null
): Promise<boolean> {
  const { data, error } = await admin
    .from(TABLE)
    .update({ status: 'auto_paused', pause_code: pause.code, pause_reason: pause.reason, pause_fix: pause.fix, paused_at: new Date().toISOString(), paused_until: until?.toISOString() ?? null })
    .eq('id', c.id)
    .in('status', ['active', 'scheduled'])
    .select('id')
  if (error) throw new Error(`Cannot pause WhatsApp campaign: ${error.message}`)
  if ((data ?? []).length === 0) return false
  await openAlertForBoth(
    admin,
    {
      userId: c.user_id,
      connectionId: c.connection_id,
      kind: 'campaign',
      severity: until ? 'warning' : 'critical',
      message: `La campagna «${c.name}» è in pausa automatica. ${pause.reason} ${pause.fix}`,
      key: alertKey(c.id),
    },
    `Campagna «${c.name}» (cliente ${c.user_id}) in pausa automatica [${pause.code}]: ${pause.reason}`
  )
  return true
}

/** Fine della pausa temporanea per limite di messaggistica: riparte da sola (AC38). */
export async function resumeAfterLimit(admin: SupabaseClient, c: CampaignRow, now = new Date()): Promise<boolean> {
  const saved = await setStatus(admin, c, ['auto_paused'], { status: 'active', next_send_at: now.toISOString(), ...CLEAR_PAUSE })
  if (saved) await resolveAlertForBoth(admin, alertKey(c.id))
  return !!saved
}

/** Partenza di una campagna programmata (AC9): rifatto il controllo, attiva o in pausa automatica col motivo. */
export async function startScheduled(admin: SupabaseClient, c: CampaignRow, now = new Date()): Promise<'active' | 'paused' | 'skipped'> {
  const readiness = await readinessFor(admin, c, now)
  const blocking = readiness.items.filter((i) => i.level === 'blocking')
  if (blocking.length) {
    const first = blocking[0]
    const paused = await autoPause(admin, c, {
      code: 'readiness',
      reason: `All'ora di inizio il controllo di prontezza non è passato: ${first.label.toLowerCase()} — ${first.message}`,
      fix: first.fix ?? 'Apri il controllo di prontezza della campagna, correggi le voci bloccanti e riprendila.',
    })
    return paused ? 'paused' : 'skipped'
  }
  const saved = await setStatus(admin, c, ['scheduled'], { status: 'active', next_send_at: now.toISOString(), counting_since: now.toISOString() })
  return saved ? 'active' : 'skipped'
}
