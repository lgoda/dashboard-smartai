/**
 * File dell'intestazione dei template (TD8). Il browser lo carica direttamente nel bucket privato con un indirizzo
 * firmato, cosi' il limite del corpo delle richieste Vercel non conta; il server lo verifica, lo manda a Meta come
 * esempio (Resumable Upload) e lo offre agli invii con un collegamento firmato.
 */

import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GRAPH_VERSION, describeGraphError, graphFetch, readMetaEnv } from './graph'
import { checkMediaFile } from './templateRules'
import type { MediaKind } from './templateContent'

const BUCKET = 'whatsapp-media'
const UPLOAD_TIMEOUT_MS = 30_000
/** Collegamento al file per gli invii: Meta lo scarica subito, 24 ore coprono i ritardi. */
export const SEND_LINK_SECONDS = 24 * 60 * 60
const VIEW_LINK_SECONDS = 5 * 60

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'application/pdf': 'pdf' }

/** La cartella dei file di un template: il server accetta solo percorsi che iniziano cosi'. */
export const templateFolder = (wabaId: string, templateId: string) => `templates/${wabaId}/${templateId}/`

/** Indirizzo firmato per caricare il file dal browser, dopo il controllo di tipo e dimensione dichiarati. */
export async function signedUpload(admin: SupabaseClient, folder: string, kind: MediaKind, file: { mime: string; size: number }) {
  const problem = checkMediaFile(kind, file)
  if (problem) return { ok: false as const, reason: problem }
  const path = `${folder}${randomUUID()}.${EXTENSIONS[file.mime]}`
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path)
  if (error) throw new Error(`Cannot sign WhatsApp template upload: ${error.message}`)
  return { ok: true as const, path: data.path, token: data.token }
}

/** Il file davvero caricato: tipo e dimensione riletti dal bucket. Se non va bene, viene tolto. */
export async function verifyUpload(admin: SupabaseClient, path: string, kind: MediaKind) {
  const { data, error } = await admin.storage.from(BUCKET).info(path)
  if (error || !data) return { ok: false as const, reason: 'Il file non risulta caricato: riprova.' }
  const file = { mime: data.contentType ?? '', size: data.size ?? 0 }
  const problem = checkMediaFile(kind, file)
  if (problem) {
    await admin.storage.from(BUCKET).remove([path])
    return { ok: false as const, reason: problem }
  }
  return { ok: true as const, mime: file.mime }
}

export async function signedLink(admin: SupabaseClient, path: string, seconds: number = VIEW_LINK_SECONDS): Promise<string> {
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, seconds)
  if (error) throw new Error(`Cannot sign WhatsApp template media: ${error.message}`)
  return data.signedUrl
}

export type ExampleUpload = { ok: true; handle: string } | { ok: false; reason: string }

const EXAMPLE_FAILED =
  "Meta non ha accettato il file d'esempio. Riprova più tardi, oppure usa un'intestazione di testo."

/**
 * Manda il file a Meta con la Resumable Upload API e ne restituisce il riferimento per la richiesta di creazione.
 * Usa il token dell'account del cliente (Assumption 30): se Meta lo rifiuta, il motivo resta nel log.
 */
export async function uploadExample(admin: SupabaseClient, token: string, path: string, mime: string, fileName: string): Promise<ExampleUpload> {
  const appId = readMetaEnv()?.appId
  if (!appId) return { ok: false, reason: EXAMPLE_FAILED }
  const { data: blob, error } = await admin.storage.from(BUCKET).download(path)
  if (error || !blob) return { ok: false, reason: "Il file d'esempio non è più disponibile: caricalo di nuovo." }
  const bytes = await blob.arrayBuffer()

  const session = await graphFetch<{ id?: string }>(`/${appId}/uploads`, {
    method: 'POST',
    token,
    query: { file_name: fileName, file_length: String(bytes.byteLength), file_type: mime },
  })
  if (!session.ok || !session.data.id) {
    console.warn(`[whatsapp-templates] sessione di caricamento non aperta: ${session.ok ? 'senza id' : describeGraphError(session.error)}`)
    return { ok: false, reason: EXAMPLE_FAILED }
  }

  try {
    const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${session.data.id}`, {
      method: 'POST',
      headers: { Authorization: `OAuth ${token}`, file_offset: '0' },
      body: bytes,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      cache: 'no-store',
    })
    const payload = (await response.json().catch(() => null)) as { h?: string; error?: { message?: string } } | null
    if (response.ok && payload?.h) return { ok: true, handle: payload.h }
    console.warn(`[whatsapp-templates] file d'esempio rifiutato: ${response.status} ${payload?.error?.message ?? ''}`)
  } catch (uploadError) {
    console.warn(`[whatsapp-templates] file d'esempio non caricato: ${(uploadError as Error).message}`)
  }
  return { ok: false, reason: EXAMPLE_FAILED }
}
