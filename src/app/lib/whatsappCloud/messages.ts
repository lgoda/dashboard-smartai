/**
 * Archivio dei messaggi: scrittura idempotente per identificativo di Meta, modifiche ed eliminazioni, finestra di
 * 24 ore, lettura per il registro attivita'.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { MediaRef, MessageContent } from './messageContent'

export type NewMessage = {
  user_id: string
  connection_id: string
  contact_id: string
  direction: 'in' | 'out'
  origin: 'contact' | 'phone' | 'dashboard' | 'system' | 'test' | 'campaign' | 'ai'
  wamid: string
  content: MessageContent
  status: string
  occurred_at: string
  sent_at?: string | null
  is_history?: boolean
}

function messageRow(message: NewMessage) {
  return {
    user_id: message.user_id,
    connection_id: message.connection_id,
    contact_id: message.contact_id,
    direction: message.direction,
    origin: message.origin,
    wamid: message.wamid,
    type: message.content.type,
    body: message.content.body,
    details: message.content.details,
    status: message.status,
    occurred_at: message.occurred_at,
    sent_at: message.sent_at ?? null,
    is_history: message.is_history ?? false,
  }
}

/**
 * Archivia un messaggio arrivato da Meta, una volta sola per identificativo di Meta sullo stesso numero, e il suo
 * media da scaricare. Ripetibile: una ripresa dopo un errore a meta' completa cio' che manca. Torna l'id.
 */
export async function storeMessage(admin: SupabaseClient, message: NewMessage): Promise<string> {
  const { error } = await admin
    .from('whatsapp_cloud_messages')
    .upsert(messageRow(message), { onConflict: 'connection_id,wamid', ignoreDuplicates: true })
  if (error) throw new Error(`Cannot store WhatsApp message: ${error.message}`)
  const { data, error: readError } = await admin
    .from('whatsapp_cloud_messages')
    .select('id')
    .eq('connection_id', message.connection_id)
    .eq('wamid', message.wamid)
    .single()
  if (readError) throw new Error(`Cannot load WhatsApp message: ${readError.message}`)
  const id = data.id as string
  if (message.content.media) await addMedia(admin, message.user_id, id, message.content.media)
  return id
}

/** Messaggi della cronologia, a blocchi: nessun media scaricato, nessun effetto collaterale. */
export async function storeHistoryMessages(admin: SupabaseClient, messages: NewMessage[]) {
  for (let i = 0; i < messages.length; i += 500) {
    const rows = messages.slice(i, i + 500).map((m) => messageRow({ ...m, is_history: true }))
    const { error } = await admin
      .from('whatsapp_cloud_messages')
      .upsert(rows, { onConflict: 'connection_id,wamid', ignoreDuplicates: true })
    if (error) throw new Error(`Cannot store WhatsApp history: ${error.message}`)
  }
}

async function addMedia(admin: SupabaseClient, userId: string, messageId: string, media: MediaRef) {
  const { error } = await admin.from('whatsapp_cloud_media').upsert(
    {
      user_id: userId,
      message_id: messageId,
      media_id: media.mediaId,
      mime_type: media.mimeType,
      file_name: media.fileName,
      sha256: media.sha256,
    },
    { onConflict: 'message_id', ignoreDuplicates: true }
  )
  if (error) throw new Error(`Cannot store WhatsApp media: ${error.message}`)
}

/** Meta non garantisce l'ordine: entro questo tempo una modifica senza originale aspetta che l'originale arrivi. */
const EDIT_WAIT_MS = 10 * 60 * 1000

/**
 * Segna la modifica o l'eliminazione sul messaggio originale. Originale assente: se la modifica e' recente
 * l'errore fa riprendere l'elemento piu' tardi; se e' vecchia l'originale non e' in archivio e si ignora (false).
 */
export async function markEditOrRevoke(
  admin: SupabaseClient,
  connectionId: string,
  change: { kind: 'edit' | 'revoke'; originalId: string; content: MessageContent | null },
  at: string
): Promise<boolean> {
  const { data: original, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('id, details')
    .eq('connection_id', connectionId)
    .eq('wamid', change.originalId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp message: ${error.message}`)
  if (!original) {
    if (Date.now() - new Date(at).getTime() < EDIT_WAIT_MS) throw new Error(`Original message ${change.originalId} not stored yet: retry later`)
    return false
  }
  const patch =
    change.kind === 'revoke'
      ? { deleted_at: at }
      : { edited_at: at, body: change.content?.body ?? null, details: { ...(original.details as object), edited: true } }
  const { error: updateError } = await admin.from('whatsapp_cloud_messages').update(patch).eq('id', original.id)
  if (updateError) throw new Error(`Cannot update WhatsApp message: ${updateError.message}`)
  return true
}

/** Ora dell'ultimo messaggio vero del contatto su quel numero (la cronologia non apre la finestra). */
export async function lastInboundAt(admin: SupabaseClient, connectionId: string, contactId: string): Promise<string | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('occurred_at')
    .eq('connection_id', connectionId)
    .eq('contact_id', contactId)
    .eq('direction', 'in')
    .eq('is_history', false)
    .order('occurred_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp window: ${error.message}`)
  return (data?.occurred_at as string | undefined) ?? null
}

export const MESSAGE_VIEW_COLUMNS =
  'id, connection_id, contact_id, direction, origin, wamid, type, body, details, template_category, status, occurred_at, sent_at, delivered_at, read_at, played_at, failed_at, error_code, error_reason, is_history, edited_at, deleted_at, created_at'

/** Posizione nel registro: ora e id dell'ultimo messaggio visto (l'id separa i messaggi con la stessa ora). */
export type MessageCursor = { at: string; id: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const encodeCursor = (message: { occurred_at: string; id: string }) => `${message.occurred_at}|${message.id}`

/** Null se il cursore non e' valido. */
export function decodeCursor(raw: string): MessageCursor | null {
  const [at, id] = raw.split('|')
  if (!at || !id || !UUID.test(id) || Number.isNaN(Date.parse(at))) return null
  return { at, id }
}

/** Registro attivita' di un numero, dal piu' recente; `cursor` per la pagina successiva. */
export async function listMessages(admin: SupabaseClient, userId: string, connectionId: string, cursor: MessageCursor | null, limit = 50) {
  let query = admin
    .from('whatsapp_cloud_messages')
    .select(`${MESSAGE_VIEW_COLUMNS}, contact:whatsapp_cloud_contacts(id, phone_e164, wa_user_id, profile_name, display_name), media:whatsapp_cloud_media(id, status, mime_type, file_name, size_bytes)`)
    .eq('user_id', userId)
    .eq('connection_id', connectionId)
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)
  if (cursor) query = query.or(`occurred_at.lt."${cursor.at}",and(occurred_at.eq."${cursor.at}",id.lt.${cursor.id})`)
  const { data, error } = await query
  if (error) throw new Error(`Cannot list WhatsApp messages: ${error.message}`)
  return data ?? []
}
