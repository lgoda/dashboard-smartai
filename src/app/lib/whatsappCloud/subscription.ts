/**
 * Indirizzo di ricezione dedicato per account WhatsApp: l'app Meta e' condivisa con zenith-book, che possiede
 * l'indirizzo a livello di app. La dashboard iscrive l'app all'account con il proprio indirizzo
 * (`override_callback_uri`) e lo rilegge. Una nuova iscrizione senza indirizzo lo rimuove: per questo ogni
 * iscrizione passa da qui.
 *
 * Senza `WHATSAPP_WEBHOOK_URL` non si registra nulla: sviluppo locale e anteprime non toccano mai Meta.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { describeGraphError, graphFetch, readMetaEnv, type GraphError } from './graph'
import { connectionToken, markReauth, setReceiving, type ServerConnection } from './serverConnection'

export function webhookUrl(): string | null {
  return process.env.WHATSAPP_WEBHOOK_URL?.trim() || null
}

type SubscribedApps = {
  data?: Array<{ whatsapp_business_api_data?: { id?: string }; override_callback_uri?: string }>
}

export type OverrideCheck = { ok: true; registered: boolean } | { ok: false; error: GraphError }

const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, '')

/** L'indirizzo dedicato della nostra app sull'account e' quello della dashboard? */
export async function readOverride(token: string, wabaId: string, appId: string, url: string): Promise<OverrideCheck> {
  const result = await graphFetch<SubscribedApps>(`/${wabaId}/subscribed_apps`, { token })
  if (!result.ok) return result
  const ours = (result.data.data ?? []).find((app) => app.whatsapp_business_api_data?.id === appId)
  const registered = ours?.override_callback_uri
  return { ok: true, registered: !!registered && withoutTrailingSlash(registered) === withoutTrailingSlash(url) }
}

/** Iscrive l'app all'account con l'indirizzo dedicato, se configurato; altrimenti iscrizione semplice. */
export async function subscribeApp(token: string, wabaId: string) {
  const env = readMetaEnv()
  const url = webhookUrl()
  const body = env && url ? { override_callback_uri: url, verify_token: env.webhookVerifyToken } : undefined
  return graphFetch(`/${wabaId}/subscribed_apps`, { method: 'POST', token, body })
}

/**
 * Controlla l'indirizzo dedicato e, se manca, lo rimette; poi aggiorna lo stato della ricezione.
 * Torna lo stato risultante.
 */
export async function ensureReceiving(admin: SupabaseClient, connection: ServerConnection): Promise<'off' | 'active' | 'inactive' | 'reauth'> {
  const env = readMetaEnv()
  const url = webhookUrl()
  if (!env || !url) return connection.receiving

  const token = connectionToken(connection)
  let check = await readOverride(token, connection.waba_id, env.appId, url)
  if (check.ok && !check.registered) {
    const subscribed = await subscribeApp(token, connection.waba_id)
    check = subscribed.ok ? await readOverride(token, connection.waba_id, env.appId, url) : subscribed
  }
  if (!check.ok) {
    if (check.error.metaCode === 190) {
      await markReauth(admin, connection)
      return 'reauth'
    }
    await setReceiving(admin, connection, 'inactive', describeGraphError(check.error).slice(0, 300))
    return 'inactive'
  }
  const state = check.registered ? 'active' : 'inactive'
  await setReceiving(admin, connection, state, check.registered ? null : "Meta non riporta l'indirizzo dedicato dopo l'iscrizione.")
  return state
}
