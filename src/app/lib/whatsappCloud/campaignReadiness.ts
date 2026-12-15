/**
 * Controllo di prontezza della campagna (CD10, AC6-AC8, Assumption 11): una voce con esito per ogni condizione, il
 * costo stimato e la data prevista di fine. Le voci bloccanti impediscono il lancio; quelle di avviso chiedono una
 * conferma ciascuna. Puro: i dati li raccoglie il server.
 */

import { mappingProblems, type Slot, type VariableMap } from './campaignValues'
import { dailyCapacity, estimateEnd, formatLocal, scheduleProblems, type ScheduleInput } from './campaignSchedule'
import { estimateCost, PRICE_LIST } from './pricing'

export type ReadinessLevel = 'ok' | 'warning' | 'blocking'
export type ReadinessItem = { key: string; label: string; level: ReadinessLevel; message: string; fix?: string }

export type ReadinessInput = {
  now: Date
  connection: {
    status: string
    can_send: string | null
    receiving: string
    sending_disabled_at: string | null
    messaging_limit: string | null
  } | null
  template: {
    status: string
    supported: boolean
    unsupported_reason: string | null
    category: string | null
    hasMediaHeader: boolean
    mediaReady: boolean
    hasOptoutButton: boolean
    slots: Slot[]
  } | null
  variableMap: VariableMap
  schedule: ScheduleInput
  counts: { queued: number; consentImports: number; usQueued: number; inOtherActive: number; attemptedToday: number }
  /** Somma dei limiti giornalieri delle altre campagne attive sullo stesso account WhatsApp. */
  otherDailyLimits: number
  paymentAlertOpen: boolean
  marketingRejectedRecently: boolean
}

export type Readiness = {
  items: ReadinessItem[]
  blocking: boolean
  /** Le voci di avviso da confermare per lanciare. */
  warnings: string[]
  estimatedCost: number | null
  priceListDate: string
  estimatedEnd: string | null
  dailyCapacity: number
}

const TIERS: Record<string, number> = { TIER_250: 250, TIER_1K: 1000, TIER_2K: 2000, TIER_10K: 10000, TIER_100K: 100000, TIER_UNLIMITED: Infinity }

/** Il limite di messaggistica di Meta in destinatari unici nelle 24 ore, o null se non ancora letto. */
export function tierLimit(messagingLimit: string | null): number | null {
  return messagingLimit && messagingLimit in TIERS ? TIERS[messagingLimit] : null
}

const n = (value: number) => value.toLocaleString('it-IT')

function numberItem(c: ReadinessInput['connection']): ReadinessItem {
  const label = 'Numero attivo e in grado di inviare'
  if (!c || c.status === 'disconnected') return { key: 'number', label, level: 'blocking', message: 'Il numero non è collegato.', fix: 'Ricollega il numero dalla pagina WhatsApp Business.' }
  if (c.status === 'error') return { key: 'number', label, level: 'blocking', message: "L'accesso a WhatsApp del numero non è più valido.", fix: 'Ricollega il numero dalla pagina WhatsApp Business.' }
  if (c.sending_disabled_at) return { key: 'number', label, level: 'blocking', message: "Gli invii del numero sono disattivati dall'amministratore.", fix: "Contatta l'assistenza." }
  if (c.can_send === 'BLOCKED') return { key: 'number', label, level: 'blocking', message: 'Meta ha bloccato gli invii del numero.', fix: 'Controlla lo stato del numero in WhatsApp Manager.' }
  if (c.can_send === 'LIMITED') return { key: 'number', label, level: 'warning', message: 'Meta ha limitato gli invii del numero: alcuni messaggi possono essere rifiutati.' }
  return { key: 'number', label, level: 'ok', message: 'Collegato e abilitato a inviare.' }
}

