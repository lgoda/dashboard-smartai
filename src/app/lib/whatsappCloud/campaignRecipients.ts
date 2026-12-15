/**
 * I destinatari delle campagne dirette: import con riepilogo e consenso, elenco a pagine, esito allineato al
 * messaggio inviato (stati di Meta, risposte, disiscrizioni), soglie d'errore e spostamento da una campagna GHL.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { MARKETING_LIMIT_CODE, MARKETING_RETRY_HOURS, pauseForLateFailure } from './campaignErrors'
import { CONSENT_TEXT } from './campaignLabels'
import { thresholdPause } from './campaignThresholds'
import { autoPause, loadCampaignById, OPEN_STATUSES, type CampaignRow } from './campaigns'
import { toE164 } from './phone'

const TABLE = 'whatsapp_cloud_campaign_recipients'
export const RECIPIENT_COLUMNS =
  'id, seq, campaign_id, user_id, import_id, phone_e164, full_name, first_name, last_name, data, contact_id, message_id, status, claims, ' +
  'attempts, retry_at, marketing_retry_used, error_code, error_reason, excluded_reason, last_attempt_at, sent_at, delivered_at, read_at, ' +
  'failed_at, replied_at, opted_out_at, created_at'

export type RecipientRow = {
  id: string
  seq: number
  campaign_id: string
  user_id: string
  import_id: string | null
  phone_e164: string
  full_name: string | null
  first_name: string | null
  last_name: string | null
  data: Record<string, unknown>
  contact_id: string | null
  message_id: string | null
  status: string
  claims: number
  attempts: number
  retry_at: string | null
  marketing_retry_used: boolean
  error_code: number | null
  error_reason: string | null
  excluded_reason: string | null
  last_attempt_at: string | null
  sent_at: string | null
  delivered_at: string | null
  read_at: string | null
  failed_at: string | null
  replied_at: string | null
  opted_out_at: string | null
  created_at: string
}

const CHUNK = 200
export const MAX_IMPORT_ROWS = 20000
const REPLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

// ---------------------------------------------------------------- import

export type ImportMapping = { phone: string; fullName?: string | null; firstName?: string | null; lastName?: string | null; extra?: string[] }
export type ImportSummary = {
  totalRows: number
  valid: number
  invalid: number
  duplicatesInFile: number
  alreadyPresent: number
  excluded: number
  inOtherActive: number
  usNumbers: number
  imported: number
}

type Candidate = { phone: string; full_name: string | null; first_name: string | null; last_name: string | null; data: Record<string, string> }

const cell = (row: Record<string, unknown>, column: string | null | undefined) => {
  if (!column) return null
  const value = String(row[column] ?? '').replace(/\s+/g, ' ').trim()
  return value ? value.slice(0, 500) : null
}

/** Righe del file → candidati: numero valido, doppioni nel file tolti, solo le colonne scelte. */
export function candidatesFrom(rows: Array<Record<string, unknown>>, mapping: ImportMapping) {
  const seen = new Set<string>()
  const candidates: Candidate[] = []
  let invalid = 0
  let duplicates = 0
  const extra = (mapping.extra ?? []).filter((c) => typeof c === 'string' && c).slice(0, 30)
  for (const row of rows) {
    const phone = toE164(String(row[mapping.phone] ?? ''))
    if (!phone) {
      invalid++
      continue
    }
    if (seen.has(phone)) {
      duplicates++
      continue
    }
    seen.add(phone)
    const data: Record<string, string> = {}
    for (const column of extra) {
      const value = cell(row, column)
      if (value) data[column] = value
    }
    candidates.push({ phone, full_name: cell(row, mapping.fullName), first_name: cell(row, mapping.firstName), last_name: cell(row, mapping.lastName), data })
  }
  return { candidates, invalid, duplicates }
}

