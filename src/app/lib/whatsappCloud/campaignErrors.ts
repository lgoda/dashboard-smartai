/**
 * Cosa fa la campagna con l'esito di ogni invio (CD6): segnare il destinatario, riprovarlo più tardi, o fermare la
 * campagna con un motivo e un rimedio in italiano. Puro: nessun accesso a rete o database.
 */

export type PauseInfo = { code: string; reason: string; fix: string }

/** L'esito di `sendMessage` ridotto a ciò che serve qui. */
export type SendResult =
  | { ok: true }
  | { ok: false; code: string; error: string; metaCode: number | null }

export type CampaignAction =
  | { kind: 'sent' }
  | { kind: 'uncertain' }
  | { kind: 'excluded'; reason: string }
  | { kind: 'failed'; reason: string; code: number | null; config: boolean }
  | { kind: 'retry'; reason: string; code: number | null }
  | { kind: 'retry_24h'; reason: string; code: number }
  | { kind: 'stop'; pause: PauseInfo }
  | { kind: 'messaging_limit' }
  | { kind: 'later' }

export const MAX_ATTEMPTS = 3
/** Distanza dei ritentativi dopo il primo e il secondo errore passeggero (AC24). */
export const RETRY_DELAYS_MINUTES = [5, 30]
export const MARKETING_RETRY_HOURS = 24

const RECONNECT = 'Ricollega il numero dalla pagina WhatsApp Business, poi riprendi la campagna.'

export const PAUSES = {
  connection: { code: 'connection', reason: 'Il numero non è collegato.', fix: RECONNECT },
  reauth: { code: 'reauth', reason: "L'accesso a WhatsApp del numero non è più valido.", fix: RECONNECT },
  sending_disabled: {
    code: 'sending_disabled',
    reason: "Gli invii del numero sono stati disattivati dall'amministratore della piattaforma.",
    fix: "Contatta l'assistenza.",
  },
  meta_blocked: { code: 'meta_blocked', reason: 'Meta ha bloccato gli invii del numero.', fix: 'Controlla lo stato del numero in WhatsApp Manager, poi riprendi la campagna.' },
  receiving: {
    code: 'receiving',
    reason: 'La ricezione dei messaggi del numero non è attiva: senza, la dashboard non vede risposte, disiscrizioni ed esiti.',
    fix: 'Attiva la ricezione dalla pagina WhatsApp Business, poi riprendi la campagna.',
  },
  template: {
    code: 'template',
    reason: 'Il template non è più approvato da Meta: è in pausa, disattivato o eliminato.',
    fix: 'Scegli un altro template approvato, oppure attendi che Meta lo riattivi, poi riprendi la campagna.',
  },
  template_config: {
    code: 'template_config',
    reason: 'Meta ha rifiutato i dati del template su 3 contatti di fila: è un problema del template, non dei contatti.',
    fix: 'Controlla variabili e valori di riserva della campagna, poi riprendila.',
  },
  payment: { code: 'payment', reason: 'Manca un metodo di pagamento valido su WhatsApp Manager.', fix: 'Aggiungi un metodo di pagamento in WhatsApp Manager, poi riprendi la campagna.' },
  account: { code: 'account', reason: "Meta ha bloccato o limitato l'account WhatsApp.", fix: "Controlla l'account in WhatsApp Manager prima di riprendere." },
  spam: {
    code: 'spam',
    reason: 'Meta ha limitato gli invii perché troppi destinatari li segnalano.',
    fix: 'Rivedi messaggio e lista prima di riprendere: ripartire senza cambiare nulla peggiora la qualità del numero.',
  },
  marketing_disabled: {
    code: 'marketing_disabled',
    reason: 'Meta non consente a questo account WhatsApp di inviare template Marketing dalla Cloud API.',
    fix: 'Attiva i messaggi di marketing in WhatsApp Manager, oppure usa un template di Utilità.',
  },
  not_registered: { code: 'not_registered', reason: 'Il numero non è registrato correttamente sulla Cloud API.', fix: RECONNECT },
  permission: { code: 'permission', reason: 'La dashboard non ha più il permesso di usare questo numero.', fix: RECONNECT },
  messaging_limit: {
    code: 'messaging_limit',
    reason: 'Raggiunto il limite di messaggistica di Meta per il numero: gli invii riprendono da soli il giorno di invio successivo.',
    fix: 'Per evitarlo, abbassa il limite giornaliero della campagna.',
  },
} satisfies Record<string, PauseInfo>

