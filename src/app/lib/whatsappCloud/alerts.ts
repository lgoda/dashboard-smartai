/**
 * Avvisi: al cliente (elenco nella dashboard con segno di non letto) e alla piattaforma (elenco dell'amministratore
 * e, se configurato, un canale esterno separato dal traffico dei clienti). Lo stesso avviso non si ripete finche'
 * e' aperto; si chiude quando la condizione sparisce.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

export type AlertInput = {
  userId: string | null
  connectionId?: string | null
  kind: string
  severity?: 'info' | 'warning' | 'critical'
  message: string
  key: string
}

/** Manda un avviso di piattaforma al canale esterno (`PLATFORM_ALERT_WEBHOOK_URL`), se configurato. */
async function notifyPlatform(text: string) {
  const url = process.env.PLATFORM_ALERT_WEBHOOK_URL?.trim()
  if (!url) return
  const secret = process.env.PLATFORM_ALERT_WEBHOOK_SECRET?.trim()
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-alert-secret': secret } : {}) },
      body: JSON.stringify({ text: `[WhatsApp dashboard] ${text}` }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) console.error(`[whatsapp-alerts] canale esterno ha risposto ${response.status}`)
  } catch (error) {
    console.error(`[whatsapp-alerts] canale esterno non raggiungibile: ${(error as Error).message}`)
  }
}

/** Apre l'avviso se non ce n'e' gia' uno aperto con la stessa chiave. Torna true se l'ha aperto adesso. */
export async function openAlert(admin: SupabaseClient, alert: AlertInput): Promise<boolean> {
  const { error } = await admin.from('whatsapp_cloud_alerts').insert({
    user_id: alert.userId,
    connection_id: alert.connectionId ?? null,
    kind: alert.kind,
    severity: alert.severity ?? 'warning',
    message: alert.message,
    dedupe_key: alert.key,
  })
  if (error?.code === '23505') return false
  if (error) throw new Error(`Cannot open WhatsApp alert: ${error.message}`)
  console.warn(`[whatsapp-alerts] ${alert.kind} (${alert.userId ?? 'piattaforma'}): ${alert.message}`)
  if (alert.userId === null) await notifyPlatform(alert.message)
  return true
}

export async function resolveAlert(admin: SupabaseClient, key: string) {
  const { error } = await admin
    .from('whatsapp_cloud_alerts')
    .update({ resolved_at: new Date().toISOString() })
    .eq('dedupe_key', key)
    .is('resolved_at', null)
  if (error) throw new Error(`Cannot resolve WhatsApp alert: ${error.message}`)
}

/** Avviso al cliente e, con un'altra chiave, all'amministratore. */
export async function openAlertForBoth(admin: SupabaseClient, alert: AlertInput & { userId: string }, platformMessage: string) {
  await openAlert(admin, alert)
  await openAlert(admin, { ...alert, userId: null, key: `platform:${alert.key}`, message: platformMessage })
}

export async function resolveAlertForBoth(admin: SupabaseClient, key: string) {
  await resolveAlert(admin, key)
  await resolveAlert(admin, `platform:${key}`)
}