async function phonesIn(admin: SupabaseClient, phones: string[], query: (chunk: string[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const found = new Set<string>()
  for (let i = 0; i < phones.length; i += CHUNK) {
    const { data, error } = await query(phones.slice(i, i + CHUNK))
    if (error) throw new Error(`Cannot check WhatsApp campaign phones: ${error.message}`)
    for (const row of (data ?? []) as Array<{ phone_e164: string }>) found.add(row.phone_e164)
  }
  return found
}

/**
 * Import su una campagna (AC2, AC3, AC20): con `dryRun` solo il riepilogo; altrimenti, con il consenso, inserisce i
 * contatti validi, nuovi e non esclusi e registra testo, data e autore della dichiarazione.
 */
export async function importRecipients(
  admin: SupabaseClient,
  c: CampaignRow,
  userId: string,
  input: { fileName: string; rows: Array<Record<string, unknown>>; mapping: ImportMapping; consent: boolean; dryRun: boolean }
): Promise<{ ok: true; summary: ImportSummary } | { ok: false; status: number; error: string }> {
  if (!OPEN_STATUSES.includes(c.status)) return { ok: false, status: 409, error: 'La campagna è conclusa: non si possono aggiungere contatti.' }
  if (!input.mapping?.phone) return { ok: false, status: 400, error: 'Indica la colonna del telefono.' }
  if (input.rows.length === 0) return { ok: false, status: 400, error: 'Il file non contiene righe.' }
  if (input.rows.length > MAX_IMPORT_ROWS) return { ok: false, status: 400, error: `Al massimo ${MAX_IMPORT_ROWS.toLocaleString('it-IT')} righe per import: dividi il file.` }
  if (!input.dryRun && !input.consent) return { ok: false, status: 400, error: 'Per importare accetta la dichiarazione sul consenso.' }

  const { candidates, invalid, duplicates } = candidatesFrom(input.rows, input.mapping)
  const phones = candidates.map((x) => x.phone)
  const present = await phonesIn(admin, phones, (chunk) => admin.from(TABLE).select('phone_e164').eq('campaign_id', c.id).in('phone_e164', chunk))
  const excluded = await phonesIn(admin, phones, (chunk) =>
    admin.from('whatsapp_cloud_exclusions').select('phone_e164').eq('user_id', userId).is('removed_at', null).in('phone_e164', chunk)
  )
  const fresh = candidates.filter((x) => !present.has(x.phone) && !excluded.has(x.phone))
  const elsewhere = await phonesIn(admin, fresh.map((x) => x.phone), (chunk) =>
    admin
      .from(TABLE)
      .select('phone_e164, whatsapp_cloud_campaigns!inner(status)')
      .eq('user_id', userId)
      .neq('campaign_id', c.id)
      .in('whatsapp_cloud_campaigns.status', ['scheduled', 'active', 'paused', 'auto_paused'])
      .in('phone_e164', chunk)
  )
  const summary: ImportSummary = {
    totalRows: input.rows.length,
    valid: candidates.length,
    invalid,
    duplicatesInFile: duplicates,
    alreadyPresent: candidates.filter((x) => present.has(x.phone)).length,
    excluded: candidates.filter((x) => !present.has(x.phone) && excluded.has(x.phone)).length,
    inOtherActive: elsewhere.size,
    usNumbers: fresh.filter((x) => x.phone.startsWith('+1')).length,
    imported: 0,
  }
  if (input.dryRun) return { ok: true, summary: { ...summary, imported: fresh.length } }

  const { data: record, error } = await admin
    .from('whatsapp_cloud_campaign_imports')
    .insert({
      campaign_id: c.id,
      user_id: userId,
      source: 'file',
      file_name: input.fileName.slice(0, 200),
      mapping: input.mapping,
      total_rows: summary.totalRows,
      invalid: summary.invalid,
      duplicates_in_file: summary.duplicatesInFile,
      already_present: summary.alreadyPresent,
      excluded: summary.excluded,
      consent_text: CONSENT_TEXT,
      consent_by: userId,
    })
    .select('id')
    .single()
  if (error) throw new Error(`Cannot record WhatsApp campaign import: ${error.message}`)

  let imported = 0
  for (let i = 0; i < fresh.length; i += 500) {
    const rows = fresh.slice(i, i + 500).map((x) => ({
      campaign_id: c.id,
      user_id: userId,
      import_id: record.id,
      phone_e164: x.phone,
      full_name: x.full_name,
      first_name: x.first_name,
      last_name: x.last_name,
      data: x.data,
    }))
    const { data, error: insertError } = await admin.from(TABLE).upsert(rows, { onConflict: 'campaign_id,phone_e164', ignoreDuplicates: true }).select('id')
    if (insertError) throw new Error(`Cannot import WhatsApp campaign recipients: ${insertError.message}`)
    imported += (data ?? []).length
  }
  const { error: countError } = await admin.from('whatsapp_cloud_campaign_imports').update({ imported }).eq('id', record.id)
  if (countError) throw new Error(`Cannot update WhatsApp campaign import: ${countError.message}`)
  return { ok: true, summary: { ...summary, imported } }
}

export async function listImports(admin: SupabaseClient, campaignId: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_campaign_imports')
    .select('id, source, file_name, total_rows, imported, invalid, duplicates_in_file, already_present, excluded, consent_at, created_at')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(`Cannot list WhatsApp campaign imports: ${error.message}`)
  return data ?? []
}

/** Una pagina di destinatari, filtrabile per stato o per "ha risposto" e "disiscritto". */
export async function listRecipients(admin: SupabaseClient, campaignId: string, options: { status?: string | null; page: number; pageSize: number }) {
  let query = admin.from(TABLE).select(RECIPIENT_COLUMNS, { count: 'exact' }).eq('campaign_id', campaignId)
  if (options.status === 'replied') query = query.not('replied_at', 'is', null)
  else if (options.status === 'opted_out') query = query.not('opted_out_at', 'is', null)
  else if (options.status) query = query.eq('status', options.status)
  const from = options.page * options.pageSize
  const { data, error, count } = await query.order('seq', { ascending: true }).range(from, from + options.pageSize - 1)
  if (error) throw new Error(`Cannot list WhatsApp campaign recipients: ${error.message}`)
  return { recipients: (data ?? []) as unknown as RecipientRow[], total: count ?? 0 }
}

/** I primi contatti in coda, per l'anteprima su contatti reali (AC5). */
export async function sampleRecipients(admin: SupabaseClient, campaignId: string, limit = 3) {
  const { data, error } = await admin.from(TABLE).select(RECIPIENT_COLUMNS).eq('campaign_id', campaignId).order('seq', { ascending: true }).limit(limit)
  if (error) throw new Error(`Cannot load WhatsApp campaign recipients: ${error.message}`)
  return (data ?? []) as unknown as RecipientRow[]
}

/**
 * Le colonne dei dati importati, per collegare le variabili: quelle scelte negli import da file e quelle dei
 * contatti spostati da GHL, lette da alcuni destinatari.
 */
export async function importedColumns(admin: SupabaseClient, campaignId: string): Promise<string[]> {
  const { data, error } = await admin.from('whatsapp_cloud_campaign_imports').select('mapping').eq('campaign_id', campaignId)
  if (error) throw new Error(`Cannot load WhatsApp campaign imports: ${error.message}`)
  const columns = new Set<string>()
  for (const row of data ?? []) for (const column of ((row.mapping as ImportMapping | null)?.extra ?? [])) columns.add(column)
  const { data: sample, error: sampleError } = await admin.from(TABLE).select('data').eq('campaign_id', campaignId).limit(20)
  if (sampleError) throw new Error(`Cannot load WhatsApp campaign recipients: ${sampleError.message}`)
  for (const row of sample ?? []) for (const key of Object.keys((row.data as Record<string, unknown>) ?? {})) columns.add(key)
  return [...columns].sort()
}

// ---------------------------------------------------------------- esito dal messaggio

type MessageState = {
  id: string
  contact_id: string
  status: string
  created_at: string
  delivered_at: string | null
  read_at: string | null
  played_at: string | null
  failed_at: string | null
  error_code: number | null
  error_reason: string | null
}
const MESSAGE_STATE_COLUMNS = 'id, contact_id, status, created_at, delivered_at, read_at, played_at, failed_at, error_code, error_reason'
const MIRROR: Record<string, string> = { sending: 'uncertain', uncertain: 'uncertain', accepted: 'sent', sent: 'sent', delivered: 'delivered', read: 'read', played: 'read', failed: 'failed' }

/** L'esito del destinatario come quello del suo messaggio, gia' reso monotono da `whatsapp_cloud_apply_status`. */
export function recipientPatch(m: MessageState): Record<string, unknown> {
  const status = MIRROR[m.status] ?? 'uncertain'
  const failed = status === 'failed'
  return {
    status,
    message_id: m.id,
    contact_id: m.contact_id,
    retry_at: null,
    sent_at: failed ? null : m.created_at,
    delivered_at: m.delivered_at,
    read_at: m.read_at ?? m.played_at,
    failed_at: failed ? m.failed_at ?? new Date().toISOString() : null,
    error_code: failed ? m.error_code : null,
    error_reason: failed || status === 'uncertain' ? m.error_reason : null,
  }
}

export async function readMessageState(admin: SupabaseClient, messageId: string): Promise<MessageState | null> {
  const { data, error } = await admin.from('whatsapp_cloud_messages').select(MESSAGE_STATE_COLUMNS).eq('id', messageId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp message: ${error.message}`)
  return data as MessageState | null
}

export async function updateRecipient(admin: SupabaseClient, id: string, patch: Record<string, unknown>) {
  const { error } = await admin.from(TABLE).update(patch).eq('id', id)
  if (error) throw new Error(`Cannot update WhatsApp campaign recipient: ${error.message}`)
}

/** Soglie d'errore sui messaggi dall'ultimo lancio o ripresa (AC37). */
export async function evaluateThresholds(admin: SupabaseClient, c: CampaignRow): Promise<boolean> {
  if (c.status !== 'active') return false
  let query = admin.from('whatsapp_cloud_messages').select('status, error_code, error_reason').eq('campaign_id', c.id)
  if (c.counting_since) query = query.gte('created_at', c.counting_since)
  const { data, error } = await query.order('created_at', { ascending: false }).limit(20)
  if (error) throw new Error(`Cannot load WhatsApp campaign messages: ${error.message}`)
  const pause = thresholdPause((data ?? []).map((m) => ({ status: m.status as string, errorCode: m.error_code as number | null, errorReason: m.error_reason as string | null })))
  return pause ? autoPause(admin, c, pause) : false
}

/**
 * Uno stato di Meta per un messaggio di campagna (AC29). Il 131049 arrivato dopo l'invio rimette il contatto in coda
 * una volta, non prima di 24 ore; un fallimento che ferma la campagna (pagamento, template) la mette in pausa e
 * rimette il contatto in coda.
 */
export async function onCampaignStatus(admin: SupabaseClient, messageId: string) {
  const { data, error } = await admin.from(TABLE).select('id, campaign_id, status, marketing_retry_used').eq('message_id', messageId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp campaign recipient: ${error.message}`)
  if (!data || data.status === 'queued' || data.status === 'sending') return
  const message = await readMessageState(admin, messageId)
  const campaign = await loadCampaignById(admin, data.campaign_id as string)
  if (!message || !campaign) return

  const open = OPEN_STATUSES.includes(campaign.status) && campaign.status !== 'draft'
  const failure = message.status === 'failed' ? { error_code: message.error_code, error_reason: message.error_reason } : null
  const stop = failure ? pauseForLateFailure(message.error_code) : null
  if (failure && open && message.error_code === MARKETING_LIMIT_CODE && !data.marketing_retry_used) {
    const retryAt = new Date(Date.now() + MARKETING_RETRY_HOURS * 60 * 60 * 1000).toISOString()
    await updateRecipient(admin, data.id as string, { status: 'queued', retry_at: retryAt, marketing_retry_used: true, ...failure })
  } else if (failure && open && stop) {
    await updateRecipient(admin, data.id as string, { status: 'queued', retry_at: null, ...failure })
    await autoPause(admin, campaign, stop)
  } else {
    await updateRecipient(admin, data.id as string, recipientPatch(message))
  }
  if (failure) await evaluateThresholds(admin, campaign)
}

/**
 * Un messaggio del contatto: "ha risposto", o "disiscritto" se e' una disiscrizione, sulla campagna piu' recente che
 * gli ha scritto negli ultimi 7 giorni (AC30, AC31).
 */
export async function onCampaignReply(admin: SupabaseClient, userId: string, contactId: string, optOut: boolean, at = new Date()) {
  const { data, error } = await admin
    .from(TABLE)
    .select('id, replied_at, opted_out_at')
    .eq('user_id', userId)
    .eq('contact_id', contactId)
    .gte('sent_at', new Date(at.getTime() - REPLY_WINDOW_MS).toISOString())
    .order('sent_at', { ascending: false })
    .limit(1)
  if (error) throw new Error(`Cannot load WhatsApp campaign recipient: ${error.message}`)
  const row = data?.[0]
  if (!row) return
  if (optOut && !row.opted_out_at) await updateRecipient(admin, row.id as string, { opted_out_at: at.toISOString() })
  if (!optOut && !row.replied_at) await updateRecipient(admin, row.id as string, { replied_at: at.toISOString() })
}

/** Cancellazione dei dati di un contatto (fase 1): via anche dalle code delle campagne, non viene piu' inviato. */
export async function eraseRecipients(admin: SupabaseClient, userId: string, phone: string) {
  const { error } = await admin.from(TABLE).delete().eq('user_id', userId).eq('phone_e164', phone).neq('status', 'sending')
  if (error) throw new Error(`Cannot delete WhatsApp campaign recipients: ${error.message}`)
}

// ---------------------------------------------------------------- spostamento da GHL

/**
 * Sposta i contatti in coda di una campagna GHL in pausa in una nuova campagna diretta in bozza (AC28). Il consenso e'
 * una nuova dichiarazione del cliente (Assumption 4 del piano).
 */
export async function moveFromGhl(admin: SupabaseClient, userId: string, ghlCampaignId: string, target: CampaignRow) {
  const { data: record, error } = await admin
    .from('whatsapp_cloud_campaign_imports')
    .insert({ campaign_id: target.id, user_id: userId, source: 'ghl', file_name: 'Campagna GHL', consent_text: CONSENT_TEXT, consent_by: userId })
    .select('id')
    .single()
  if (error) throw new Error(`Cannot record WhatsApp campaign import: ${error.message}`)
  const { data, error: moveError } = await admin.rpc('whatsapp_cloud_campaign_move_from_ghl', {
    p_user_id: userId,
    p_ghl_campaign_id: ghlCampaignId,
    p_target_id: target.id,
    p_import_id: record.id,
  })
  if (moveError) throw new Error(`Cannot move GHL campaign contacts: ${moveError.message}`)
  const result = data as { error?: string; added?: number; moved?: number; invalid?: number }
  if (result.error) {
    await admin.from('whatsapp_cloud_campaign_imports').delete().eq('id', record.id)
    return { ok: false as const, error: result.error }
  }
  const { error: countError } = await admin
    .from('whatsapp_cloud_campaign_imports')
    .update({ total_rows: (result.moved ?? 0) + (result.invalid ?? 0), imported: result.added ?? 0, invalid: result.invalid ?? 0, already_present: (result.moved ?? 0) - (result.added ?? 0) })
    .eq('id', record.id)
  if (countError) throw new Error(`Cannot update WhatsApp campaign import: ${countError.message}`)
  return { ok: true as const, added: result.added ?? 0, moved: result.moved ?? 0, invalid: result.invalid ?? 0 }
}
