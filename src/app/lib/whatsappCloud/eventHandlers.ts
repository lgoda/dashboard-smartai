/**
 * Cosa fa la dashboard con ogni elemento registrato in ingresso. Ogni gestore e' ripetibile: un elemento ripreso
 * dopo un errore a meta' non produce doppi messaggi ne' doppie conferme.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlert } from './alerts'
import { onCampaignReply, onCampaignStatus } from './campaignRecipients'
import { linkIdentity, upsertContact, type ContactRow } from './contacts'
import { addExclusion } from './exclusions'
import { describeMessage, editOrRevoke, metaTime, type MessageContent } from './messageContent'
import { markEditOrRevoke, storeHistoryMessages, storeMessage, type NewMessage } from './messages'
import { classifyMetaError } from './metaErrors'
import { isOptOutText } from './optOut'
import { fromWaId, onlyDigits } from './phone'
import { sendMessage } from './send'
import { connectionLabel, type ServerConnection } from './serverConnection'
import { getSettings } from './settings'

type Obj = Record<string, unknown>
export type HandlerOutcome = 'done' | 'ignored'

const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): Obj[] => (Array.isArray(value) ? value.filter(isObj) : [])
const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OUT_STATUSES = ['sent', 'delivered', 'read', 'failed', 'played']

function profileName(contact: Obj): string | null {
  return isObj(contact.profile) ? str(contact.profile.name) : null
}

/** STOP (o un pulsante equivalente) dal contatto: esclusione e una sola conferma a testo fisso. Torna se lo era. */
async function handleOptOut(admin: SupabaseClient, connection: ServerConnection, contact: ContactRow, content: MessageContent, wamid: string): Promise<boolean> {
  if (!['text', 'button', 'interactive'].includes(content.type)) return false
  const settings = await getSettings(admin, connection.user_id)
  const candidates = [content.body, str(content.details.payload)]
  if (!candidates.some((text) => isOptOutText(text, settings.optoutKeywords))) return false
  const added = await addExclusion(admin, {
    userId: connection.user_id,
    phone: contact.phone_e164,
    waUserId: contact.wa_user_id,
    source: content.type === 'text' ? 'keyword' : 'button',
    connectionId: connection.id,
  })
  if (!added) return true
  const sent = await sendMessage(admin, {
    userId: connection.user_id,
    connectionId: connection.id,
    contactId: contact.id,
    text: settings.optoutConfirmation,
    origin: 'system',
    idempotencyKey: `optout:${wamid}`,
  })
  if (!sent.ok) console.warn(`[whatsapp-events] conferma di disiscrizione non inviata (contatto ${contact.id}): ${sent.code}`)
  return true
}

/** Cambio di numero o di identificativo del contatto: annotato, senza fondere anagrafiche. */
async function handleSystem(admin: SupabaseClient, connection: ServerConnection, message: Obj) {
  const system = isObj(message.system) ? message.system : {}
  if (system.type === 'user_changed_number') {
    const newPhone = fromWaId(system.wa_id)
    const oldPhone = fromWaId(message.from)
    const oldUserId = str(message.from_user_id)
    if (!newPhone || (!oldPhone && !oldUserId)) return
    const column = oldUserId ? 'wa_user_id' : 'phone_e164'
    const { error } = await admin
      .from('whatsapp_cloud_contacts')
      .update({ phone_changed_to: newPhone })
      .eq('user_id', connection.user_id)
      .eq(column, (oldUserId ?? oldPhone) as string)
    if (error) throw new Error(`Cannot annotate WhatsApp contact: ${error.message}`)
  }
  if (system.type === 'user_changed_user_id') {
    const next = str(system.user_id) ?? str(message.user_id)
    const previous = str(system.previous_user_id) ?? str(message.previous_user_id)
    if (!next || !previous) return
    const { error } = await admin
      .from('whatsapp_cloud_contacts')
      .update({ wa_user_id: next })
      .eq('user_id', connection.user_id)
      .eq('wa_user_id', previous)
    if (error && error.code !== '23505') throw new Error(`Cannot update WhatsApp contact: ${error.message}`)
  }
}

