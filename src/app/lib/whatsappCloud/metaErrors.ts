/**
 * Il motivo in italiano di un errore di Meta e cosa comporta. Il cliente legge il motivo, mai il testo grezzo di
 * Meta; il codice di Meta resta salvato accanto. Puro: nessun accesso a rete o database.
 */

export type MetaErrorVerdict = {
  reason: string
  /** Il token non vale piu': la connessione va ricollegata. */
  reauth: boolean
  /** Il contatto ha fermato i messaggi marketing dell'azienda. */
  marketingOptOut: boolean
}

const RETRY_LATER = 'Meta non ha accettato il messaggio in questo momento: riprovare più tardi.'
const NO_PERMISSION = 'La dashboard non ha più il permesso di usare questo numero: ricollegarlo.'

const REASONS: Record<number, string> = {
  0: NO_PERMISSION,
  1: RETRY_LATER,
  2: RETRY_LATER,
  3: NO_PERMISSION,
  4: 'Troppe richieste a Meta: riprovare tra qualche minuto.',
  10: NO_PERMISSION,
  100: 'Meta ha rifiutato i dati del messaggio.',
  190: "L'accesso a WhatsApp è scaduto o è stato revocato: ricollegare il numero.",
  200: NO_PERMISSION,
  368: "Meta ha limitato l'account WhatsApp per una violazione delle regole.",
  80007: 'Troppe richieste a Meta: riprovare tra qualche minuto.',
  130429: 'Troppi messaggi al secondo: riprovare tra poco.',
  130472: 'Meta non ha consegnato il messaggio per una sua sperimentazione sul destinatario.',
  130497: "L'azienda non può scrivere a numeri di questo paese.",
  131000: RETRY_LATER,
  131005: NO_PERMISSION,
  131008: 'Manca un dato obbligatorio del messaggio.',
  131009: 'Un dato del messaggio non è valido.',
  131016: RETRY_LATER,
  131021: 'Non si può scrivere al numero collegato stesso.',
  131026: 'Il numero non usa WhatsApp o non può ricevere il messaggio.',
  131031: "L'account WhatsApp è bloccato da Meta.",
  131042: 'Manca un metodo di pagamento valido su WhatsApp Manager.',
  131045: 'Il numero non è registrato correttamente su Meta.',
  131047: "Sono passate più di 24 ore dall'ultimo messaggio del contatto: serve un template approvato.",
  131048: 'Meta ha limitato gli invii del numero perché troppi destinatari li segnalano.',
  131049: 'Meta ha trattenuto il messaggio per non inviare troppe promozioni a questo contatto: riprovare non prima di 24 ore.',
  131050: 'Il contatto ha fermato i messaggi promozionali di questa azienda su WhatsApp.',
  131051: 'Tipo di messaggio non supportato.',
  131052: 'Il file del messaggio non si è potuto scaricare.',
  131053: 'Il file del messaggio non si è potuto caricare.',
  131056: 'Troppi messaggi allo stesso contatto in poco tempo: riprovare più tardi.',
  131057: "L'account WhatsApp è in manutenzione: riprovare più tardi.",
  131062: 'Questo messaggio non si può inviare a un contatto senza numero di telefono.',
  131063: "Meta non consente a questo account WhatsApp di inviare template Marketing dalla Cloud API: controlla in WhatsApp Manager che i messaggi di marketing siano attivi, oppure usa un template di Utilità.",
  132000: 'Il numero di variabili non corrisponde al template.',
  132001: 'Il template non esiste o non è ancora approvato da Meta.',
  132005: 'Il testo del template con le variabili supera la lunghezza consentita.',
  132007: 'Il contenuto del template viola le regole di Meta.',
  132012: 'Una variabile non ha il formato che il template si aspetta.',
  132015: 'Meta ha messo in pausa il template per la qualità.',
  132016: 'Meta ha disattivato il template.',
  132018: 'Una variabile contiene caratteri che Meta non accetta.',
  133004: RETRY_LATER,
  133010: 'Il numero non è registrato sulla Cloud API.',
}

export function classifyMetaError(code: number | null): MetaErrorVerdict {
  const reason = (code !== null && REASONS[code]) || 'Meta ha rifiutato il messaggio.'
  return { reason, reauth: code === 190, marketingOptOut: code === 131050 }
}