/** Codici di Meta che fermano la campagna: il contatto torna in coda senza consumare un tentativo. */
const STOP_CODES: Record<number, PauseInfo> = {
  0: PAUSES.permission,
  3: PAUSES.permission,
  10: PAUSES.permission,
  200: PAUSES.permission,
  131005: PAUSES.permission,
  190: PAUSES.reauth,
  368: PAUSES.account,
  131031: PAUSES.account,
  131042: PAUSES.payment,
  131045: PAUSES.not_registered,
  133010: PAUSES.not_registered,
  131048: PAUSES.spam,
  131063: PAUSES.marketing_disabled,
  132001: PAUSES.template,
  132015: PAUSES.template,
  132016: PAUSES.template,
}

/** Errori passeggeri: si riprova più tardi, consumando un tentativo. */
export const TRANSIENT_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 131057, 133004])

/** Errori di parametri o formato del template: falliti, e tre di fila fermano la campagna. */
export const CONFIG_CODES = new Set([100, 131008, 131009, 131052, 131053, 132000, 132005, 132007, 132012, 132018])

/**
 * Limite di messaggistica raggiunto: il codice non è documentato (spec, Assumption 31). Vuoto finché non lo si vede
 * nei log; nel frattempo la guardia preventiva del motore (CD8) copre il caso.
 */
export const MESSAGING_LIMIT_CODES = new Set<number>()

export const MARKETING_LIMIT_CODE = 131049

const CONNECTION_BLOCKS: Record<string, PauseInfo> = {
  connection_not_found: PAUSES.connection,
  not_active: PAUSES.connection,
  reauth: PAUSES.reauth,
  sending_disabled: PAUSES.sending_disabled,
  meta_blocked: PAUSES.meta_blocked,
}

const TEMPLATE_BLOCKS = new Set(['template_not_found', 'template_not_sent', 'template_not_approved', 'template_unsupported', 'media_missing'])

/** Il rimedio di Meta in italiano viene da `send.ts` (`error`); qui si decide l'effetto. */
export function campaignAction(result: SendResult): CampaignAction {
  if (result.ok) return { kind: 'sent' }
  const { code, error, metaCode } = result
  if (code === 'uncertain') return { kind: 'uncertain' }
  if (code === 'excluded_campaign' || code === 'excluded_marketing' || code === 'confirm_excluded') {
    return { kind: 'excluded', reason: 'Nella lista di esclusione' }
  }
  if (CONNECTION_BLOCKS[code]) return { kind: 'stop', pause: CONNECTION_BLOCKS[code] }
  if (TEMPLATE_BLOCKS.has(code)) return { kind: 'stop', pause: { ...PAUSES.template, reason: error } }
  if (code === 'template_lookup_failed') return { kind: 'later' }
  if (code === 'empty_variable') return { kind: 'failed', reason: `Dati mancanti: ${error}`, code: null, config: false }
  if (code !== 'meta_rejected') return { kind: 'failed', reason: error, code: null, config: false }

  if (metaCode === null) return { kind: 'retry', reason: error, code: null }
  if (MESSAGING_LIMIT_CODES.has(metaCode)) return { kind: 'messaging_limit' }
  if (STOP_CODES[metaCode]) return { kind: 'stop', pause: STOP_CODES[metaCode] }
  if (TRANSIENT_CODES.has(metaCode)) return { kind: 'retry', reason: error, code: metaCode }
  if (metaCode === MARKETING_LIMIT_CODE) return { kind: 'retry_24h', reason: error, code: metaCode }
  return { kind: 'failed', reason: error, code: metaCode, config: CONFIG_CODES.has(metaCode) }
}

/** Pausa per un fallimento arrivato dopo l'invio (stato di Meta): solo i codici che fermano la campagna. */
export function pauseForLateFailure(metaCode: number | null): PauseInfo | null {
  return metaCode !== null && STOP_CODES[metaCode] ? STOP_CODES[metaCode] : null
}

/** Minuti prima del prossimo tentativo dopo un errore passeggero, o null se i tentativi sono finiti. */
export function retryDelayMinutes(attemptsDone: number): number | null {
  if (attemptsDone >= MAX_ATTEMPTS) return null
  return RETRY_DELAYS_MINUTES[Math.max(0, attemptsDone - 1)] ?? RETRY_DELAYS_MINUTES[RETRY_DELAYS_MINUTES.length - 1]
}
