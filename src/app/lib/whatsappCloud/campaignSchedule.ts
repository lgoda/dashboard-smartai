/**
 * Tempi di una campagna nel suo fuso: giorni e fascia di invio, inizio del giorno locale, prossima apertura, pausa
 * tra i messaggi, capacità giornaliera e stima della fine. Giorno e ora sono sempre quelli locali, quindi il cambio
 * dell'ora legale non sposta la fascia. Puro: solo Intl, nessun accesso a rete o database.
 */

export type Schedule = {
  /** 1 = lunedì … 7 = domenica. */
  sendDays: number[]
  /** `HH:MM` locale, inclusa. */
  windowStart: string
  /** `HH:MM` locale, esclusa. */
  windowEnd: string
  timezone: string
  dailyLimit: number
  intervalMinSeconds: number
  intervalMaxSeconds: number
}

export type ScheduleInput = Schedule & { startAt: Date | null; endAt: Date | null }

export const MIN_INTERVAL_SECONDS = 60
export const MAX_INTERVAL_SECONDS = 24 * 60 * 60
export const MAX_DAILY_LIMIT = 100000
/** Ritardo medio dell'orologio (un giro al minuto) che si somma alla pausa scelta. */
const CLOCK_SLACK_SECONDS = 30
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
export const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom']

type LocalDate = { year: number; month: number; day: number; weekday: number }
type LocalParts = LocalDate & { minutes: number; seconds: number }

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timezone: string): Intl.DateTimeFormat {
  let f = formatters.get(timezone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    formatters.set(timezone, f)
  }
  return f
}

export function isValidTimezone(timezone: string): boolean {
  try {
    formatter(timezone)
    return true
  } catch {
    return false
  }
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export function localParts(at: Date, timezone: string): LocalParts {
  const parts = Object.fromEntries(formatter(timezone).formatToParts(at).map((p) => [p.type, p.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: WEEKDAYS[parts.weekday],
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    seconds: Number(parts.second),
  }
}

/** Ora locale meno UTC, in millisecondi, in quell'istante. */
function offsetMs(at: number, timezone: string): number {
  const p = localParts(new Date(at), timezone)
  return Date.UTC(p.year, p.month - 1, p.day, 0, p.minutes, p.seconds) - Math.floor(at / 1000) * 1000
}

/** L'istante di una data e un'ora locali. Un'ora che non esiste (salto dell'ora legale) slitta in avanti. */
export function zonedTime(date: Pick<LocalDate, 'year' | 'month' | 'day'>, minutes: number, timezone: string): Date {
  const wall = Date.UTC(date.year, date.month - 1, date.day, 0, minutes)
  const first = wall - offsetMs(wall, timezone)
  return new Date(wall - offsetMs(first, timezone))
}

function addDays(date: LocalDate, days: number): LocalDate {
  const t = new Date(Date.UTC(date.year, date.month - 1, date.day + days))
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate(), weekday: ((((date.weekday - 1 + days) % 7) + 7) % 7) + 1 }
}

export function localDayStart(at: Date, timezone: string): Date {
  return zonedTime(localParts(at, timezone), 0, timezone)
}

/** Dentro un giorno di invio e dentro la fascia, nel fuso della campagna. */
export function isSendable(at: Date, s: Schedule): boolean {
  const p = localParts(at, s.timezone)
  return s.sendDays.includes(p.weekday) && p.minutes >= toMinutes(s.windowStart) && p.minutes < toMinutes(s.windowEnd)
}

/** `at` se si può inviare, altrimenti la prossima apertura della fascia; null senza giorni di invio. */
export function nextWindowStart(at: Date, s: Schedule): Date | null {
  if (isSendable(at, s)) return at
  const today = localParts(at, s.timezone)
  const start = toMinutes(s.windowStart)
  for (let i = 0; i <= 7; i++) {
    const day = addDays(today, i)
    if (!s.sendDays.includes(day.weekday)) continue
    if (i === 0 && today.minutes >= start) continue
    return zonedTime(day, start, s.timezone)
  }
  return null
}

/** L'apertura della fascia nel primo giorno di invio dopo quello di `at`. */
export function nextDayWindowStart(at: Date, s: Schedule): Date | null {
  const today = localParts(at, s.timezone)
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i)
    if (s.sendDays.includes(day.weekday)) return zonedTime(day, toMinutes(s.windowStart), s.timezone)
  }
  return null
}

