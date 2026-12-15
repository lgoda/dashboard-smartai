/**
 * Un giro dell'orologio di sistema, chiamato ogni minuto. Lavori in sequenza, ognuno col suo tempo: un lavoro che
 * fallisce non ferma gli altri e resta visibile nell'elenco dei lavori. Le chiamate doppie, mancate o in ritardo
 * non fanno danni: ogni lavoro prende in carico solo cio' che e' ancora da fare.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { runCampaigns } from './campaignEngine'
import { CLOCK_JOB, recordJob, checkClock, checkJob } from './clock'
import { checkDueConnections } from './healthCheck'
import { processEvents } from './ingest'
import { downloadPendingMedia } from './media'
import { runRetention } from './retention'
import { syncDueAccounts } from './templateSync'

const STALE_SENDING_MS = 2 * 60 * 1000
const STALE_REASON = 'Meta non ha confermato in tempo: non è certo che il messaggio sia partito. Non viene ritentato.'

/** Invii rimasti "in invio" (funzione interrotta tra la riga e la risposta di Meta): diventano esito incerto. */
async function closeStaleSends(admin: SupabaseClient) {
  const { data, error } = await admin
    .from('whatsapp_cloud_messages')
    .update({ status: 'uncertain', error_reason: STALE_REASON })
    .eq('status', 'sending')
    .lt('created_at', new Date(Date.now() - STALE_SENDING_MS).toISOString())
    .select('id')
  if (error) throw new Error(`Cannot close stale WhatsApp sends: ${error.message}`)
  return (data ?? []).length
}

/** La pulizia gira una volta al giorno, dopo le 3 di notte ora italiana. */
async function cleanupDue(admin: SupabaseClient): Promise<boolean> {
  const hour = Number(new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (hour < 3) return false
  const { data, error } = await admin.from('whatsapp_cloud_jobs').select('last_success_at').eq('name', 'cleanup').maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp cleanup job: ${error.message}`)
  const last = data?.last_success_at as string | undefined
  return !last || Date.now() - new Date(last).getTime() > 20 * 60 * 60 * 1000
}

async function runJob(admin: SupabaseClient, name: string, work: () => Promise<string>) {
  try {
    const note = await work()
    await recordJob(admin, name, true, note)
    return { name, ok: true, note }
  } catch (error) {
    const note = (error as Error).message.slice(0, 300)
    console.error(`[whatsapp-tick] ${name} non riuscito: ${note}`)
    await recordJob(admin, name, false, note)
    return { name, ok: false, note }
  }
}

/**
 * Il battito si registra subito: un giro lungo o interrotto dal limite di 60 secondi non deve far credere che
 * l'orologio sia fermo. Le scadenze sono l'ultimo momento in cui un lavoro puo' iniziare un passo; ogni lavoro
 * lascia il margine per finire quello in corso.
 */
export async function runTick(admin: SupabaseClient) {
  const start = Date.now()
  const until = (seconds: number) => start + seconds * 1000
  await recordJob(admin, CLOCK_JOB, true, 'in corso')
  const results = [
    await runJob(admin, 'stale_sends', async () => `incerti ${await closeStaleSends(admin)}`),
    await runJob(admin, 'events', async () => {
      const r = await processEvents(admin, { deadline: until(20) })
      return `elaborati ${r.processed}, falliti ${r.failed}`
    }),
    await runJob(admin, 'campaigns', () => runCampaigns(admin, { deadline: until(30), limit: 30 })),
    await runJob(admin, 'media', async () => `scaricati ${await downloadPendingMedia(admin, { deadline: until(45), limit: 10 })}`),
    await runJob(admin, 'health', async () => `controllate ${await checkDueConnections(admin, { deadline: until(40), limit: 10 })}`),
    await runJob(admin, 'templates', async () => `allineati ${await syncDueAccounts(admin, { deadline: until(45), limit: 10 })}`),
  ]
  if (await cleanupDue(admin)) {
    results.push(
      await runJob(admin, 'cleanup', async () => {
        const r = await runRetention(admin, until(50))
        if (!r.complete) throw new Error(`pulizia interrotta per tempo: messaggi ${r.messages}, media ${r.media}`)
        return `messaggi ${r.messages}, media ${r.media}`
      })
    )
  }
  await recordJob(admin, CLOCK_JOB, true, results.filter((r) => !r.ok).map((r) => r.name).join(', ') || null)
  await checkClock(admin)
  await checkJob(admin, 'campaigns', 'Motore delle campagne WhatsApp')
  return results
}
