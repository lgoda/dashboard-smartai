/**
 * Messaggi di una conversazione: pagine dal piu' recente, cambiamenti da un cursore, collegamenti firmati ai file,
 * campagne ricevute dal contatto, eliminazione della conversazione (solo dalla dashboard, non da WhatsApp).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { eraseInboxEvents, getContact, removeStoredFiles } from './contacts'
import { nextCursor, syncFrom } from './conversationRules'
import { MESSAGE_VIEW_COLUMNS, type MessageCursor } from './messages'

const BUCKET = 'whatsapp-media'
export const MESSAGES_PAGE = 50
const SYNC_LIMIT = 200
/** I file in linea (immagini, audio, video) si aprono con un collegamento di 10 minuti; scaduto, se ne chiede un altro. */
const MEDIA_URL_SECONDS = 600

const SELECT =
  `${MESSAGE_VIEW_COLUMNS}, updated_at, campaign_id, campaign:whatsapp_cloud_campaigns(id, name), ` +
  'media:whatsapp_cloud_media(id, status, mime_type, file_name, size_bytes, storage_path)'

type StoredMedia = { id: string; status: string; mime_type: string | null; file_name: string | null; size_bytes: number | null; storage_path?: string | null; url?: string | null }
type Row = Record<string, unknown> & { id: string; occurred_at: string; updated_at: string; media: StoredMedia | StoredMedia[] | null }

const mediaOf = (row: Row): StoredMedia | null => (Array.isArray(row.media) ? row.media[0] ?? null : row.media)

/** Collegamento firmato per ogni file conservato; il percorso nel bucket non esce dal server. */
async function withMediaUrls(admin: SupabaseClient, rows: Row[]): Promise<Row[]> {
  const stored = rows.map(mediaOf).filter((m): m is StoredMedia => !!m && m.status === 'stored' && !!m.storage_path)
  const urls = new Map<string, string>()
  if (stored.length > 0) {
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(stored.map((m) => m.storage_path as string), MEDIA_URL_SECONDS)
    if (error) throw new Error(`Cannot sign WhatsApp media: ${error.message}`)
    for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl)
  }
  return rows.map((row) => {
    const media = mediaOf(row)
    if (!media) return { ...row, media: null }
    const { storage_path: path, ...rest } = media
    return { ...row, media: { ...rest, url: path ? urls.get(path) ?? null : null } }
  })
}

function conversationQuery(admin: SupabaseClient, userId: string, connectionId: string, contactId: string) {
  return admin
    .from('whatsapp_cloud_messages')
    .select(SELECT)
    .eq('user_id', userId)
    .eq('connection_id', connectionId)
    .eq('contact_id', contactId)
}

/** Una pagina della conversazione, dal messaggio piu' recente; `before` per i precedenti. */
export async function conversationMessages(admin: SupabaseClient, userId: string, connectionId: string, contactId: string, before: MessageCursor | null) {
  let query = conversationQuery(admin, userId, connectionId, contactId)
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(MESSAGES_PAGE)
  if (before) query = query.or(`occurred_at.lt."${before.at}",and(occurred_at.eq."${before.at}",id.lt.${before.id})`)
  const { data, error } = await query
  if (error) throw new Error(`Cannot list WhatsApp conversation: ${error.message}`)
  return withMediaUrls(admin, (data ?? []) as unknown as Row[])
}

/** Messaggi nuovi o cambiati (stato, modifica, file) dal cursore, con la sovrapposizione. */
export async function changedMessages(admin: SupabaseClient, userId: string, connectionId: string, contactId: string, cursor: string) {
  const { data, error } = await conversationQuery(admin, userId, connectionId, contactId)
    .gt('updated_at', syncFrom(cursor))
    .order('updated_at', { ascending: true })
    .limit(SYNC_LIMIT)
  if (error) throw new Error(`Cannot sync WhatsApp conversation: ${error.message}`)
  const rows = await withMediaUrls(admin, (data ?? []) as unknown as Row[])
  return { rows, cursor: nextCursor(cursor, rows.map((r) => r.updated_at)) }
}

/** Le campagne dirette che hanno scritto al contatto, dalla piu' recente. */
export async function contactCampaigns(admin: SupabaseClient, userId: string, contactId: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_campaign_recipients')
    .select('campaign_id, status, sent_at, replied_at, opted_out_at, campaign:whatsapp_cloud_campaigns(name)')
    .eq('user_id', userId)
    .eq('contact_id', contactId)
    .order('sent_at', { ascending: false, nullsFirst: false })
    .limit(20)
  if (error) throw new Error(`Cannot list WhatsApp contact campaigns: ${error.message}`)
  return (data ?? []).map((row) => {
    const campaign = (Array.isArray(row.campaign) ? row.campaign[0] : row.campaign) as { name?: string } | null
    return {
      campaignId: row.campaign_id as string,
      name: campaign?.name ?? 'Campagna',
      status: row.status as string,
      sentAt: row.sent_at as string | null,
      repliedAt: row.replied_at as string | null,
      optedOutAt: row.opted_out_at as string | null,
    }
  })
}

const PAGE = 1000

async function conversationFilePaths(admin: SupabaseClient, userId: string, connectionId: string, contactId: string): Promise<string[]> {
  const paths: string[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('whatsapp_cloud_media')
      .select('id, storage_path, whatsapp_cloud_messages!inner(connection_id, contact_id)')
      .eq('user_id', userId)
      .eq('whatsapp_cloud_messages.connection_id', connectionId)
      .eq('whatsapp_cloud_messages.contact_id', contactId)
      .not('storage_path', 'is', null)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`Cannot list WhatsApp conversation media: ${error.message}`)
    paths.push(...(data ?? []).map((m) => m.storage_path as string))
    if ((data ?? []).length < PAGE) return paths
  }
}

/**
 * Elimina la conversazione dalla dashboard: file, eventi grezzi del numero, messaggi (i media seguono in cascata,
 * il trigger toglie la conversazione). Contatto, esclusioni e messaggi su WhatsApp restano. False se non c'e'.
 */
export async function deleteConversation(admin: SupabaseClient, userId: string, connectionId: string, contactId: string): Promise<boolean> {
  const contact = await getContact(admin, userId, contactId)
  if (!contact) return false
  await removeStoredFiles(admin, await conversationFilePaths(admin, userId, connectionId, contactId))
  await eraseInboxEvents(admin, userId, contact, connectionId)
  const { error } = await admin.from('whatsapp_cloud_messages').delete().eq('user_id', userId).eq('connection_id', connectionId).eq('contact_id', contactId)
  if (error) throw new Error(`Cannot delete WhatsApp conversation messages: ${error.message}`)
  const { error: convError } = await admin.from('whatsapp_cloud_conversations').delete().eq('user_id', userId).eq('connection_id', connectionId).eq('contact_id', contactId)
  if (convError) throw new Error(`Cannot delete WhatsApp conversation: ${convError.message}`)
  return true
}