export async function handleMessageItem(admin: SupabaseClient, connection: ServerConnection, payload: Obj): Promise<HandlerOutcome> {
  const message = isObj(payload.message) ? payload.message : {}
  const wamid = str(message.id)
  if (!wamid || message.group_id) return 'ignored'
  const at = metaTime(message.timestamp, payload.time as number | null)

  const change = editOrRevoke(message)
  if (change) return (await markEditOrRevoke(admin, connection.id, change, at)) ? 'done' : 'ignored'
  if (message.type === 'system') {
    await handleSystem(admin, connection, message)
    return 'done'
  }

  const info = list(payload.contacts)[0] ?? {}
  const identity = {
    phone: fromWaId(message.from) ?? fromWaId(info.wa_id),
    waUserId: str(message.from_user_id) ?? str(info.user_id),
    profileName: profileName(info),
  }
  if (!identity.phone && !identity.waUserId) return 'ignored'
  const contact = await upsertContact(admin, connection.user_id, identity)
  const content = describeMessage(message)
  await storeMessage(admin, {
    user_id: connection.user_id,
    connection_id: connection.id,
    contact_id: contact.id,
    direction: 'in',
    origin: 'contact',
    wamid,
    content,
    status: 'received',
    occurred_at: at,
  })
  // L'esclusione copre entrambi gli identificativi del messaggio, anche quelli che il contatto non ha potuto prendere.
  const target = { ...contact, phone_e164: contact.phone_e164 ?? identity.phone, wa_user_id: contact.wa_user_id ?? identity.waUserId }
  const optOut = await handleOptOut(admin, connection, target, content, wamid)
  await onCampaignReply(admin, connection.user_id, contact.id, optOut, new Date(at))
  return 'done'
}

export async function handleStatusItem(admin: SupabaseClient, connection: ServerConnection, payload: Obj): Promise<HandlerOutcome> {
  const status = isObj(payload.status) ? payload.status : {}
  const kind = str(status.status)
  if (!kind || !OUT_STATUSES.includes(kind)) return 'ignored'
  const error = list(status.errors)[0]
  const code = typeof error?.code === 'number' ? error.code : null
  const ref = str(status.biz_opaque_callback_data)

  const { data, error: rpcError } = await admin.rpc('whatsapp_cloud_apply_status', {
    p_connection_id: connection.id,
    p_wamid: str(status.id),
    p_message_id: ref && UUID.test(ref) ? ref : null,
    p_status: kind,
    p_at: metaTime(status.timestamp, payload.time as number | null),
    p_error_code: code,
    p_error_reason: kind === 'failed' ? classifyMetaError(code).reason : null,
    p_pricing: isObj(status.pricing) ? status.pricing : null,
  })
  if (rpcError) throw new Error(`Cannot apply WhatsApp status: ${rpcError.message}`)
  const result = data as { message_id: string; contact_id: string; origin: string; status: string } | null
  if (!result) return 'ignored'
  if (result.origin === 'campaign') await onCampaignStatus(admin, result.message_id)

  await linkIdentity(admin, connection.user_id, result.contact_id, { phone: fromWaId(status.recipient_id), waUserId: str(status.recipient_user_id) })
  // Decise sullo stato finale e non sulla transizione: un elemento ripreso dopo un errore a meta' le completa.
  const failedWith = (wanted: number) => result.status === 'failed' && code === wanted
  if (failedWith(131050)) {
    const { data: contact, error: contactError } = await admin
      .from('whatsapp_cloud_contacts')
      .select('phone_e164, wa_user_id')
      .eq('id', result.contact_id)
      .single()
    if (contactError) throw new Error(`Cannot load WhatsApp contact: ${contactError.message}`)
    await addExclusion(admin, {
      userId: connection.user_id,
      phone: contact.phone_e164 as string | null,
      waUserId: contact.wa_user_id as string | null,
      source: 'meta',
      connectionId: connection.id,
    })
  }
  if (failedWith(131042)) {
    await openAlert(admin, {
      userId: connection.user_id,
      connectionId: connection.id,
      kind: 'payment',
      severity: 'critical',
      message: `Meta non accetta i messaggi a pagamento del numero ${connectionLabel(connection)}: manca un metodo di pagamento valido su WhatsApp Manager.`,
      key: `payment:${connection.id}`,
    })
  }
  return 'done'
}

