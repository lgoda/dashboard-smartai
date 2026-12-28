/**
 * Casella delle conversazioni: elenco con filtri e ricerca, cambiamenti da un cursore, letto e non letto (con la
 * conferma di lettura a Meta), contatori. Una conversazione e' (numero, contatto); la tabella la tiene allineata un
 * trigger sui messaggi.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { FREE_FORM_PER_MONTH, monthStartUtc, nextCursor, syncFrom } from './conversationRules'
import { graphFetch } from './graph'
import type { MessageCursor } from './messages'
import { connectionToken, type ServerConnection } from './serverConnection'
import { WINDOW_MS } from './window'

const TABLE = 'whatsapp_cloud_conversations'
export const LIST_PAGE = 30
const SYNC_LIMIT = 200

export type ConversationFilter = 'unread' | 'open' | 'optout'
export const isConversationFilter = (value: unknown): value is ConversationFilter =>
  value === 'unread' || value === 'open' || value === 'optout'

export type ConversationItem = {
  id: string
  contact_id: string
  last_message_at: string
  last_inbound_at: string | null
  unread_count: number
  changed_at: string
  campaign_id: string | null
  campaign_name: string | null
  phone_e164: string | null
  wa_user_id: string | null
  profile_name: string | null
  display_name: string | null
  tags: string[]
  excluded: boolean
  last_direction: 'in' | 'out' | null
  last_origin: string | null
  last_type: string | null
  last_body: string | null
  last_status: string | null
  last_is_history: boolean | null
  last_deleted_at: string | null
  match_body: string | null
}

export type ListOptions = {
  filter?: ConversationFilter | null
  campaignId?: string | null
  repliedOnly?: boolean
  query?: string | null
  before?: MessageCursor | null
}

async function callList(admin: SupabaseClient, params: Record<string, unknown>): Promise<ConversationItem[]> {
  const { data, error } = await admin.rpc('whatsapp_cloud_conversation_list', params)
  if (error) throw new Error(`Cannot list WhatsApp conversations: ${error.message}`)
  return (data ?? []) as ConversationItem[]
}

/** Una pagina dell'elenco, dalla conversazione piu' recente. */
export function listConversations(admin: SupabaseClient, userId: string, connectionId: string, options: ListOptions = {}) {
  return callList(admin, {
    p_user_id: userId,
    p_connection_id: connectionId,
    p_filter: options.filter ?? null,
    p_open_since: new Date(Date.now() - WINDOW_MS).toISOString(),
    p_campaign_id: options.campaignId ?? null,
    p_replied_only: options.repliedOnly ?? false,
    p_query: options.query?.trim() || null,
    p_before_at: options.before?.at ?? null,
    p_before_id: options.before?.id ?? null,
    p_limit: LIST_PAGE,
  })
}

/** Conversazioni cambiate dal cursore (con la sovrapposizione), senza filtri: il browser le fonde per id. */
export async function changedConversations(admin: SupabaseClient, userId: string, connectionId: string, cursor: string) {
  const rows = await callList(admin, {
    p_user_id: userId,
    p_connection_id: connectionId,
    p_changed_since: syncFrom(cursor),
    p_limit: SYNC_LIMIT,
  })
  return { rows, cursor: nextCursor(cursor, rows.map((r) => r.changed_at)) }
}

export type ConversationRow = {
  id: string
  contact_id: string
  last_message_at: string
  last_inbound_at: string | null
  unread_count: number
  campaign_id: string | null
  changed_at: string
}

