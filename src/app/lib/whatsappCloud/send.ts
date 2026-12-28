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
import { MAX_CAPTION, OUTGOING_MEDIA, type OutgoingKind } from './conversationRules'
import { describeGraphError, graphFetch } from './graph'
import { lastInboundAt, MESSAGE_VIEW_COLUMNS } from './messages'
import { classifyMetaError } from './metaErrors'
import { attachOutgoingFile, loadOutgoingFile, uploadToMeta, type OutgoingFile } from './outgoingMedia'
import { onlyDigits, toE164 } from './phone'
import { connectionLabel, connectionToken, loadConnection, markReauth, type ServerConnection } from './serverConnection'
import { prepareTemplate, type TemplateChoice } from './templateSend'
import { windowRemainingMs } from './window'

export type SendOrigin = 'dashboard' | 'system' | 'test' | 'ai' | 'campaign'

export type SendInput = {
  userId: string
  connectionId: string
  contactId?: string | null
  phone?: string | null
  text?: string | null
  template?: TemplateChoice | null
  origin: SendOrigin
  idempotencyKey?: string | null
  createdBy?: string | null
  /** Conferma esplicita per un template non marketing verso un contatto escluso. */
  confirmExcluded?: boolean
  /** La campagna diretta che invia: per soglie d'errore, costi e vista dell'amministratore. */
  campaignId?: string | null
  /** Allegato gia' caricato nel bucket (immagine o PDF), con didascalia facoltativa: solo a finestra aperta. */
  media?: { path: string; caption?: string | null; fileName?: string | null } | null
}

export type SendOutcome =
  | { ok: true; replay: boolean; message: Record<string, unknown> }
  | { ok: false; status: number; code: string; error: string; message?: Record<string, unknown> }

const MAX_TEXT = 4096
const UNCERTAIN = 'Meta non ha risposto in tempo: non è certo che il messaggio sia partito. Non viene ritentato.'
/** Prove di template per numero in un'ora: la prova non deve diventare un canale di invio (AC31). */
const TEST_TEMPLATES_PER_HOUR = 10
const HOUR_MS = 60 * 60 * 1000

const blocked = (status: number, code: string, error: string): SendOutcome => ({ ok: false, status, code, error })

/** Undicesima prova nell'ultima ora: bloccata, con l'ora da cui si potra' riprovare. */
async function testLimitBlock(admin: SupabaseClient, connectionId: string): Promise<SendOutcome | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('created_at')
    .eq('connection_id', connectionId)
    .eq('origin', 'test')
    .eq('type', 'template')
    .gt('created_at', new Date(Date.now() - HOUR_MS).toISOString())
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Cannot count WhatsApp test messages: ${error.message}`)
  const rows = data ?? []
  if (rows.length < TEST_TEMPLATES_PER_HOUR) return null
  const nextAt = new Date(new Date(rows[rows.length - TEST_TEMPLATES_PER_HOUR].created_at as string).getTime() + HOUR_MS)
  const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).format(nextAt)
  return blocked(429, 'test_limit', `Hai già fatto ${TEST_TEMPLATES_PER_HOUR} prove nell'ultima ora con questo numero: potrai riprovare dalle ${time}.`)
}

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

  let type: 'text' | 'template' | OutgoingKind
  let body: string | null
  let file: OutgoingFile | null = null
  let fileName = ''
  let category: string | null = null
  let metaPayload: Record<string, unknown>
  let details: Record<string, unknown> = {}
  if (input.template) {
    if (input.origin === 'test') {
      const limit = await testLimitBlock(admin, connection.id)
      if (limit) return limit
    }
    const contactName = recipient.display_name ?? recipient.profile_name
    const prepared = await prepareTemplate(admin, token, connection.waba_id, input.template, contactName)
    if (!prepared.ok) {
      if (prepared.graphError?.metaCode === 190) await markReauth(admin, connection)
      return blocked(prepared.status, prepared.code, prepared.error)
    }
    if (excluded && prepared.category === 'MARKETING') {
      return blocked(409, 'excluded_marketing', 'Il contatto è nella lista di esclusione: i template Marketing sono bloccati.')
    }
    if (excluded && !input.confirmExcluded) {
      return blocked(409, 'confirm_excluded', 'Il contatto è nella lista di esclusione: confermare che il messaggio è di Utilità per inviarlo.')
    }
    type = 'template'
    body = prepared.text
    category = prepared.category
    metaPayload = { type: 'template', template: prepared.payload }
    details = { template: { id: prepared.templateId, name: prepared.name, language: prepared.language } }
  } else if (input.media) {
    const caption = (input.media.caption ?? '').trim()
    if (caption.length > MAX_CAPTION) return blocked(400, 'caption_too_long', `La didascalia supera i ${MAX_CAPTION} caratteri.`)
    if (windowRemainingMs(await lastInboundAt(admin, connection.id, recipient.id)) === 0) {
      return blocked(409, 'window_closed', "Sono passate più di 24 ore dall'ultimo messaggio del contatto: i file si possono inviare solo a finestra aperta.")
    }
    const loadedFile = await loadOutgoingFile(admin, input.userId, input.media.path)
    if ('error' in loadedFile) return blocked(400, 'invalid_file', loadedFile.error)
    file = loadedFile
    fileName = (input.media.fileName ?? '').trim().slice(0, 200) || `file.${OUTGOING_MEDIA[file.mimeType].ext}`
    type = OUTGOING_MEDIA[file.mimeType].kind
    body = caption || null
    details = { fileName, mimeType: file.mimeType }
    metaPayload = {}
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
      details,
      template_category: category,
      status: 'sending',
      created_by: input.createdBy ?? null,
      campaign_id: input.campaignId ?? null,
    })
    .select('id')
    .single()
  if (error?.code === '23505' && input.idempotencyKey) {
    const replay = await findReplay(admin, input.userId, input.idempotencyKey)
    if (replay) return { ok: true, replay: true, message: replay }
  }
  if (error) throw new Error(`Cannot create WhatsApp message: ${error.message}`)
  const messageId = created.id as string

  if (file) {
    await attachOutgoingFile(admin, input.userId, messageId, file, fileName)
    const uploaded = await uploadToMeta(token, connection.phone_number_id, file, fileName)
    const mediaId = uploaded.ok ? uploaded.data.id : null
    if (!mediaId) {
      const reason = uploaded.ok
        ? 'WhatsApp non ha accettato il file.'
        : uploaded.error.httpStatus === null
          ? 'WhatsApp non ha risposto durante il caricamento del file: il messaggio non è partito, si può riprovare.'
          : classifyMetaError(uploaded.error.metaCode).reason
      console.warn(`[whatsapp-send] file non caricato su Meta (messaggio ${messageId}): ${uploaded.ok ? 'senza id' : describeGraphError(uploaded.error)}`)
      await update(admin, messageId, { status: 'failed', failed_at: new Date().toISOString(), error_code: uploaded.ok ? null : uploaded.error.metaCode, error_reason: reason }, true)
      if (!uploaded.ok && classifyMetaError(uploaded.error.metaCode).reauth) await markReauth(admin, connection)
      return { ok: false, status: 502, code: 'meta_rejected', error: reason, message: await readMessage(admin, messageId) }
    }
    const caption = body ? { caption: body } : {}
    metaPayload = type === 'document'
      ? { type, document: { id: mediaId, filename: fileName, ...caption } }
      : { type, image: { id: mediaId, ...caption } }
  }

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