/** Messaggio scritto dal titolare nell'app sul telefono: uscita "dal telefono", la finestra non cambia. */
export async function handleEchoItem(admin: SupabaseClient, connection: ServerConnection, payload: Obj): Promise<HandlerOutcome> {
  const echo = isObj(payload.echo) ? payload.echo : {}
  const wamid = str(echo.id)
  if (!wamid) return 'ignored'
  const at = metaTime(echo.timestamp, payload.time as number | null)

  const change = editOrRevoke(echo)
  if (change) return (await markEditOrRevoke(admin, connection.id, change, at)) ? 'done' : 'ignored'
  const info = list(payload.contacts)[0] ?? {}
  const identity = {
    phone: fromWaId(echo.to) ?? fromWaId(info.wa_id),
    waUserId: str(echo.to_user_id) ?? str(info.user_id),
  }
  if (!identity.phone && !identity.waUserId) return 'ignored'
  const contact = await upsertContact(admin, connection.user_id, identity)
  await storeMessage(admin, {
    user_id: connection.user_id,
    connection_id: connection.id,
    contact_id: contact.id,
    direction: 'out',
    origin: 'phone',
    wamid,
    content: describeMessage(echo),
    status: 'sent',
    occurred_at: at,
    sent_at: at,
  })
  return 'done'
}

function historyStatus(message: Obj): string {
  const status = isObj(message.history_context) ? str(message.history_context.status) : null
  if (status === 'error') return 'failed'
  if (status && ['delivered', 'read', 'played', 'sent'].includes(status)) return status
  return 'sent'
}

/** Una conversazione della cronologia: archiviata con il segno "cronologia", senza effetti collaterali. */
export async function handleHistoryItem(admin: SupabaseClient, connection: ServerConnection, payload: Obj): Promise<HandlerOutcome> {
  const stored = isObj(payload.thread) ? await storeHistoryThread(admin, connection, payload.thread) : false
  const metadata = isObj(payload.metadata) ? payload.metadata : {}
  if (Number(metadata.progress) !== 100) return stored ? 'done' : 'ignored'
  const { error } = await admin.from('whatsapp_cloud_connections').update({ history_status: 'completed' }).eq('id', connection.id)
  if (error) throw new Error(`Cannot update WhatsApp history status: ${error.message}`)
  return 'done'
}

async function storeHistoryThread(admin: SupabaseClient, connection: ServerConnection, thread: Obj): Promise<boolean> {
  const context = isObj(thread.context) ? thread.context : {}
  const identity = { phone: fromWaId(context.wa_id) ?? fromWaId(thread.id), waUserId: str(context.user_id) }
  if (!identity.phone && !identity.waUserId) return false
  const contact = await upsertContact(admin, connection.user_id, identity)
  const business = onlyDigits(connection.display_phone_number)

  const rows: NewMessage[] = list(thread.messages).flatMap((message) => {
    const wamid = str(message.id)
    if (!wamid) return []
    const outbound = business ? onlyDigits(str(message.from)) === business : !str(message.from_user_id)
    const at = metaTime(message.timestamp)
    return [
      {
        user_id: connection.user_id,
        connection_id: connection.id,
        contact_id: contact.id,
        direction: outbound ? ('out' as const) : ('in' as const),
        origin: outbound ? ('phone' as const) : ('contact' as const),
        wamid,
        content: { ...describeMessage(message), media: null },
        status: outbound ? historyStatus(message) : 'received',
        occurred_at: at,
        sent_at: outbound ? at : null,
      },
    ]
  })
  await storeHistoryMessages(admin, rows)
  return true
}

/** Cronologia rifiutata dal titolare (2593109) o non disponibile: nota sulla connessione, nessun errore al cliente. */
export async function handleHistoryError(admin: SupabaseClient, connection: ServerConnection, payload: Obj): Promise<HandlerOutcome> {
  const code = list(payload.errors)[0]?.code
  const { error } = await admin
    .from('whatsapp_cloud_connections')
    .update({ history_status: code === 2593109 ? 'refused' : 'failed' })
    .eq('id', connection.id)
  if (error) throw new Error(`Cannot update WhatsApp history status: ${error.message}`)
  return 'done'
}
