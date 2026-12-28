/**
 * Anagrafica minima dei contatti WhatsApp, per cliente: numero e/o identificativo utente di Meta, nome del profilo,
 * nome scelto dal cliente, tag. Non e' un CRM.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { eraseRecipients } from './campaignRecipients'
import { linkExclusionIdentity } from './exclusions'
import { onlyDigits } from './phone'

export type ContactRow = {
  id: string
  phone_e164: string | null
  wa_user_id: string | null
  profile_name: string | null
  display_name: string | null
  tags: string[]
  phone_changed_to: string | null
  created_at: string
}

export const CONTACT_COLUMNS = 'id, phone_e164, wa_user_id, profile_name, display_name, tags, phone_changed_to, created_at'

const MEDIA_BUCKET = 'whatsapp-media'

type Identity = { phone?: string | null; waUserId?: string | null; profileName?: string | null }

async function findBy(admin: SupabaseClient, userId: string, column: 'phone_e164' | 'wa_user_id', value: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_contacts')
    .select(CONTACT_COLUMNS)
    .eq('user_id', userId)
    .eq(column, value)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp contact: ${error.message}`)
  return data as ContactRow | null
}

/** Completa i dati mancanti; un identificativo gia' usato da un altro contatto resta dov'e'. */
async function complete(admin: SupabaseClient, contact: ContactRow, identity: Identity): Promise<ContactRow> {
  const patch: Record<string, string> = {}
  if (identity.phone && !contact.phone_e164) patch.phone_e164 = identity.phone
  if (identity.waUserId && !contact.wa_user_id) patch.wa_user_id = identity.waUserId
  if (identity.profileName && identity.profileName !== contact.profile_name) patch.profile_name = identity.profileName
  if (Object.keys(patch).length === 0) return contact
  const { data, error } = await admin.from('whatsapp_cloud_contacts').update(patch).eq('id', contact.id).select(CONTACT_COLUMNS).single()
  if (error?.code === '23505') return contact
  if (error) throw new Error(`Cannot update WhatsApp contact: ${error.message}`)
  return data as ContactRow
}

/** Il contatto con questo identificativo utente o numero; creato se nuovo. */
export async function upsertContact(admin: SupabaseClient, userId: string, identity: Identity): Promise<ContactRow> {
  if (!identity.phone && !identity.waUserId) throw new Error('Contatto senza numero ne identificativo')
  if (identity.phone && identity.waUserId) await linkExclusionIdentity(admin, userId, identity.phone, identity.waUserId)
  const existing =
    (identity.waUserId && (await findBy(admin, userId, 'wa_user_id', identity.waUserId))) ||
    (identity.phone && (await findBy(admin, userId, 'phone_e164', identity.phone))) ||
    null
  if (existing) return complete(admin, existing, identity)

  const { data, error } = await admin
    .from('whatsapp_cloud_contacts')
    .insert({
      user_id: userId,
      phone_e164: identity.phone ?? null,
      wa_user_id: identity.waUserId ?? null,
      profile_name: identity.profileName ?? null,
    })
    .select(CONTACT_COLUMNS)
    .single()
  if (error?.code === '23505') return upsertContact(admin, userId, identity)
  if (error) throw new Error(`Cannot create WhatsApp contact: ${error.message}`)
  return data as ContactRow
}

/** Associa numero e identificativo utente riportati da Meta negli stati di consegna allo stesso contatto. */
export async function linkIdentity(admin: SupabaseClient, userId: string, contactId: string, identity: Identity) {
  if (!identity.phone && !identity.waUserId) return
  if (identity.phone && identity.waUserId) await linkExclusionIdentity(admin, userId, identity.phone, identity.waUserId)
  const { data, error } = await admin.from('whatsapp_cloud_contacts').select(CONTACT_COLUMNS).eq('id', contactId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp contact: ${error.message}`)
  if (data) await complete(admin, data as ContactRow, { phone: identity.phone, waUserId: identity.waUserId })
}

export async function getContact(admin: SupabaseClient, userId: string, contactId: string): Promise<ContactRow | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_contacts')
    .select(CONTACT_COLUMNS)
    .eq('user_id', userId)
    .eq('id', contactId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp contact: ${error.message}`)
  return data as ContactRow | null
}

/** Toglie dal bucket i file dei media indicati. */
export async function removeStoredFiles(admin: SupabaseClient, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from(MEDIA_BUCKET).remove(paths.slice(i, i + 100))
    if (error) throw new Error(`Cannot remove WhatsApp media files: ${error.message}`)
  }
}

const PAGE = 1000

async function contactFilePaths(admin: SupabaseClient, userId: string, contactId: string): Promise<string[]> {
  const paths: string[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('whatsapp_cloud_media')
      .select('id, storage_path, whatsapp_cloud_messages!inner(contact_id)')
      .eq('user_id', userId)
      .eq('whatsapp_cloud_messages.contact_id', contactId)
      .not('storage_path', 'is', null)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`Cannot list WhatsApp contact media: ${error.message}`)
    paths.push(...(data ?? []).map((m) => m.storage_path as string))
    if ((data ?? []).length < PAGE) return paths
  }
}

/**
 * Gli eventi grezzi d'ingresso del contatto (contengono il testo dei messaggi), cercati per numero o identificativo;
 * con `connectionId` solo quelli di quel numero.
 */
export async function eraseInboxEvents(admin: SupabaseClient, userId: string, contact: ContactRow, connectionId?: string) {
  const digits = contact.phone_e164 ? onlyDigits(contact.phone_e164) : null
  const byPhone = ['message->>from', 'status->>recipient_id', 'echo->>to', 'thread->context->>wa_id', 'thread->>id']
  const byUserId = ['message->>from_user_id', 'status->>recipient_user_id', 'echo->>to_user_id', 'thread->context->>user_id']
  const filters = [
    ...(digits ? byPhone.map((path) => `payload->${path}.eq.${digits}`) : []),
    ...(contact.wa_user_id ? byUserId.map((path) => `payload->${path}.eq."${contact.wa_user_id}"`) : []),
  ]
  if (filters.length === 0) return
  let query = admin.from('whatsapp_cloud_webhook_events').delete().eq('user_id', userId)
  if (connectionId) query = query.eq('connection_id', connectionId)
  const { error } = await query.or(filters.join(','))
  if (error) throw new Error(`Cannot delete WhatsApp contact events: ${error.message}`)
}

/**
 * Cancella i dati di un contatto: file dei media, eventi grezzi d'ingresso, righe nelle code delle campagne, poi
 * anagrafica (messaggi e media seguono in cascata). L'eventuale esclusione resta: e' il dato minimo per continuare a
 * escluderlo.
 */
export async function eraseContact(admin: SupabaseClient, userId: string, contactId: string): Promise<boolean> {
  const contact = await getContact(admin, userId, contactId)
  if (!contact) return false
  await removeStoredFiles(admin, await contactFilePaths(admin, userId, contactId))
  await eraseInboxEvents(admin, userId, contact)
  if (contact.phone_e164) await eraseRecipients(admin, userId, contact.phone_e164)
  const { error: deleteError } = await admin.from('whatsapp_cloud_contacts').delete().eq('id', contactId).eq('user_id', userId)
  if (deleteError) throw new Error(`Cannot delete WhatsApp contact: ${deleteError.message}`)
  return true
}
