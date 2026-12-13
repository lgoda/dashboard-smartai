/**
 * Completa l'Embedded Signup: scambia il codice, controlla il numero, iscrive
 * l'app agli eventi dell'account WhatsApp con l'indirizzo dedicato della
 * dashboard, salva la connessione, rilegge l'indirizzo e chiede la cronologia.
 *
 * Coesistenza: il numero resta sull'app WhatsApp Business del telefono, quindi
 * non si chiama mai `/register` (lo staccherebbe dall'app).
 * Il token di Meta si salva solo cifrato e non esce mai da qui.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveAlertForBoth } from './alerts'
import { getConnection, type ConnectionView } from './connections'
import type { SignupResult } from './embeddedSignup'
import { graphFetch, readMetaEnv, type GraphError } from './graph'
import { requestHistory } from './history'
import { loadConnection } from './serverConnection'
import { ensureReceiving, subscribeApp, webhookUrl } from './subscription'
import { encryptToken } from './tokenCrypto'

export type OnboardingResult = { ok: true; connection: ConnectionView } | { ok: false; status: number; error: string }

const NOT_CONFIGURED = 'WhatsApp Business non è configurato sul server.'
const NOT_ON_BIZ_APP = "Questo numero non è sull'app WhatsApp Business: collega il numero che usi già nell'app."
const NUMBER_MISMATCH = 'Meta ha indicato un numero diverso da quello scelto: riprova.'
const NUMBER_TAKEN = 'Questo numero è già collegato a un altro account della dashboard.'

type PhoneDetails = {
  id?: string
  display_phone_number?: string
  verified_name?: string
  is_on_biz_app?: boolean
  platform_type?: string
}

function fail(status: number, error: string): OnboardingResult {
  return { ok: false, status, error }
}

/** Nei log codice e testo di Meta, mai token, segreto o codice. */
function logGraph(userId: string, step: string, error: GraphError) {
  console.error(`[whatsapp-business] ${step} non riuscito (utente ${userId}): ${error.metaCode ?? error.httpStatus ?? 'rete'} ${error.message}`)
}

async function numberTakenByOther(admin: SupabaseClient, userId: string, phoneNumberId: string): Promise<boolean> {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select('id')
    .eq('phone_number_id', phoneNumberId)
    .eq('status', 'active')
    .neq('user_id', userId)
    .limit(1)
  if (error) throw new Error(`Cannot check WhatsApp number: ${error.message}`)
  return (data ?? []).length > 0
}

/** Aggiorna la riga dello stesso utente e numero (ricollegamento), altrimenti la crea. Torna l'id. */
async function saveConnection(
  admin: SupabaseClient,
  userId: string,
  phoneNumberId: string,
  values: Record<string, unknown>
): Promise<{ id: string } | { error: OnboardingResult }> {
  const { data: existing, error: readError } = await admin
    .from('whatsapp_cloud_connections')
    .select('id')
    .eq('user_id', userId)
    .eq('phone_number_id', phoneNumberId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (readError) throw new Error(`Cannot load WhatsApp Business connection: ${readError.message}`)

  const query = existing
    ? admin.from('whatsapp_cloud_connections').update(values).eq('id', existing.id).select('id').single()
    : admin.from('whatsapp_cloud_connections').insert({ ...values, user_id: userId, phone_number_id: phoneNumberId }).select('id').single()
  const { data, error } = await query
  if (error?.code === '23505') return { error: fail(409, NUMBER_TAKEN) }
  if (error) throw new Error(`Cannot save WhatsApp Business connection: ${error.message}`)
  return { id: data.id as string }
}

export async function completeOnboarding(admin: SupabaseClient, userId: string, signup: SignupResult): Promise<OnboardingResult> {
  const env = readMetaEnv()
  if (!env) return fail(503, NOT_CONFIGURED)

  const exchange = await graphFetch<{ access_token: string }>('/oauth/access_token', {
    query: { client_id: env.appId, client_secret: env.appSecret, code: signup.code },
  })
  if (!exchange.ok) {
    logGraph(userId, 'scambio del codice', exchange.error)
    return fail(502, 'Meta non ha confermato il collegamento: riprova dalla finestra di Meta.')
  }
  const token = exchange.data.access_token

  const phone = await graphFetch<PhoneDetails>(`/${signup.phoneNumberId}`, {
    token,
    query: { fields: 'display_phone_number,verified_name,is_on_biz_app,platform_type' },
  })
  if (!phone.ok) {
    logGraph(userId, 'lettura del numero', phone.error)
    return fail(502, 'Non sono riuscito a leggere il numero da Meta: riprova.')
  }
  if (phone.data.id !== signup.phoneNumberId) return fail(400, NUMBER_MISMATCH)
  if (phone.data.is_on_biz_app !== true) return fail(400, NOT_ON_BIZ_APP)
  if (await numberTakenByOther(admin, userId, signup.phoneNumberId)) return fail(409, NUMBER_TAKEN)

  // Con WHATSAPP_WEBHOOK_URL l'iscrizione porta l'indirizzo dedicato della dashboard; senza, iscrizione semplice.
  // Con l'indirizzo dedicato un'iscrizione non riuscita non ferma il collegamento: ensureReceiving la ritenta
  // subito dopo il salvataggio e, se non riesce, segna la ricezione come non attiva e riprova ai controlli.
  const subscribed = await subscribeApp(token, signup.wabaId)
  if (!subscribed.ok) {
    logGraph(userId, 'iscrizione agli eventi', subscribed.error)
    if (!webhookUrl()) return fail(502, 'Meta non ha attivato gli avvisi del numero: riprova.')
  }

  const saved = await saveConnection(admin, userId, signup.phoneNumberId, {
    waba_id: signup.wabaId,
    business_id: signup.businessId,
    display_phone_number: phone.data.display_phone_number ?? null,
    verified_name: phone.data.verified_name ?? null,
    access_token_enc: encryptToken(token),
    status: 'active',
    last_error: null,
    metadata: { isOnBizApp: true, platformType: phone.data.platform_type ?? null },
    connected_at: new Date().toISOString(),
    history_status: null,
    history_requested_at: null,
    health_checked_at: null,
  })
  if ('error' in saved) return saved.error
  // Ricollegamento: il token nuovo chiude l'avviso del token rifiutato.
  await resolveAlertForBoth(admin, `token:${saved.id}`)

  // Rilettura dell'indirizzo dedicato e, con la ricezione attiva, richiesta della cronologia.
  const server = await loadConnection(admin, saved.id)
  if (server && webhookUrl()) {
    const receiving = await ensureReceiving(admin, server)
    const fresh = receiving === 'active' ? await loadConnection(admin, saved.id) : null
    if (fresh) await requestHistory(admin, fresh)
  }

  const connection = await getConnection(admin, userId, saved.id)
  if (!connection) throw new Error('Connessione salvata ma non trovata')
  return { ok: true, connection }
}
