/**
 * Allegati in uscita: il browser carica il file nel bucket privato con un indirizzo firmato (Vercel non accetta
 * corpi oltre 4,5 MB, un PDF arriva a 16 MB); il server lo rilegge, ne controlla tipo vero e dimensione, lo carica
 * su Meta e lo tiene come media del messaggio.
 */

import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkOutgoingFile, OUTGOING_MEDIA, sniffMime } from './conversationRules'
import { graphFetch, type GraphResult } from './graph'

const BUCKET = 'whatsapp-media'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

export type OutgoingFile = { path: string; bytes: Uint8Array; mimeType: string; size: number }

/** Indirizzo firmato per caricare un file nella cartella dell'utente; il tipo dichiarato si ricontrolla all'invio. */
export async function createUploadSlot(admin: SupabaseClient, userId: string, mimeType: string, size: number) {
  const problem = checkOutgoingFile(mimeType, size)
  if (problem) return { error: problem }
  const path = `${userId}/out/${randomUUID()}.${OUTGOING_MEDIA[mimeType].ext}`
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path)
  if (error) throw new Error(`Cannot create WhatsApp upload slot: ${error.message}`)
  return { path: data.path, token: data.token }
}

/** Il file caricato dall'utente, se e' suo, non ancora usato, e del tipo e della dimensione ammessi. */
export async function loadOutgoingFile(admin: SupabaseClient, userId: string, path: string): Promise<OutgoingFile | { error: string }> {
  if (!new RegExp(`^${userId}/out/${UUID}\\.(jpg|png|pdf)$`).test(path)) return { error: 'File non trovato: caricalo di nuovo.' }
  const { data: used, error: usedError } = await admin.from('whatsapp_cloud_media').select('id').eq('storage_path', path).limit(1)
  if (usedError) throw new Error(`Cannot check WhatsApp media: ${usedError.message}`)
  if ((used ?? []).length > 0) return { error: 'Questo file è già stato inviato: caricalo di nuovo.' }
  const { data, error } = await admin.storage.from(BUCKET).download(path)
  if (error || !data) return { error: 'File non trovato: caricalo di nuovo.' }
  const bytes = new Uint8Array(await data.arrayBuffer())
  const mimeType = sniffMime(bytes)
  const problem = mimeType ? checkOutgoingFile(mimeType, bytes.length) : 'Si possono inviare solo immagini JPEG o PNG e documenti PDF.'
  if (problem || !mimeType) return { error: problem ?? 'File non ammesso.' }
  return { path, bytes, mimeType, size: bytes.length }
}

/** Il file su Meta: l'identificativo vale per l'invio dal numero che l'ha caricato. */
export function uploadToMeta(token: string, phoneNumberId: string, file: OutgoingFile, fileName: string): Promise<GraphResult<{ id?: string }>> {
  const form = new FormData()
  form.append('messaging_product', 'whatsapp')
  form.append('type', file.mimeType)
  form.append('file', new Blob([file.bytes as BlobPart], { type: file.mimeType }), fileName)
  return graphFetch<{ id?: string }>(`/${phoneNumberId}/media`, { method: 'POST', token, body: form })
}

/** Il file come media del messaggio: visibile nella conversazione, eliminato con la conservazione dei media. */
export async function attachOutgoingFile(admin: SupabaseClient, userId: string, messageId: string, file: OutgoingFile, fileName: string) {
  const { error } = await admin.from('whatsapp_cloud_media').insert({
    user_id: userId,
    message_id: messageId,
    mime_type: file.mimeType,
    file_name: fileName,
    size_bytes: file.size,
    storage_path: file.path,
    status: 'stored',
  })
  if (error) throw new Error(`Cannot store WhatsApp outgoing media: ${error.message}`)
}