function templateItems(input: ReadinessInput): ReadinessItem[] {
  const t = input.template
  const items: ReadinessItem[] = []
  if (!t) {
    items.push({ key: 'template', label: 'Template approvato', level: 'blocking', message: 'Nessun template scelto.', fix: 'Scegli un template approvato nella sezione Messaggio.' })
  } else if (t.status !== 'approved') {
    items.push({ key: 'template', label: 'Template approvato', level: 'blocking', message: 'Il template non è approvato da Meta in questo momento.', fix: 'Scegli un altro template o attendi la revisione di Meta.' })
  } else if (!t.supported) {
    items.push({ key: 'template', label: 'Template approvato', level: 'blocking', message: t.unsupported_reason ?? 'La struttura del template non è supportata.', fix: 'Scegli un altro template.' })
  } else {
    items.push({ key: 'template', label: 'Template approvato', level: 'ok', message: 'Approvato da Meta.' })
  }

  const problems = t ? mappingProblems(input.variableMap, t.slots) : []
  items.push(
    problems.length
      ? { key: 'variables', label: 'Variabili complete', level: 'blocking', message: problems.join(' '), fix: 'Completa il collegamento delle variabili nella sezione Messaggio.' }
      : { key: 'variables', label: 'Variabili complete', level: 'ok', message: t?.slots.length ? 'Ogni variabile ha un dato e un valore di riserva.' : 'Il template non ha variabili.' }
  )

  if (t?.hasMediaHeader && !t.mediaReady) {
    items.push({ key: 'media', label: "File dell'intestazione", level: 'blocking', message: "Il template ha un file nell'intestazione ma non è stato caricato.", fix: 'Carica il file dallo studio dei template.' })
  } else {
    items.push({ key: 'media', label: "File dell'intestazione", level: 'ok', message: t?.hasMediaHeader ? 'Disponibile.' : 'Non richiesto.' })
  }

  const marketing = t?.category === 'MARKETING'
  if (marketing && !t.hasOptoutButton) {
    items.push({ key: 'optout', label: 'Pulsante di disiscrizione', level: 'warning', message: 'Il template Marketing non ha il pulsante di disiscrizione: chi non vuole più messaggi può solo scrivere STOP o segnalare il numero.' })
  } else {
    items.push({ key: 'optout', label: 'Pulsante di disiscrizione', level: 'ok', message: marketing ? 'Presente.' : 'Non richiesto per un template di Utilità.' })
  }

  if (marketing && input.marketingRejectedRecently) {
    items.push({
      key: 'marketing',
      label: "Account abilitato all'invio marketing",
      level: 'blocking',
      message: 'Meta ha rifiutato di recente un template Marketing di questo numero perché il marketing non è attivo sulla Cloud API.',
      fix: 'Attiva i messaggi di marketing in WhatsApp Manager, oppure usa un template di Utilità.',
    })
  } else {
    items.push({ key: 'marketing', label: "Account abilitato all'invio marketing", level: 'ok', message: marketing ? 'Nessun rifiuto di Meta registrato.' : 'Non richiesto per un template di Utilità.' })
  }
  return items
}

