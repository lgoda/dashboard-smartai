/**
 * Prove ripetibili dei moduli puri delle campagne dirette (spec whatsapp-campagne-dirette, task T03-T06, nota AC43).
 * Nessuna rete, nessun database. Uso:
 *   npx tsc --outDir <cartella> --module commonjs --target es2022 --skipLibCheck --strict scripts/campaign-rules-check.ts
 *   node <cartella>/scripts/campaign-rules-check.js
 */

import {
  dailyCapacity,
  estimateEnd,
  isSendable,
  localDayStart,
  localParts,
  nextDayWindowStart,
  nextWindowStart,
  pickInterval,
  scheduleProblems,
  zonedTime,
  type Schedule,
  type ScheduleInput,
} from '../src/app/lib/whatsappCloud/campaignSchedule'
import { campaignAction, retryDelayMinutes, PAUSES } from '../src/app/lib/whatsappCloud/campaignErrors'
import { campaignValues, mappingProblems, sanitizeMap, type RecipientData } from '../src/app/lib/whatsappCloud/campaignValues'
import { thresholdPause, type RecentMessage } from '../src/app/lib/whatsappCloud/campaignThresholds'
import { checkReadiness, tierLimit, type ReadinessInput } from '../src/app/lib/whatsappCloud/campaignReadiness'
import { sendingNote, type NoteInput } from '../src/app/lib/whatsappCloud/campaignNote'

