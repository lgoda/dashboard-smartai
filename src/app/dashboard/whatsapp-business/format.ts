/** Date, durate e nomi come li legge il cliente: it-IT, ora di Roma. */

import type { ContactRef } from './types'

const TZ = 'Europe/Rome'
const dateTime = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const time = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })

export const formatDateTime = (iso: string | null) => (iso ? dateTime.format(new Date(iso)) : '—')

export const formatDay = (iso: string) => day.format(new Date(iso))

/** "14:32" se oggi, altrimenti "14:32 del 12/12/2026": per frasi come "dalle …". */
export function formatSince(iso: string) {
  const date = new Date(iso)
  const today = day.format(new Date()) === day.format(date)
  return today ? time.format(date) : `${time.format(date)} del ${day.format(date)}`
}

export function formatDuration(ms: number) {
  const minutes = Math.ceil(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}

export const contactNumber = (c: ContactRef | null) => c?.phone_e164 || c?.wa_user_id || '—'

export const contactName = (c: ContactRef | null) => c?.display_name || c?.profile_name || contactNumber(c)