export function checkReadiness(input: ReadinessInput): Readiness {
  const s = input.schedule
  const { counts } = input
  const capacity = dailyCapacity(s)
  const from = s.startAt && s.startAt > input.now ? s.startAt : input.now
  const end = scheduleProblems(s).length ? null : estimateEnd(from, counts.queued, s, from === input.now ? counts.attemptedToday : 0)
  const category = input.template?.category ?? null
  const items: ReadinessItem[] = [numberItem(input.connection)]

  items.push(
    input.connection?.receiving === 'active'
      ? { key: 'receiving', label: 'Ricezione eventi attiva', level: 'ok', message: 'Risposte, disiscrizioni ed esiti arrivano alla dashboard.' }
      : {
          key: 'receiving',
          label: 'Ricezione eventi attiva',
          level: 'blocking',
          message: 'La ricezione dei messaggi non è attiva: senza, la dashboard non vede risposte, disiscrizioni ed esiti.',
          fix: 'Attiva la ricezione dalla pagina WhatsApp Business.',
        }
  )
  items.push(...templateItems(input))

  items.push(
    counts.queued > 0
      ? { key: 'list', label: 'Lista dei contatti', level: 'ok', message: `${n(counts.queued)} contatti in coda.` }
      : { key: 'list', label: 'Lista dei contatti', level: 'blocking', message: 'Nessun contatto in coda.', fix: 'Importa i contatti nella sezione Contatti.' }
  )
  items.push(
    counts.consentImports > 0
      ? { key: 'consent', label: 'Consenso', level: 'ok', message: 'Dichiarazione sul consenso registrata per ogni import.' }
      : { key: 'consent', label: 'Consenso', level: 'blocking', message: 'Nessuna dichiarazione sul consenso registrata.', fix: 'Importa i contatti accettando la dichiarazione.' }
  )

  items.push(
    input.paymentAlertOpen
      ? { key: 'payment', label: 'Pagamento su Meta', level: 'blocking', message: 'Meta ha rifiutato un messaggio a pagamento: manca un metodo di pagamento valido.', fix: 'Aggiungi un metodo di pagamento in WhatsApp Manager.' }
      : { key: 'payment', label: 'Pagamento su Meta', level: 'warning', message: "Non verificabile dalla dashboard: Meta fattura l'account WhatsApp del cliente, che deve avere un metodo di pagamento valido. Il primo invio lo conferma." }
  )

  const tier = tierLimit(input.connection?.messaging_limit ?? null)
  const planned = s.dailyLimit + input.otherDailyLimits
  if (tier === null) {
    items.push({ key: 'messaging_limit', label: 'Limite di messaggistica di Meta', level: 'warning', message: 'Il limite del numero non è ancora stato letto da Meta: la campagna potrebbe superarlo.' })
  } else if (planned > tier) {
    items.push({
      key: 'messaging_limit',
      label: 'Limite di messaggistica di Meta',
      level: 'warning',
      message: `Il limite giornaliero (${n(s.dailyLimit)}${input.otherDailyLimits ? `, più ${n(input.otherDailyLimits)} delle altre campagne attive` : ''}) supera il limite di Meta di ${n(tier)} destinatari nelle 24 ore: gli invii si fermeranno quando lo raggiungono.`,
    })
  } else {
    items.push({ key: 'messaging_limit', label: 'Limite di messaggistica di Meta', level: 'ok', message: tier === Infinity ? 'Nessun limite.' : `Entro il limite di ${n(tier)} destinatari nelle 24 ore.` })
  }

  const problems = scheduleProblems(s, input.now)
  if (problems.length) {
    items.push({ key: 'schedule', label: 'Coerenza dei tempi', level: 'blocking', message: problems.join(' '), fix: 'Correggi la sezione Tempi.' })
  } else {
    const realCap = capacity < s.dailyLimit ? ` Con fascia e pausa scelte si inviano al massimo ${n(capacity)} messaggi al giorno: la stima usa questo valore.` : ''
    items.push({ key: 'schedule', label: 'Coerenza dei tempi', level: 'ok', message: `Fino a ${n(capacity)} messaggi per giorno di invio.${realCap}` })
  }

  if (s.endAt && counts.queued > 0 && !problems.length && (!end || end > s.endAt)) {
    items.push({
      key: 'end_date',
      label: 'Data di fine',
      level: 'warning',
      message: `Con questi tempi la lista non finisce entro ${formatLocal(s.endAt, s.timezone)}: i contatti rimasti in coda risulteranno non inviati.`,
    })
  }
  if (counts.inOtherActive > 0) {
    items.push({
      key: 'other_campaigns',
      label: 'Contatti in altre campagne',
      level: 'warning',
      message: `${n(counts.inOtherActive)} contatti sono anche in altre campagne attive: riceveranno più messaggi, e Meta può rifiutare promozioni troppo ravvicinate.`,
    })
  }
  if (category === 'MARKETING' && counts.usQueued > 0) {
    items.push({ key: 'us_numbers', label: 'Numeri degli Stati Uniti', level: 'warning', message: `${n(counts.usQueued)} numeri hanno il prefisso degli Stati Uniti: Meta non consegna loro messaggi Marketing.` })
  }

  return {
    items,
    blocking: items.some((i) => i.level === 'blocking'),
    warnings: items.filter((i) => i.level === 'warning').map((i) => i.key),
    estimatedCost: estimateCost(category, counts.queued),
    priceListDate: PRICE_LIST.validFrom,
    estimatedEnd: end ? end.toISOString() : null,
    dailyCapacity: capacity,
  }
}
