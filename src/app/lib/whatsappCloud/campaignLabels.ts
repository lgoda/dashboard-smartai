/**
 * Testi delle campagne dirette condivisi da server e browser: stati, esiti e dichiarazione sul consenso.
 * Puro: nessun accesso a rete o database.
 */

/** Lo stesso testo dell'import delle campagne GHL (spec, Assumption 14). */
export const CONSENT_TEXT =
  "Dichiaro sotto la mia responsabilità che i contatti caricati sono stati raccolti lecitamente e che dispongo di una base giuridica valida per l'invio di comunicazioni promozionali, informative o commerciali relative a questa campagna. Dichiaro inoltre che eventuali richieste di cancellazione, opposizione o revoca del consenso sono state gestite correttamente."

export const CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  scheduled: 'Programmata',
  active: 'Attiva',
  paused: 'In pausa',
  auto_paused: 'In pausa automatica',
  completed: 'Completata',
  expired: 'Scaduta',
  deleted: 'Eliminata',
}

export const RECIPIENT_STATUS_LABELS: Record<string, string> = {
  queued: 'In coda',
  sending: 'In invio',
  sent: 'Inviato',
  delivered: 'Consegnato',
  read: 'Letto',
  failed: 'Fallito',
  uncertain: 'Esito incerto',
  excluded: 'Escluso',
  not_sent: 'Non inviato',
}

/** Stati in cui la campagna è conclusa: niente più invii né modifiche. */
export const FINAL_STATUSES = ['completed', 'expired', 'deleted']
