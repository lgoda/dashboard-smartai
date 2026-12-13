/**
 * L'unico punto da cui la dashboard invia messaggi a Meta. Prima i controlli (numero, invii disattivati,
 * destinatario, esclusioni, finestra, contenuto), senza chiamare Meta se uno blocca; poi "prima segna, poi invia":
 * la riga nasce "in invio", Meta riceve l'id della riga come riferimento, l'esito aggiorna la riga.
 * Nessuna risposta da Meta = esito incerto, mai ritentato da solo: meglio un messaggio in meno che due.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlert, resolveAlert } from './alerts'
import { getContact, upsertContact, type ContactRow } from './contacts'
import { addExclusion, isExcluded } from './exclusions'
import { graphFetch } from './graph'
import { lastInboundAt, MESSAGE_VIEW_COLUMNS } from './messages'
import { classifyMetaError } from './metaErrors'
import { onlyDigits, toE164 } from './phone'
import { connectionLabel, connectionToken, loadConnection, markReauth, type ServerConnection } from './serverConnection'
import { prepareTemplate, type TemplateVariables } from './templateSend'
import { windowRemainingMs } from './window'

export type SendOrigin = 'dashboard' | 'system' | 'test' | 'ai' | 'campaign'

export type SendInput = {
  userId: string
  connectionId: string
  contactId?: string | null
  phone?: string | null
  text?: string | null
  template?: { name: string; language: string; variables?: TemplateVariables } | null
  origin: SendOrigin
  idempotencyKey?: string | null
  createdBy?: string | null
  /** Conferma esplicita per un template non marketing verso un contatto escluso. */
  confirmExcluded?: boolean
}

export type SendOutcome =
  | { ok: true; replay: boolean; message: Record<string, unknown> }
  | { ok: false; status: number; code: string; error: string; message?: Record<string, unknown> }

const MAX_TEXT = 4096
const UNCERTAIN = 'Meta non ha risposto in tempo: non è certo che il messaggio sia partito. Non viene ritentato.'

const blocked = (status: number, code: string, error: string): SendOutcome => ({ ok: false, status, code, error })

function connectionBlock(connection: ServerConnection | null, userId: string): SendOutcome | null {
  if (!connection || connection.user_id !== userId) return blocked(404, 'connection_not_found', 'Numero non trovato.')
  if (connection.status === 'error') return blocked(409, 'reauth', "L'accesso a WhatsApp del numero non è più valido: ricollegare il numero.")
  if (connection.status !== 'active') return blocked(409, 'not_active', 'Il numero non è collegato.')
  if (connection.sending_disabled_at) return blocked(403, 'sending_disabled', "Gli invii di questo numero sono stati disattivati dall'amministratore.")
  if (connection.can_send === 'BLOCKED') return blocked(409, 'meta_blocked', 'Meta ha bloccato gli invii di questo numero: vedere lo stato del numero.')
  return null
}

async function resolveRecipient(admin: SupabaseClient, input: SendInput): Promise<ContactRow | SendOutcome> {
  if (input.contactId) {
    const contact = await getContact(admin, input.userId, input.contactId)
    return contact ?? blocked(404, 'contact_not_found', 'Contatto non trovato.')
  }
  const phone = toE164(input.phone)
  if (!phone) return blocked(400, 'invalid_number', 'Numero non valido: serve un cellulare con prefisso internazionale.')
  return upsertContact(admin, input.userId, { phone })
}