/** La pausa prima del prossimo invio: fissa, o casuale tra minimo e massimo compresi. */
export function pickInterval(s: Pick<Schedule, 'intervalMinSeconds' | 'intervalMaxSeconds'>, random: () => number = Math.random): number {
  const span = s.intervalMaxSeconds - s.intervalMinSeconds
  return s.intervalMinSeconds + Math.floor(random() * (span + 1))
}

const effectiveInterval = (s: Schedule) => (s.intervalMinSeconds + s.intervalMaxSeconds) / 2 + CLOCK_SLACK_SECONDS

/** Quanti messaggi stanno in una fascia intera con la pausa scelta, al più il limite giornaliero. */
export function dailyCapacity(s: Schedule): number {
  const windowSeconds = (toMinutes(s.windowEnd) - toMinutes(s.windowStart)) * 60
  if (windowSeconds <= 0) return 0
  return Math.min(s.dailyLimit, Math.ceil(windowSeconds / effectiveInterval(s)))
}

/**
 * La data prevista dell'ultimo invio, partendo da `from`, con `sentToday` invii già fatti oggi. Null se la lista non
 * finisce entro un anno o se i tempi non permettono invii.
 */
export function estimateEnd(from: Date, queued: number, s: Schedule, sentToday = 0): Date | null {
  if (queued <= 0) return from
  if (dailyCapacity(s) <= 0 || s.sendDays.length === 0) return null
  const interval = effectiveInterval(s) * 1000
  const today = localParts(from, s.timezone)
  let remaining = queued
  for (let i = 0; i <= 366; i++) {
    const day = addDays(today, i)
    if (!s.sendDays.includes(day.weekday)) continue
    const opens = zonedTime(day, toMinutes(s.windowStart), s.timezone).getTime()
    const closes = zonedTime(day, toMinutes(s.windowEnd), s.timezone).getTime()
    const start = Math.max(opens, from.getTime())
    if (start >= closes) continue
    const limit = i === 0 ? Math.max(0, s.dailyLimit - sentToday) : s.dailyLimit
    const capacity = Math.min(limit, Math.ceil((closes - start) / interval))
    if (remaining <= capacity) return new Date(start + (remaining - 1) * interval)
    remaining -= capacity
  }
  return null
}

/** I problemi dei tempi, in italiano; vuoto se validi (AC13). `now` serve solo per inizio e fine. */
export function scheduleProblems(s: ScheduleInput, now: Date | null = null): string[] {
  const problems: string[] = []
  if (!Array.isArray(s.sendDays) || s.sendDays.length === 0 || s.sendDays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    problems.push('Scegli almeno un giorno di invio.')
  }
  if (!TIME.test(s.windowStart) || !TIME.test(s.windowEnd)) problems.push('Orari della fascia non validi: usa il formato 09:00.')
  else if (toMinutes(s.windowEnd) <= toMinutes(s.windowStart)) problems.push("L'ora di fine della fascia deve essere dopo l'ora di inizio.")
  if (!isValidTimezone(s.timezone)) problems.push('Fuso orario non valido.')
  if (!Number.isInteger(s.dailyLimit) || s.dailyLimit < 1 || s.dailyLimit > MAX_DAILY_LIMIT) {
    problems.push(`Il limite giornaliero deve essere tra 1 e ${MAX_DAILY_LIMIT.toLocaleString('it-IT')}.`)
  }
  if (!Number.isInteger(s.intervalMinSeconds) || s.intervalMinSeconds < MIN_INTERVAL_SECONDS) {
    problems.push('La pausa tra i messaggi non può essere inferiore a 1 minuto.')
  } else if (!Number.isInteger(s.intervalMaxSeconds) || s.intervalMaxSeconds < s.intervalMinSeconds) {
    problems.push('La pausa massima non può essere inferiore alla minima.')
  } else if (s.intervalMaxSeconds > MAX_INTERVAL_SECONDS) {
    problems.push('La pausa tra i messaggi non può superare 24 ore.')
  }
  if (s.startAt && s.endAt && s.endAt <= s.startAt) problems.push("La data di fine deve essere dopo l'inizio.")
  if (now && s.endAt && s.endAt <= now) problems.push('La data di fine è già passata.')
  return problems
}

/** Data e ora nel fuso della campagna, per i testi al cliente. */
export function formatLocal(at: Date, timezone: string): string {
  return new Intl.DateTimeFormat('it-IT', { timeZone: timezone, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(at)
}
