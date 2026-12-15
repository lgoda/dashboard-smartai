/**
 * In una frase, perché una campagna programmata o attiva non sta inviando adesso (AC43). Puro: nessun accesso a rete o
 * database.
 */

import { formatLocal, isSendable, nextDayWindowStart, nextWindowStart, type ScheduleInput } from './campaignSchedule'

/**
 * Oltre questo ritardo dall'ultimo giro riuscito il motore delle campagne si considera fermo: e' la stessa soglia
 * dell'avviso all'amministratore (`checkJob`).
 */
export const ENGINE_STALE_MS = 30 * 60 * 1000

export const engineStale = (lastSuccessAt: Date | null, now: Date) => !lastSuccessAt || now.getTime() - lastSuccessAt.getTime() > ENGINE_STALE_MS

export type NoteInput = {
  status: string
  schedule: ScheduleInput
  nextSendAt: Date | null
  attemptedToday: number
  engineLastSuccessAt: Date | null
  now: Date
}

export function sendingNote(n: NoteInput): string | null {
  const at = (date: Date | null) => (date ? formatLocal(date, n.schedule.timezone) : 'data non disponibile')
  if (n.status === 'scheduled') return `Parte ${at(n.schedule.startAt)}.`
  if (n.status !== 'active') return null
  if (engineStale(n.engineLastSuccessAt, n.now)) {
    const since = n.engineLastSuccessAt ? ` dalle ${at(n.engineLastSuccessAt)}` : ''
    return `Invii fermi: il motore di invio non gira${since}. L'assistenza è avvisata.`
  }
  if (!isSendable(n.now, n.schedule)) return `Fuori dai giorni o dalla fascia di invio: riprende ${at(nextWindowStart(n.now, n.schedule))}.`
  if (n.attemptedToday >= n.schedule.dailyLimit) return `Limite giornaliero raggiunto: riprende ${at(nextDayWindowStart(n.now, n.schedule))}.`
  if (n.nextSendAt && n.nextSendAt > n.now) return `Prossimo invio: ${at(n.nextSendAt)}.`
  return 'Invio in corso.'
}
