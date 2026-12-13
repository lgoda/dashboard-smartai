/**
 * Lista di esclusione per cliente, valida su tutti i suoi numeri. Un'esclusione blocca campagne e template
 * marketing; non impedisce di rispondere a chi scrive per primo. Ogni rimozione resta registrata.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { toE164 } from './phone'

export type ExclusionSource = 'keyword' | 'button' | 'meta' | 'manual' | 'import' | 'ai'

type Target = { phone?: string | null; waUserId?: string | null }

/** Aggiunge l'esclusione. Torna false se il contatto era gia' escluso. */
export async function addExclusion(
  admin: SupabaseClient,
  input: Target & { userId: string; source: ExclusionSource; connectionId?: string | null; createdBy?: string | null }
): Promise<boolean> {
  if (!input.phone && !input.waUserId) throw new Error('Esclusione senza numero ne identificativo')
  if (await isExcluded(admin, input.userId, input)) return false
  const { error } = await admin.from('whatsapp_cloud_exclusions').insert({
    user_id: input.userId,
    phone_e164: input.phone ?? null,
    wa_user_id: input.waUserId ?? null,
    source: input.source,
    connection_id: input.connectionId ?? null,
    created_by: input.createdBy ?? null,
  })
  if (error?.code === '23505') return false
  if (error) throw new Error(`Cannot add WhatsApp exclusion: ${error.message}`)
  return true
}

export async function isExcluded(admin: SupabaseClient, userId: string, target: Target): Promise<boolean> {
  const filters = [
    target.phone ? `phone_e164.eq."${target.phone}"` : null,
    target.waUserId ? `wa_user_id.eq."${target.waUserId}"` : null,
  ].filter(Boolean)
  if (filters.length === 0) return false
  const { data, error } = await admin
    .from('whatsapp_cloud_exclusions')
    .select('id')
    .eq('user_id', userId)
    .is('removed_at', null)
    .or(filters.join(','))
    .limit(1)
  if (error) throw new Error(`Cannot check WhatsApp exclusions: ${error.message}`)
  return (data ?? []).length > 0
}

/**
 * Meta riporta numero e identificativo utente della stessa persona: un'esclusione attiva su uno dei due vale anche
 * per l'altro. Senza, una persona disiscritta su un identificativo resterebbe raggiungibile sull'altro.
 */
export async function linkExclusionIdentity(admin: SupabaseClient, userId: string, phone: string, waUserId: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_exclusions')
    .select('id, phone_e164, wa_user_id')
    .eq('user_id', userId)
    .is('removed_at', null)
    .or(`phone_e164.eq."${phone}",wa_user_id.eq."${waUserId}"`)
  if (error) throw new Error(`Cannot check WhatsApp exclusions: ${error.message}`)
  const rows = data ?? []
  if (rows.length !== 1) return // nessuna esclusione, o gia' una per ciascun identificativo
  const row = rows[0]
  const patch = !row.phone_e164 ? { phone_e164: phone } : !row.wa_user_id ? { wa_user_id: waUserId } : null
  if (!patch) return
  const { error: updateError } = await admin.from('whatsapp_cloud_exclusions').update(patch).eq('id', row.id)
  if (updateError && updateError.code !== '23505') throw new Error(`Cannot update WhatsApp exclusion: ${updateError.message}`)
}

/** Rimozione con autore, data e nota. Torna false se l'esclusione non esiste o era gia' rimossa. */
export async function removeExclusion(admin: SupabaseClient, userId: string, id: string, removedBy: string, note: string | null) {
  const { data, error } = await admin
    .from('whatsapp_cloud_exclusions')
    .update({ removed_at: new Date().toISOString(), removed_by: removedBy, removal_note: note })
    .eq('id', id)
    .eq('user_id', userId)
    .is('removed_at', null)
    .select('id')
  if (error) throw new Error(`Cannot remove WhatsApp exclusion: ${error.message}`)
  return (data ?? []).length > 0
}

export type ImportSummary = { added: number; alreadyPresent: number; invalid: number; duplicatesInFile: number }

/** Importa un elenco di numeri: i validi entrano con origine "importazione", i presenti non si duplicano. */
export async function importExclusions(admin: SupabaseClient, userId: string, raw: string[], createdBy: string): Promise<ImportSummary> {
  const normalized = raw.map((value) => toE164(value))
  const valid = normalized.filter((value): value is string => value !== null)
  const unique = [...new Set(valid)]
  const present = new Set<string>()
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await admin
      .from('whatsapp_cloud_exclusions')
      .select('phone_e164')
      .eq('user_id', userId)
      .is('removed_at', null)
      .in('phone_e164', unique.slice(i, i + 200))
    if (error) throw new Error(`Cannot check WhatsApp exclusions: ${error.message}`)
    for (const row of data ?? []) present.add(row.phone_e164 as string)
  }
  const fresh = unique.filter((phone) => !present.has(phone))
  for (let i = 0; i < fresh.length; i += 500) {
    const rows = fresh.slice(i, i + 500).map((phone) => ({ user_id: userId, phone_e164: phone, source: 'import', created_by: createdBy }))
    const { error } = await admin.from('whatsapp_cloud_exclusions').insert(rows)
    if (error) throw new Error(`Cannot import WhatsApp exclusions: ${error.message}`)
  }
  return {
    added: fresh.length,
    alreadyPresent: present.size,
    invalid: raw.filter((value) => value.trim() !== '').length - valid.length,
    duplicatesInFile: valid.length - unique.length,
  }
}
