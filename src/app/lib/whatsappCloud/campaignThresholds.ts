/**
 * Soglie d'errore della campagna (CD7, AC37): calcolate sugli ultimi messaggi dall'ultimo lancio o ripresa, anche
 * quando un fallimento arriva dopo l'invio. Le soglie le cambia solo la piattaforma, con un rilascio.
 * Puro: nessun accesso a rete o database.
 */

import { CONFIG_CODES, MARKETING_LIMIT_CODE, PAUSES, TRANSIENT_CODES, type PauseInfo } from './campaignErrors'

export const THRESHOLDS = { window: 20, minSends: 10, failureRatio: 0.3, consecutiveFailures: 5, consecutiveUncertain: 3, consecutiveConfig: 3 }

/** Un messaggio della campagna, dal più recente. */
export type RecentMessage = { status: string; errorCode: number | null; errorReason: string | null }

const isFailed = (m: RecentMessage) => m.status === 'failed'
const isDefinitive = (m: RecentMessage) =>
  isFailed(m) && m.errorCode !== null && !TRANSIENT_CODES.has(m.errorCode) && m.errorCode !== MARKETING_LIMIT_CODE
const isConfig = (m: RecentMessage) => isFailed(m) && m.errorCode !== null && CONFIG_CODES.has(m.errorCode)

const leading = (list: RecentMessage[], test: (m: RecentMessage) => boolean, n: number) => list.length >= n && list.slice(0, n).every(test)

/** I motivi più frequenti tra i falliti, per il dettaglio della pausa. */
function topReasons(list: RecentMessage[]): string {
  const counts = new Map<string, number>()
  for (const m of list.filter(isFailed)) {
    const reason = m.errorReason ?? 'Motivo non disponibile'
    counts.set(reason, (counts.get(reason) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([reason, n]) => `${reason} (${n})`)
    .join('; ')
}

/** La pausa da applicare, o null. I messaggi ancora in invio non contano. */
export function thresholdPause(recentNewestFirst: RecentMessage[]): PauseInfo | null {
  const list = recentNewestFirst.filter((m) => m.status !== 'sending').slice(0, THRESHOLDS.window)
  if (leading(list, isConfig, THRESHOLDS.consecutiveConfig)) return PAUSES.template_config

  const errors = (summary: string) => ({
    code: 'errors',
    reason: `Troppi errori: ${summary}. Motivi: ${topReasons(list)}.`,
    fix: 'Controlla i motivi e la lista dei contatti prima di riprendere la campagna.',
  })
  if (leading(list, isFailed, THRESHOLDS.consecutiveFailures)) return errors(`${THRESHOLDS.consecutiveFailures} invii falliti di fila`)
  if (leading(list, (m) => m.status === 'uncertain', THRESHOLDS.consecutiveUncertain)) {
    return {
      code: 'errors',
      reason: `Troppi errori: ${THRESHOLDS.consecutiveUncertain} invii di fila senza risposta da Meta: non è certo che siano partiti.`,
      fix: 'Riprendi la campagna più tardi: se succede ancora, contatta l\'assistenza.',
    }
  }
  const definitive = list.filter(isDefinitive).length
  if (list.length >= THRESHOLDS.minSends && definitive / list.length >= THRESHOLDS.failureRatio) {
    return errors(`${definitive} su ${list.length} invii recenti falliti in modo definitivo`)
  }
  return null
}