let failures = 0
let checks = 0
function check(name: string, condition: boolean, detail?: unknown) {
  checks++
  if (condition) return
  failures++
  console.log(`FALLITO: ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

const rome: Schedule = {
  sendDays: [1, 2, 3, 4, 5],
  windowStart: '09:00',
  windowEnd: '19:00',
  timezone: 'Europe/Rome',
  dailyLimit: 100,
  intervalMinSeconds: 60,
  intervalMaxSeconds: 60,
}
const iso = (d: Date | null) => (d ? d.toISOString() : null)

// ---------------------------------------------------------------- tempi
// 2026-12-15 e' martedi'. Roma in inverno = UTC+1.
check('martedi 10:00 Roma dentro', isSendable(new Date('2026-12-15T09:00:00Z'), rome))
check('martedi 08:59 Roma fuori', !isSendable(new Date('2026-12-15T07:59:00Z'), rome))
check('martedi 19:00 Roma fuori (fine esclusa)', !isSendable(new Date('2026-12-15T18:00:00Z'), rome))
check('martedi 18:59 Roma dentro', isSendable(new Date('2026-12-15T17:59:00Z'), rome))
check('sabato fuori', !isSendable(new Date('2026-12-19T10:00:00Z'), rome))
check('giorno della settimana', localParts(new Date('2026-12-19T10:00:00Z'), 'Europe/Rome').weekday === 6)

check('prossima apertura prima della fascia', iso(nextWindowStart(new Date('2026-12-15T06:00:00Z'), rome)) === '2026-12-15T08:00:00.000Z', iso(nextWindowStart(new Date('2026-12-15T06:00:00Z'), rome)))
check('prossima apertura dopo la fascia', iso(nextWindowStart(new Date('2026-12-15T20:00:00Z'), rome)) === '2026-12-16T08:00:00.000Z')
check('prossima apertura dal venerdi sera al lunedi', iso(nextWindowStart(new Date('2026-12-18T20:00:00Z'), rome)) === '2026-12-21T08:00:00.000Z')
check('dentro la fascia: adesso', iso(nextWindowStart(new Date('2026-12-15T10:00:00Z'), rome)) === '2026-12-15T10:00:00.000Z')
check('senza giorni: null', nextWindowStart(new Date('2026-12-15T10:00:00Z'), { ...rome, sendDays: [] }) === null)
check('giorno successivo di invio dal venerdi', iso(nextDayWindowStart(new Date('2026-12-18T10:00:00Z'), rome)) === '2026-12-21T08:00:00.000Z')
check('giorno successivo dal martedi', iso(nextDayWindowStart(new Date('2026-12-15T10:00:00Z'), rome)) === '2026-12-16T08:00:00.000Z')

// Ora legale: 2026-03-29 Roma passa da UTC+1 a UTC+2 (domenica); 2026-10-25 torna a UTC+1.
const sunday = { ...rome, sendDays: [7] }
check('inizio fascia il giorno del cambio in avanti', iso(nextWindowStart(new Date('2026-03-29T00:30:00Z'), sunday)) === '2026-03-29T07:00:00.000Z', iso(nextWindowStart(new Date('2026-03-29T00:30:00Z'), sunday)))
check('inizio fascia il giorno del cambio indietro', iso(nextWindowStart(new Date('2026-10-25T00:30:00Z'), sunday)) === '2026-10-25T08:00:00.000Z', iso(nextWindowStart(new Date('2026-10-25T00:30:00Z'), sunday)))
check('08:30 UTC del cambio in avanti = 10:30 locali, dentro', isSendable(new Date('2026-03-29T08:30:00Z'), sunday))
check('07:30 UTC del cambio indietro = 08:30 locali, fuori', !isSendable(new Date('2026-10-25T07:30:00Z'), sunday))
check('mezzanotte locale estiva', iso(localDayStart(new Date('2026-07-01T10:00:00Z'), 'Europe/Rome')) === '2026-06-30T22:00:00.000Z')
check('mezzanotte locale invernale', iso(localDayStart(new Date('2026-12-15T10:00:00Z'), 'Europe/Rome')) === '2026-12-14T23:00:00.000Z')
check('mezzanotte di un altro fuso', iso(localDayStart(new Date('2026-12-15T10:00:00Z'), 'America/New_York')) === '2026-12-15T05:00:00.000Z')
check('ora inesistente slitta avanti', iso(zonedTime({ year: 2026, month: 3, day: 29 }, 150, 'Europe/Rome')) === '2026-03-29T01:30:00.000Z', iso(zonedTime({ year: 2026, month: 3, day: 29 }, 150, 'Europe/Rome')))
check('fascia di New York', isSendable(new Date('2026-12-15T15:00:00Z'), { ...rome, timezone: 'America/New_York' }))

// Pausa casuale
const span = { intervalMinSeconds: 120, intervalMaxSeconds: 300 }
check('pausa minima con random 0', pickInterval(span, () => 0) === 120)
check('pausa massima con random ~1', pickInterval(span, () => 0.99999) === 300)
const picks = Array.from({ length: 200 }, () => pickInterval(span))
check('pause casuali tutte nel range', picks.every((p) => p >= 120 && p <= 300))
check('pause casuali non tutte uguali', new Set(picks).size > 1)
check('pausa fissa', pickInterval({ intervalMinSeconds: 90, intervalMaxSeconds: 90 }) === 90)

// Capacita' e stima di fine
check('capacita limitata dal limite', dailyCapacity(rome) === 100)
check('capacita limitata da fascia e pausa', dailyCapacity({ ...rome, dailyLimit: 5000 }) === 400, dailyCapacity({ ...rome, dailyLimit: 5000 }))
check('fine stimata lista vuota', iso(estimateEnd(new Date('2026-12-15T08:00:00Z'), 0, rome)) === '2026-12-15T08:00:00.000Z')
const end250 = estimateEnd(new Date('2026-12-15T08:00:00Z'), 250, rome)
check('250 contatti a 100 al giorno finiscono il terzo giorno (giovedi)', !!end250 && localParts(end250, 'Europe/Rome').day === 17, iso(end250))
const endWeekend = estimateEnd(new Date('2026-12-18T08:00:00Z'), 150, rome)
check('la stima salta il fine settimana', !!endWeekend && localParts(endWeekend, 'Europe/Rome').day === 21, iso(endWeekend))
check('nessun giorno: stima nulla', estimateEnd(new Date('2026-12-15T08:00:00Z'), 10, { ...rome, sendDays: [] }) === null)
const endToday = estimateEnd(new Date('2026-12-15T08:00:00Z'), 10, rome, 95)
check('gia inviati oggi contano', !!endToday && localParts(endToday, 'Europe/Rome').day === 16, iso(endToday))

// Validazione (AC13)
const input = (patch: Partial<ScheduleInput> = {}): ScheduleInput => ({ ...rome, startAt: null, endAt: null, ...patch })
check('tempi validi', scheduleProblems(input()).length === 0, scheduleProblems(input()))
check('pausa sotto 1 minuto rifiutata', scheduleProblems(input({ intervalMinSeconds: 59, intervalMaxSeconds: 59 })).length === 1)
check('massima sotto la minima rifiutata', scheduleProblems(input({ intervalMinSeconds: 120, intervalMaxSeconds: 60 })).length === 1)
check('fascia rovesciata rifiutata', scheduleProblems(input({ windowStart: '19:00', windowEnd: '09:00' })).length === 1)
check('orario malformato rifiutato', scheduleProblems(input({ windowStart: '9:00' })).length === 1)
check('nessun giorno rifiutato', scheduleProblems(input({ sendDays: [] })).length === 1)
check('giorno 8 rifiutato', scheduleProblems(input({ sendDays: [8] })).length === 1)
check('limite 0 rifiutato', scheduleProblems(input({ dailyLimit: 0 })).length === 1)
check('fuso non valido rifiutato', scheduleProblems(input({ timezone: 'Marte/Base' })).length === 1)
check('fine prima di inizio rifiutata', scheduleProblems(input({ startAt: new Date('2026-12-20'), endAt: new Date('2026-12-19') })).length === 1)
check('fine passata rifiutata', scheduleProblems(input({ endAt: new Date('2026-12-01') }), new Date('2026-12-15')).length === 1)

// ---------------------------------------------------------------- esiti (CD6)
const reject = (metaCode: number | null, error = 'motivo') => ({ ok: false as const, code: 'meta_rejected', error, metaCode })
const block = (code: string, error = 'motivo') => ({ ok: false as const, code, error, metaCode: null })
check('accettato', campaignAction({ ok: true }).kind === 'sent')
check('incerto', campaignAction(block('uncertain')).kind === 'uncertain')
check('escluso campagna', campaignAction(block('excluded_campaign')).kind === 'excluded')
check('escluso marketing', campaignAction(block('excluded_marketing')).kind === 'excluded')
check('dati mancanti fallito senza Meta', (() => { const a = campaignAction(block('empty_variable', 'Manca X')); return a.kind === 'failed' && a.reason.startsWith('Dati mancanti') && !a.config })())
check('numero non valido fallito', campaignAction(block('invalid_number')).kind === 'failed')
check('connessione non attiva ferma', (() => { const a = campaignAction(block('not_active')); return a.kind === 'stop' && a.pause.code === 'connection' })())
check('da ricollegare ferma', (() => { const a = campaignAction(block('reauth')); return a.kind === 'stop' && a.pause.code === 'reauth' })())
check('bloccato da Meta ferma', (() => { const a = campaignAction(block('meta_blocked')); return a.kind === 'stop' && a.pause.code === 'meta_blocked' })())
check('invii disattivati ferma', (() => { const a = campaignAction(block('sending_disabled')); return a.kind === 'stop' && a.pause.code === 'sending_disabled' })())
check('template non approvato ferma col motivo', (() => { const a = campaignAction(block('template_not_approved', 'Non approvato')); return a.kind === 'stop' && a.pause.code === 'template' && a.pause.reason === 'Non approvato' })())
check('file mancante ferma', (() => { const a = campaignAction(block('media_missing')); return a.kind === 'stop' && a.pause.code === 'template' })())
check('lettura template non riuscita: piu tardi', campaignAction(block('template_lookup_failed')).kind === 'later')
for (const [code, pause] of [[132015, 'template'], [132016, 'template'], [132001, 'template'], [131042, 'payment'], [190, 'reauth'], [131031, 'account'], [368, 'account'], [131048, 'spam'], [131063, 'marketing_disabled'], [133010, 'not_registered'], [10, 'permission']] as const) {
  const a = campaignAction(reject(code))
  check(`codice ${code} ferma (${pause})`, a.kind === 'stop' && a.pause.code === pause, a)
}
for (const code of [130429, 131000, 131016, 131056, 131057, 133004, 4, 80007]) check(`codice ${code} passeggero`, campaignAction(reject(code)).kind === 'retry')
check('rifiuto senza codice: passeggero', campaignAction(reject(null)).kind === 'retry')
check('131049 un tentativo dopo 24 ore', campaignAction(reject(131049)).kind === 'retry_24h')
for (const code of [132000, 132012, 132018, 131008]) check(`codice ${code} di configurazione`, (() => { const a = campaignAction(reject(code)); return a.kind === 'failed' && a.config })())
for (const code of [131026, 131050, 130472, 131047]) check(`codice ${code} definitivo`, (() => { const a = campaignAction(reject(code)); return a.kind === 'failed' && !a.config })())
check('primo ritentativo a 5 minuti', retryDelayMinutes(1) === 5)
check('secondo ritentativo a 30 minuti', retryDelayMinutes(2) === 30)
check('dopo 3 tentativi basta', retryDelayMinutes(3) === null)
check('pausa limite di messaggistica ha rimedio', PAUSES.messaging_limit.fix.includes('limite giornaliero'))

// ---------------------------------------------------------------- valori
const r: RecipientData = { phone_e164: '+393331112222', full_name: null, first_name: 'Anna', last_name: 'Rossi', data: { Citta: ' Roma ', Vuota: '' } }
const slots = [{ name: 'nome', label: 'Nome del contatto' }, { name: 'citta', label: 'Città' }, { name: 'codice', label: 'Codice' }]
const map = {
  nome: { source: 'first_name' as const, fallback: 'Cliente' },
  citta: { source: 'column' as const, column: 'Citta', fallback: 'la tua città' },
  codice: { source: 'fixed' as const, value: 'NATALE10' },
}
const v = campaignValues(map, slots, r)
check('valori dai dati', v.values.nome === 'Anna' && v.values.citta === 'Roma' && v.values.codice === 'NATALE10' && v.missing.length === 0, v)
const v2 = campaignValues(map, slots, { ...r, first_name: null, data: { Vuota: '' } })
check('riserva dove manca il dato', v2.values.nome === 'Cliente' && v2.values.citta === 'la tua città', v2)
const v3 = campaignValues({ ...map, citta: { source: 'column', column: 'Vuota', fallback: '' } }, slots, r)
check('dato e riserva vuoti: mancante', v3.missing.length === 1 && v3.missing[0] === 'Città', v3)
check('nome completo dai due campi', campaignValues({ nome: { source: 'full_name', fallback: 'x' } }, [slots[0]], r).values.nome === 'Anna Rossi')
check('nome dal nome completo', campaignValues({ nome: { source: 'first_name', fallback: 'x' } }, [slots[0]], { ...r, first_name: null, full_name: 'Marco Bianchi' }).values.nome === 'Marco')
check('a capo ripuliti', campaignValues({ codice: { source: 'fixed', value: 'A\n\nB' } }, [slots[2]], r).values.codice === 'A B')
check('mappa completa', mappingProblems(map, slots).length === 0, mappingProblems(map, slots))
check('variabile non collegata', mappingProblems({ nome: map.nome }, slots).length === 2)
check('riserva mancante', mappingProblems({ ...map, nome: { source: 'first_name', fallback: ' ' } }, slots).length === 1)
check('testo fisso vuoto', mappingProblems({ ...map, codice: { source: 'fixed', value: '' } }, slots).length === 1)
check('colonna non scelta', mappingProblems({ ...map, citta: { source: 'column', column: '', fallback: 'x' } }, slots).length === 1)
const dirty = sanitizeMap({ nome: { source: 'first_name', fallback: ' Cliente ', column: 'x' }, citta: { source: 'sql', fallback: 'x' }, altra: { source: 'fixed', value: 'x' } }, slots)
check('mappa ripulita', dirty.nome?.fallback === 'Cliente' && dirty.nome?.column === null && !dirty.citta && !('altra' in dirty), dirty)

// ---------------------------------------------------------------- soglie (AC37)
const ok = (): RecentMessage => ({ status: 'delivered', errorCode: null, errorReason: null })
const fail = (code = 131026): RecentMessage => ({ status: 'failed', errorCode: code, errorReason: 'Il numero non usa WhatsApp' })
const unc = (): RecentMessage => ({ status: 'uncertain', errorCode: null, errorReason: null })
check('nessun errore', thresholdPause([ok(), ok(), ok()]) === null)
check('5 falliti di fila', thresholdPause([fail(), fail(), fail(), fail(), fail(), ok()])?.code === 'errors')
check('4 falliti di fila no', thresholdPause([fail(), fail(), fail(), fail(), ok()]) === null)
check('3 incerti di fila', thresholdPause([unc(), unc(), unc(), ok()])?.code === 'errors')
check('2 incerti di fila no', thresholdPause([unc(), unc(), ok()]) === null)
check('in invio non conta', thresholdPause([{ status: 'sending', errorCode: null, errorReason: null }, unc(), unc(), unc()])?.code === 'errors')
const ten3 = [ok(), fail(), ok(), fail(), ok(), fail(), ok(), ok(), ok(), ok()]
check('3 su 10 definitivi: pausa', thresholdPause(ten3)?.code === 'errors', thresholdPause(ten3))
check('3 su 9: troppo pochi invii', thresholdPause(ten3.slice(0, 9)) === null)
const twenty5 = [ok(), fail(), ok(), fail(), ok(), fail(), ok(), fail(), ok(), fail(), ...Array.from({ length: 10 }, ok)]
check('5 su 20 (25%) no', thresholdPause(twenty5) === null)
const twenty6 = [fail(), ...twenty5.slice(0, 19)]
check('6 su 20 (30%) pausa', thresholdPause(twenty6)?.code === 'errors', twenty6.filter((m) => m.status === 'failed').length)
check('passeggeri non contano come definitivi', thresholdPause([ok(), fail(131000), ok(), fail(131000), ok(), fail(131000), ok(), ok(), ok(), ok()]) === null)
check('3 errori di configurazione di fila', thresholdPause([fail(132000), fail(132012), fail(132018), ok()])?.code === 'template_config')
check('solo i 20 piu recenti', thresholdPause([...Array.from({ length: 20 }, ok), ...Array.from({ length: 20 }, () => fail())]) === null)
check('motivi nel dettaglio', (thresholdPause([fail(), fail(), fail(), fail(), fail()])?.reason ?? '').includes('Il numero non usa WhatsApp (5)'))

// ---------------------------------------------------------------- prontezza (AC6-AC8)
const now = new Date('2026-12-15T08:00:00Z')
const ready = (): ReadinessInput => ({
  now,
  connection: { status: 'active', can_send: 'AVAILABLE', receiving: 'active', sending_disabled_at: null, messaging_limit: 'TIER_250' },
  template: { status: 'approved', supported: true, unsupported_reason: null, category: 'MARKETING', hasMediaHeader: false, mediaReady: false, hasOptoutButton: true, slots },
  variableMap: map,
  schedule: input(),
  counts: { queued: 120, consentImports: 1, usQueued: 0, inOtherActive: 0, attemptedToday: 0 },
  otherDailyLimits: 0,
  paymentAlertOpen: false,
  marketingRejectedRecently: false,
})
const level = (i: ReadinessInput, key: string) => checkReadiness(i).items.find((x) => x.key === key)?.level
const base = checkReadiness(ready())
check('pronta: nessun blocco', !base.blocking, base.items.filter((x) => x.level === 'blocking'))
check('pronta: solo avviso pagamento', base.warnings.join(',') === 'payment', base.warnings)
check('voci di AC6 presenti', ['number', 'receiving', 'template', 'variables', 'media', 'payment', 'messaging_limit', 'list', 'consent', 'optout', 'schedule', 'marketing'].every((k) => base.items.some((x) => x.key === k)))
check('costo stimato 120 x 0,0658', base.estimatedCost === 7.896, base.estimatedCost)
check('data del listino', base.priceListDate === '2026-10-01')
check('fine stimata presente', !!base.estimatedEnd)
check('numero scollegato blocca', level({ ...ready(), connection: { ...ready().connection!, status: 'disconnected' } }, 'number') === 'blocking')
check('numero da ricollegare blocca', level({ ...ready(), connection: { ...ready().connection!, status: 'error' } }, 'number') === 'blocking')
check('numero bloccato blocca', level({ ...ready(), connection: { ...ready().connection!, can_send: 'BLOCKED' } }, 'number') === 'blocking')
check('numero limitato avvisa', level({ ...ready(), connection: { ...ready().connection!, can_send: 'LIMITED' } }, 'number') === 'warning')
check('ricezione spenta blocca', level({ ...ready(), connection: { ...ready().connection!, receiving: 'off' } }, 'receiving') === 'blocking')
check('template in pausa blocca', level({ ...ready(), template: { ...ready().template!, status: 'paused' } }, 'template') === 'blocking')
check('template non supportato blocca', level({ ...ready(), template: { ...ready().template!, supported: false } }, 'template') === 'blocking')
check('nessun template blocca', level({ ...ready(), template: null }, 'template') === 'blocking')
check('variabili incomplete bloccano (AC4)', level({ ...ready(), variableMap: {} }, 'variables') === 'blocking')
check('file mancante blocca', level({ ...ready(), template: { ...ready().template!, hasMediaHeader: true, mediaReady: false } }, 'media') === 'blocking')
check('lista vuota blocca', level({ ...ready(), counts: { ...ready().counts, queued: 0 } }, 'list') === 'blocking')
check('consenso mancante blocca', level({ ...ready(), counts: { ...ready().counts, consentImports: 0 } }, 'consent') === 'blocking')
check('avviso di pagamento aperto blocca', level({ ...ready(), paymentAlertOpen: true }, 'payment') === 'blocking')
check('marketing rifiutato di recente blocca', level({ ...ready(), marketingRejectedRecently: true }, 'marketing') === 'blocking')
check('marketing rifiutato non conta per Utilita', level({ ...ready(), marketingRejectedRecently: true, template: { ...ready().template!, category: 'UTILITY' } }, 'marketing') === 'ok')
check('marketing senza disiscrizione avvisa', level({ ...ready(), template: { ...ready().template!, hasOptoutButton: false } }, 'optout') === 'warning')
check('tempi non validi bloccano', level({ ...ready(), schedule: input({ intervalMinSeconds: 30, intervalMaxSeconds: 30 }) }, 'schedule') === 'blocking')
check('oltre il limite di Meta avvisa', level({ ...ready(), schedule: input({ dailyLimit: 200 }), otherDailyLimits: 100 }, 'messaging_limit') === 'warning')
check('limite non letto avvisa', level({ ...ready(), connection: { ...ready().connection!, messaging_limit: null } }, 'messaging_limit') === 'warning')
check('fine troppo vicina avvisa', level({ ...ready(), schedule: input({ endAt: new Date('2026-12-15T18:00:00Z') }) }, 'end_date') === 'warning')
check('fine raggiungibile non avvisa', level({ ...ready(), schedule: input({ endAt: new Date('2026-12-16T12:00:00Z') }) }, 'end_date') === undefined)
check('altre campagne avvisa', level({ ...ready(), counts: { ...ready().counts, inOtherActive: 3 } }, 'other_campaigns') === 'warning')
check('numeri USA con marketing avvisa', level({ ...ready(), counts: { ...ready().counts, usQueued: 2 } }, 'us_numbers') === 'warning')
check('Utilita costa meno', checkReadiness({ ...ready(), template: { ...ready().template!, category: 'UTILITY' } }).estimatedCost === 2.976)
check('livelli di Meta', tierLimit('TIER_2K') === 2000 && tierLimit('TIER_UNLIMITED') === Infinity && tierLimit(null) === null)
const smallCap = checkReadiness({ ...ready(), schedule: input({ dailyLimit: 5000, intervalMinSeconds: 600, intervalMaxSeconds: 600 }) })
// 10 ore = 36.000 s, pausa 600 s piu' 30 s di orologio: 58 invii.
check('capacita reale segnalata', smallCap.dailyCapacity === 58 && (smallCap.items.find((x) => x.key === 'schedule')?.message ?? '').includes('al massimo 58'), smallCap.dailyCapacity)

// ---------------------------------------------------------------- perche' non invia (AC43)
const noteAt = new Date('2026-12-15T10:00:00Z') // martedi' 11:00 a Roma
const note = (over: Partial<NoteInput> = {}) =>
  sendingNote({ status: 'active', schedule: { ...rome, startAt: null, endAt: null }, nextSendAt: new Date('2026-12-15T10:01:00Z'), attemptedToday: 0, engineLastSuccessAt: new Date('2026-12-15T09:59:00Z'), now: noteAt, ...over })
check('nota: prossimo invio', (note() ?? '').startsWith('Prossimo invio:'), note())
check('nota: invio in corso', note({ nextSendAt: noteAt }) === 'Invio in corso.', note({ nextSendAt: noteAt }))
check('nota: limite giornaliero', (note({ attemptedToday: 100 }) ?? '').startsWith('Limite giornaliero raggiunto: riprende mer 16/12'), note({ attemptedToday: 100 }))
const evening = { now: new Date('2026-12-15T19:00:00Z'), engineLastSuccessAt: new Date('2026-12-15T18:59:00Z') }
check('nota: fuori fascia, riprende domani alle 9', note(evening) === 'Fuori dai giorni o dalla fascia di invio: riprende mer 16/12, 09:00.', note(evening))
check('nota: motore fermo oltre 30 minuti', (note({ engineLastSuccessAt: new Date('2026-12-15T09:29:00Z') }) ?? '').startsWith('Invii fermi'), note({ engineLastSuccessAt: new Date('2026-12-15T09:29:00Z') }))
check('nota: motore in ritardo di 29 minuti non e fermo', !(note({ engineLastSuccessAt: new Date('2026-12-15T09:31:00Z') }) ?? '').startsWith('Invii fermi'))
check('nota: motore mai partito', (note({ engineLastSuccessAt: null }) ?? '').startsWith('Invii fermi'))
check('nota: programmata', (note({ status: 'scheduled', schedule: { ...rome, startAt: new Date('2026-12-16T08:00:00Z'), endAt: null } }) ?? '').startsWith('Parte mer 16/12'), note({ status: 'scheduled', schedule: { ...rome, startAt: new Date('2026-12-16T08:00:00Z'), endAt: null } }))
check('nota: in pausa nessuna nota', note({ status: 'paused' }) === null)

console.log(`${checks - failures}/${checks} prove superate`)
if (failures) process.exit(1)