export async function getConversation(admin: SupabaseClient, userId: string, connectionId: string, contactId: string): Promise<ConversationRow | null> {
  const { data, error } = await admin
    .from(TABLE)
    .select('id, contact_id, last_message_at, last_inbound_at, unread_count, campaign_id, changed_at')
    .eq('user_id', userId)
    .eq('connection_id', connectionId)
    .eq('contact_id', contactId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp conversation: ${error.message}`)
  return data as ConversationRow | null
}

/** Ultimo messaggio vero del contatto: quello di cui Meta riceve la conferma di lettura (vale per i precedenti). */
async function lastInboundWamid(admin: SupabaseClient, connectionId: string, contactId: string): Promise<string | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('wamid')
    .eq('connection_id', connectionId)
    .eq('contact_id', contactId)
    .eq('direction', 'in')
    .eq('is_history', false)
    .order('occurred_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp message: ${error.message}`)
  return (data?.wamid as string | undefined) ?? null
}

/** Conferma di lettura a Meta: il contatto vede le spunte blu. Un rifiuto non blocca la lettura nella dashboard. */
async function sendReadReceipt(admin: SupabaseClient, connection: ServerConnection, contactId: string) {
  if (connection.status !== 'active') return
  const wamid = await lastInboundWamid(admin, connection.id, contactId)
  if (!wamid) return
  const result = await graphFetch(`/${connection.phone_number_id}/messages`, {
    method: 'POST',
    token: connectionToken(connection),
    body: { messaging_product: 'whatsapp', status: 'read', message_id: wamid },
  })
  if (!result.ok) console.warn(`[whatsapp-conversations] conferma di lettura non inviata (numero ${connection.id}): ${result.error.metaCode ?? result.error.httpStatus ?? 'rete'} ${result.error.message}`)
}

/** Apertura della conversazione: non letti a zero e, se ce n'erano, conferma di lettura a Meta. */
export async function markRead(admin: SupabaseClient, connection: ServerConnection, contactId: string) {
  const now = new Date().toISOString()
  const { data, error } = await admin
    .from(TABLE)
    .update({ unread_count: 0, last_read_at: now, changed_at: now })
    .eq('user_id', connection.user_id)
    .eq('connection_id', connection.id)
    .eq('contact_id', contactId)
    .gt('unread_count', 0)
    .select('id')
  if (error) throw new Error(`Cannot mark WhatsApp conversation read: ${error.message}`)
  if ((data ?? []).length > 0) await sendReadReceipt(admin, connection, contactId)
}

/** "Segna come non letta": almeno un non letto, per tornarci dopo. */
export async function markUnread(admin: SupabaseClient, userId: string, connectionId: string, contactId: string): Promise<boolean> {
  const conversation = await getConversation(admin, userId, connectionId, contactId)
  if (!conversation) return false
  if (conversation.unread_count > 0) return true
  const { error } = await admin
    .from(TABLE)
    .update({ unread_count: 1, changed_at: new Date().toISOString() })
    .eq('id', conversation.id)
  if (error) throw new Error(`Cannot mark WhatsApp conversation unread: ${error.message}`)
  return true
}

/** Non letti di tutte le conversazioni dell'utente, per il contatore del menu. */
export async function unreadTotal(admin: SupabaseClient, userId: string): Promise<number> {
  const { data, error } = await admin.from(TABLE).select('unread_count').eq('user_id', userId).gt('unread_count', 0).limit(1000)
  if (error) throw new Error(`Cannot count WhatsApp unread conversations: ${error.message}`)
  return (data ?? []).reduce((sum, row) => sum + (row.unread_count as number), 0)
}

/** Messaggi liberi inviati dalla dashboard nel mese sul numero, contro i gratuiti (AC21). */
export async function freeFormUsage(admin: SupabaseClient, connectionId: string) {
  const { count, error } = await admin
    .from('whatsapp_cloud_messages')
    .select('id', { count: 'exact', head: true })
    .eq('connection_id', connectionId)
    .eq('direction', 'out')
    .neq('type', 'template')
    .in('origin', ['dashboard', 'system', 'test', 'ai'])
    .neq('status', 'failed')
    .gte('occurred_at', monthStartUtc())
  if (error) throw new Error(`Cannot count WhatsApp free-form messages: ${error.message}`)
  return { sent: count ?? 0, free: FREE_FORM_PER_MONTH }
}
