/**
 * Battito dell'orologio di sistema: ogni lavoro registra l'ultimo giro; se l'orologio e' fermo da piu' di 30 minuti
 * parte un avviso di piattaforma (una volta sola, finche' non riparte).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { openAlert, resolveAlert } from './alerts'

export const CLOCK_JOB = 'tick'
const STOPPED_AFTER_MS = 30 * 60 * 1000
const CLOCK_ALERT = 'clock-stopped'

export type JobRow = { name: string; last_run_at: string | null; last_success_at: string | null; last_note: string | null }

export async function recordJob(admin: SupabaseClient, name: string, ok: boolean, note: string | null) {
  const now = new Date().toISOString()
  const { error } = await admin
    .from('whatsapp_cloud_jobs')
    .upsert({ name, last_run_at: now, last_note: note, ...(ok ? { last_success_at: now } : {}) })
  if (error) throw new Error(`Cannot record WhatsApp job: ${error.message}`)
}

export async function listJobs(admin: SupabaseClient): Promise<JobRow[]> {
  const { data, error } = await admin.from('whatsapp_cloud_jobs').select('name, last_run_at, last_success_at, last_note').order('name')
  if (error) throw new Error(`Cannot load WhatsApp jobs: ${error.message}`)
  return (data ?? []) as JobRow[]
}

function romeTime(iso: string): string {
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

/** Controlla il battito; apre o chiude l'avviso. Torna l'ora dell'ultimo giro riuscito e se l'orologio e' fermo. */
export async function checkClock(admin: SupabaseClient): Promise<{ lastSuccessAt: string | null; stopped: boolean }> {
  const { data, error } = await admin.from('whatsapp_cloud_jobs').select('last_success_at').eq('name', CLOCK_JOB).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp clock: ${error.message}`)
  const lastSuccessAt = (data?.last_success_at as string | undefined) ?? null
  const stopped = !lastSuccessAt || Date.now() - new Date(lastSuccessAt).getTime() > STOPPED_AFTER_MS
  if (stopped) {
    await openAlert(admin, {
      userId: null,
      kind: 'clock_stopped',
      severity: 'critical',
      message: lastSuccessAt
        ? `Controlli WhatsApp fermi dalle ${romeTime(lastSuccessAt)}: l'orologio di sistema non chiama più la dashboard.`
        : "Controlli WhatsApp mai partiti: l'orologio di sistema non è configurato.",
      key: CLOCK_ALERT,
    })
  } else {
    await resolveAlert(admin, CLOCK_ALERT)
  }
  return { lastSuccessAt, stopped }
}
