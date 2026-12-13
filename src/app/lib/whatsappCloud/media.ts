/**
 * Media dei messaggi: scaricati da Meta subito dopo l'arrivo (l'indirizzo vale 5 minuti, l'identificativo 7 giorni)
 * e conservati nel bucket privato. Oltre 16 MB, o dopo troppi tentativi, resta un segnaposto col motivo.
 * Il browser li apre solo con un collegamento firmato di breve durata, dopo il controllo del proprietario.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { graphFetch } from './graph'
import { connectionToken, loadConnection, markReauth, type ServerConnection } from './serverConnection'

const BUCKET = 'whatsapp-media'
const MAX_BYTES = 16 * 1024 * 1024
const MEDIA_ID_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ATTEMPTS = 6
const SIGNED_URL_SECONDS = 300
/** Un download non deve superare la scadenza di chi lo chiama: chi lo avvia lascia almeno questo margine. */
export const DOWNLOAD_TIMEOUT_MS = 15_000

type MediaRow = {
  id: string
  user_id: string
  message_id: string
  media_id: string | null
  mime_type: string | null
  attempts: number
  created_at: string
  updated_at: string
  message: { connection_id: string }
}

/** Solo se ancora in attesa: webhook e orologio possono prendere lo stesso file, vince la prima scrittura. */
async function setMedia(admin: SupabaseClient, id: string, patch: Record<string, unknown>) {
  const { error } = await admin.from('whatsapp_cloud_media').update(patch).eq('id', id).eq('status', 'pending')
  if (error) throw new Error(`Cannot update WhatsApp media: ${error.message}`)
}

async function retryLater(admin: SupabaseClient, row: MediaRow, reason: string) {
  const attempts = row.attempts + 1
  await setMedia(admin, row.id, { attempts, status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', last_error: reason.slice(0, 300) })
}

async function downloadOne(admin: SupabaseClient, row: MediaRow, connection: ServerConnection) {
  if (!row.media_id || Date.now() - new Date(row.created_at).getTime() > MEDIA_ID_TTL_MS) {
    return setMedia(admin, row.id, { status: 'expired', last_error: 'Il file non è più disponibile su Meta.' })
  }
  const token = connectionToken(connection)
  const info = await graphFetch<{ url?: string; mime_type?: string; file_size?: string | number }>(`/${row.media_id}`, { token })
  if (!info.ok) {
    if (info.error.metaCode === 190) await markReauth(admin, connection)
    return retryLater(admin, row, `${info.error.metaCode ?? info.error.httpStatus ?? 'rete'} ${info.error.message}`)
  }
  if (Number(info.data.file_size) > MAX_BYTES) {
    return setMedia(admin, row.id, { status: 'too_large', size_bytes: Number(info.data.file_size), last_error: 'Il file supera i 16 MB: non viene conservato.' })
  }
  if (!info.data.url) return retryLater(admin, row, 'Meta non ha indicato l\'indirizzo del file.')

  let bytes: ArrayBuffer
  try {
    const response = await fetch(info.data.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), cache: 'no-store' })
    if (!response.ok) return retryLater(admin, row, `Download ${response.status}`)
    bytes = await response.arrayBuffer()
  } catch (error) {
    return retryLater(admin, row, `Download non riuscito: ${(error as Error).message}`)
  }
  if (bytes.byteLength > MAX_BYTES) {
    return setMedia(admin, row.id, { status: 'too_large', size_bytes: bytes.byteLength, last_error: 'Il file supera i 16 MB: non viene conservato.' })
  }

  const mimeType = info.data.mime_type ?? row.mime_type ?? 'application/octet-stream'
  const path = `${row.user_id}/${row.message_id}/${row.id}`
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mimeType, upsert: true })
  if (error) return retryLater(admin, row, `Archiviazione non riuscita: ${error.message}`)
  await setMedia(admin, row.id, { status: 'stored', storage_path: path, size_bytes: bytes.byteLength, mime_type: mimeType, last_error: null })
}

/** Attesa crescente tra i tentativi: 1, 2, 4, 8, 16 minuti. */
function due(row: MediaRow): boolean {
  if (row.attempts === 0) return true
  return Date.now() - new Date(row.updated_at).getTime() > 2 ** (row.attempts - 1) * 60_000
}

/** Oltre i 7 giorni Meta non ha piu' il file: anche i media di connessioni scollegate escono dalla coda. */
async function expireOldMedia(admin: SupabaseClient) {
  const { error } = await admin
    .from('whatsapp_cloud_media')
    .update({ status: 'expired', last_error: 'Il file non è più disponibile su Meta.' })
    .eq('status', 'pending')
    .lt('created_at', new Date(Date.now() - MEDIA_ID_TTL_MS).toISOString())
  if (error) throw new Error(`Cannot expire WhatsApp media: ${error.message}`)
}

/**
 * Scarica i media in attesa delle sole connessioni attive, i piu' vecchi prima. Un nuovo download parte solo se
 * resta il tempo per finirlo prima della scadenza.
 */
export async function downloadPendingMedia(admin: SupabaseClient, options: { deadline: number; limit: number }) {
  await expireOldMedia(admin)
  const { data, error } = await admin
    .from('whatsapp_cloud_media')
    .select(
      'id, user_id, message_id, media_id, mime_type, attempts, created_at, updated_at, message:whatsapp_cloud_messages!inner(connection_id, connection:whatsapp_cloud_connections!inner(status))',
    )
    .eq('status', 'pending')
    .eq('message.connection.status', 'active')
    .order('updated_at', { ascending: true })
    .limit(options.limit * 4)
  if (error) throw new Error(`Cannot list WhatsApp media: ${error.message}`)
  const rows = ((data ?? []) as unknown as MediaRow[]).filter(due).slice(0, options.limit)
  const connections = new Map<string, ServerConnection | null>()
  let done = 0
  for (const row of rows) {
    if (Date.now() + DOWNLOAD_TIMEOUT_MS + 5_000 > options.deadline) break
    const connectionId = row.message.connection_id
    if (!connections.has(connectionId)) connections.set(connectionId, await loadConnection(admin, connectionId))
    const connection = connections.get(connectionId)
    if (!connection || connection.status !== 'active') continue
    await downloadOne(admin, row, connection)
    done++
  }
  return done
}

/** Il motivo per il cliente; il testo tecnico resta in `last_error` per l'amministratore. */
const MEDIA_REASONS: Record<string, string> = {
  pending: 'Il file è in fase di scaricamento da WhatsApp.',
  too_large: 'Il file supera i 16 MB: non viene conservato.',
  failed: 'Il file non si è potuto scaricare da WhatsApp.',
  expired: 'Il file non è più disponibile.',
  not_downloaded: 'Il file non è stato scaricato.',
}

/** Collegamento firmato di 5 minuti al file, solo per il proprietario. Null se il file non c'e'. */
export async function signedMediaUrl(admin: SupabaseClient, userId: string, mediaId: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_media')
    .select('storage_path, status, file_name, mime_type')
    .eq('id', mediaId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp media: ${error.message}`)
  if (!data) return null
  if (data.status !== 'stored' || !data.storage_path) {
    return { url: null, status: data.status as string, reason: MEDIA_REASONS[data.status as string] ?? 'Il file non è disponibile.' }
  }
  const signed = await admin.storage.from(BUCKET).createSignedUrl(data.storage_path as string, SIGNED_URL_SECONDS)
  if (signed.error) throw new Error(`Cannot sign WhatsApp media: ${signed.error.message}`)
  return { url: signed.data.signedUrl, status: 'stored', reason: null, fileName: data.file_name as string | null, mimeType: data.mime_type as string | null }
}