async function findReplay(admin: SupabaseClient, userId: string, key: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .select(MESSAGE_VIEW_COLUMNS)
    .eq('user_id', userId)
    .eq('idempotency_key', key)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp message: ${error.message}`)
  return data as Record<string, unknown> | null
}

async function update(admin: SupabaseClient, id: string, patch: Record<string, unknown>, onlyIfSending = false) {
  let query = admin.from('whatsapp_cloud_messages').update(patch).eq('id', id)
  if (onlyIfSending) query = query.eq('status', 'sending')
  const { error } = await query
  if (error) throw new Error(`Cannot update WhatsApp message: ${error.message}`)
}

async function readMessage(admin: SupabaseClient, id: string) {
  const { data, error } = await admin.from('whatsapp_cloud_messages').select(MESSAGE_VIEW_COLUMNS).eq('id', id).single()
  if (error) throw new Error(`Cannot load WhatsApp message: ${error.message}`)
  return data as Record<string, unknown>
}

export async function sendMessage(admin: SupabaseClient, input: SendInput): Promise<SendOutcome> {
  const loaded = await loadConnection(admin, input.connectionId)
  const stop = connectionBlock(loaded, input.userId)
  if (stop) return stop
  const connection = loaded as ServerConnection

  if (input.idempotencyKey) {
    const replay = await findReplay(admin, input.userId, input.idempotencyKey)
    if (replay) return { ok: true, replay: true, message: replay }
  }

  const recipient = await resolveRecipient(admin, input)
  if ('ok' in recipient) return recipient
  if (recipient.phone_e164 && onlyDigits(recipient.phone_e164) === onlyDigits(connection.display_phone_number)) {
    return blocked(400, 'self', 'Non si può scrivere al numero collegato stesso.')
  }
  const excluded = await isExcluded(admin, input.userId, { phone: recipient.phone_e164, waUserId: recipient.wa_user_id })
  if (excluded && input.origin === 'campaign') return blocked(409, 'excluded_campaign', 'Il contatto è nella lista di esclusione.')
  const token = connectionToken(connection)

  let type: 'text' | 'template'
  let body: string
  let category: string | null = null
  let metaPayload: Record<string, unknown>
  if (input.template) {
    const prepared = await prepareTemplate(token, connection.waba_id, input.template.name, input.template.language, input.template.variables ?? [])
    if (!prepared.ok) {
      if (prepared.graphError?.metaCode === 190) await markReauth(admin, connection)
      return blocked(prepared.status, prepared.code, prepared.error)
    }
    if (excluded && prepared.category === 'MARKETING') {
      return blocked(409, 'excluded_marketing', 'Il contatto è nella lista di esclusione: i template promozionali sono bloccati.')
    }
    if (excluded && !input.confirmExcluded) {
      return blocked(409, 'confirm_excluded', 'Il contatto è nella lista di esclusione: confermare che il messaggio è di servizio per inviarlo.')
    }
    type = 'template'
    body = prepared.text
    category = prepared.category
    metaPayload = { type: 'template', template: prepared.payload }
  } else {
    const text = (input.text ?? '').trim()
    if (!text) return blocked(400, 'empty_text', 'Il messaggio è vuoto.')
    if (text.length > MAX_TEXT) return blocked(400, 'text_too_long', `Il messaggio supera i ${MAX_TEXT} caratteri.`)
    if (windowRemainingMs(await lastInboundAt(admin, connection.id, recipient.id)) === 0) {
      return blocked(409, 'window_closed', "Sono passate più di 24 ore dall'ultimo messaggio del contatto, o non ha mai scritto: serve un template approvato.")
    }
    type = 'text'
    body = text
    metaPayload = { type: 'text', text: { body: text, preview_url: false } }
  }

  const { data: created, error } = await admin
    .from('whatsapp_cloud_messages')
    .insert({
      user_id: input.userId,
      connection_id: connection.id,
      contact_id: recipient.id,
      direction: 'out',
      origin: input.origin,
      idempotency_key: input.idempotencyKey ?? null,
      type,
      body,
      details: input.template ? { template: { name: input.template.name, language: input.template.language } } : {},
      template_category: category,
      status: 'sending',
      created_by: input.createdBy ?? null,
    })
    .select('id')
    .single()
  if (error?.code === '23505' && input.idempotencyKey) {
    const replay = await findReplay(admin, input.userId, input.idempotencyKey)
    if (replay) return { ok: true, replay: true, message: replay }
  }
  if (error) throw new Error(`Cannot create WhatsApp message: ${error.message}`)
  const messageId = created.id as string

  const to = recipient.phone_e164 ? { to: recipient.phone_e164 } : { recipient: recipient.wa_user_id }
  const result = await graphFetch<{ messages?: Array<{ id?: string }> }>(`/${connection.phone_number_id}/messages`, {
    method: 'POST',
    token,
    body: { messaging_product: 'whatsapp', recipient_type: 'individual', ...to, ...metaPayload, biz_opaque_callback_data: messageId },
  })

  if (result.ok) {
    const wamid = result.data.messages?.[0]?.id ?? null
    if (wamid) await update(admin, messageId, { wamid })
    await update(admin, messageId, { status: 'accepted' }, true)
    // Un template (a pagamento) accettato: il metodo di pagamento e' di nuovo a posto.
    if (type === 'template') await resolveAlert(admin, `payment:${connection.id}`)
    return { ok: true, replay: false, message: await readMessage(admin, messageId) }
  }

  if (result.error.httpStatus === null) {
    console.error(`[whatsapp-send] esito incerto (messaggio ${messageId}): ${result.error.message}`)
    await update(admin, messageId, { status: 'uncertain', error_reason: UNCERTAIN }, true)
    return { ok: false, status: 504, code: 'uncertain', error: UNCERTAIN, message: await readMessage(admin, messageId) }
  }

  const code = result.error.metaCode
  const verdict = classifyMetaError(code)
  console.warn(`[whatsapp-send] rifiutato da Meta (messaggio ${messageId}): ${code ?? result.error.httpStatus} ${result.error.message}`)
  await update(admin, messageId, { status: 'failed', failed_at: new Date().toISOString(), error_code: code, error_reason: verdict.reason }, true)
  if (verdict.reauth) await markReauth(admin, connection)
  if (verdict.marketingOptOut) {
    await addExclusion(admin, { userId: input.userId, phone: recipient.phone_e164, waUserId: recipient.wa_user_id, source: 'meta', connectionId: connection.id })
  }
  if (code === 131042) {
    await openAlert(admin, {
      userId: input.userId,
      connectionId: connection.id,
      kind: 'payment',
      severity: 'critical',
      message: `Meta non accetta i messaggi a pagamento del numero ${connectionLabel(connection)}: manca un metodo di pagamento valido su WhatsApp Manager.`,
      key: `payment:${connection.id}`,
    })
  }
  return { ok: false, status: 502, code: 'meta_rejected', error: verdict.reason, message: await readMessage(admin, messageId) }
}
