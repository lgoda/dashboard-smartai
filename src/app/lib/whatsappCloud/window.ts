/**
 * Finestra di 24 ore di Meta con un margine: il testo libero e' consentito fino a 23 ore e 30 minuti dall'ultimo
 * messaggio del contatto. Puro: nessun accesso a rete o database.
 */

export const WINDOW_MS = (23 * 60 + 30) * 60 * 1000

/** Millisecondi che restano per il testo libero; 0 se la finestra e' chiusa o non si e' mai aperta. */
export function windowRemainingMs(lastInboundAt: string | null, now: number = Date.now()): number {
  if (!lastInboundAt) return 0
  return Math.max(0, new Date(lastInboundAt).getTime() + WINDOW_MS - now)
}
