/**
 * Prove ripetibili delle regole pure della casella delle conversazioni (spec whatsapp-conversazioni, task T08).
 * Nessuna rete, nessun database. Uso:
 *   npx tsx scripts/conversation-rules-check.ts
 */

import {
  attachReactions,
  checkOutgoingFile,
  mapsUrl,
  mergeById,
  monthStartUtc,
  nextCursor,
  sniffMime,
  splitMatch,
  syncFrom,
  MAX_CAPTION,
  OUTGOING_ACCEPT,
} from '../src/app/lib/whatsappCloud/conversationRules'
import { byLastMessage, byTime, previewText, romeDay, senderLabel } from '../src/app/dashboard/whatsapp-business/conversazioni/chatLabels'
import type { ChatMessage, ConversationItem } from '../src/app/dashboard/whatsapp-business/conversazioni/inboxTypes'

let failures = 0
let checks = 0
function check(name: string, condition: boolean, detail?: unknown) {
  checks++
  if (condition) return
  failures++
  console.log(`FALLITO: ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

const MB = 1024 * 1024

// ---------------------------------------------------------------- allegati in uscita (AC15-AC17)
check('jpeg da 5 MB accettato', checkOutgoingFile('image/jpeg', 5 * MB) === null)
check('jpeg oltre 5 MB rifiutato', checkOutgoingFile('image/jpeg', 5 * MB + 1) === "L'immagine supera i 5 MB.")
check('png accettato', checkOutgoingFile('image/png', 1000) === null)
check('pdf da 16 MB accettato', checkOutgoingFile('application/pdf', 16 * MB) === null)
check('pdf oltre 16 MB rifiutato', checkOutgoingFile('application/pdf', 16 * MB + 1) === 'Il PDF supera i 16 MB.')
check('file vuoto rifiutato', checkOutgoingFile('image/png', 0) === 'Il file è vuoto.')
check('video rifiutato', checkOutgoingFile('video/mp4', 1000) === 'Si possono inviare solo immagini JPEG o PNG e documenti PDF.')
check('webp rifiutato', checkOutgoingFile('image/webp', 1000) !== null)
check('accept del selettore', OUTGOING_ACCEPT === 'image/jpeg,image/png,application/pdf', OUTGOING_ACCEPT)
check('didascalia 1024', MAX_CAPTION === 1024)

const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0])
check('riconosce jpeg', sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0)) === 'image/jpeg')
check('riconosce png', sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) === 'image/png')
check('riconosce pdf', sniffMime(new TextEncoder().encode('%PDF-1.7\n')) === 'application/pdf')
check('html travestito da png non passa', sniffMime(new TextEncoder().encode('<html><body>')) === null)
check('png troncato non passa', sniffMime(new Uint8Array([0x89, 0x50, 0x4e])) === null)
check('file vuoto non passa', sniffMime(new Uint8Array([])) === null)

// ---------------------------------------------------------------- messaggi liberi del mese (AC18)
check('inizio mese UTC', monthStartUtc(new Date('2026-12-28T10:00:00Z')) === '2026-12-01T00:00:00.000Z')
check('primo del mese a mezzanotte di Roma e ancora il mese prima in UTC', monthStartUtc(new Date('2026-12-31T23:30:00Z')) === '2026-12-01T00:00:00.000Z')
check('gennaio', monthStartUtc(new Date('2027-01-01T00:00:00Z')) === '2027-01-01T00:00:00.000Z')

// ---------------------------------------------------------------- sincronizzazione (AC4, AC5)
check('rilegge 10 secondi prima', syncFrom('2026-12-28T10:00:10.000Z') === '2026-12-28T10:00:00.000Z')
check('cursore: il piu recente', nextCursor('2026-12-28T10:00:00.000Z', ['2026-12-28T10:00:05+00:00', '2026-12-28T10:00:03+00:00']) === '2026-12-28T10:00:05+00:00')
check('cursore: niente di nuovo resta', nextCursor('2026-12-28T10:00:00.000Z', []) === '2026-12-28T10:00:00.000Z')
check('cursore: righe piu vecchie (sovrapposizione) non lo arretrano', nextCursor('2026-12-28T10:00:00.000Z', ['2026-12-28T09:59:55+00:00']) === '2026-12-28T10:00:00.000Z')
check('cursore: confronto per ora, non per testo', nextCursor('2026-12-28T10:00:00.000Z', ['2026-12-28T10:00:00.5+00:00']) === '2026-12-28T10:00:00.5+00:00')
check('cursore: valori nulli ignorati', nextCursor('2026-12-28T10:00:00.000Z', [null, undefined]) === '2026-12-28T10:00:00.000Z')

const merged = mergeById([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'b', v: 2 }, { id: 'c', v: 1 }])
check('fusione: tre righe senza doppioni', merged.length === 3, merged)
check('fusione: la nuova sostituisce', merged.find((r) => r.id === 'b')?.v === 2)
const same = [{ id: 'a' }]
check('fusione: niente di nuovo, stesso array', mergeById(same, []) === same)

// ---------------------------------------------------------------- evidenza della ricerca (AC6)
const parts = splitMatch('Buongiorno, ORDINE pronto. Ordine 2', 'ordine')
check('evidenza: due occorrenze senza maiuscole', parts.filter((p) => p.hit).map((p) => p.text).join('|') === 'ORDINE|Ordine', parts)
check('evidenza: testo ricomposto uguale', parts.map((p) => p.text).join('') === 'Buongiorno, ORDINE pronto. Ordine 2')
check('evidenza: ricerca vuota', splitMatch('ciao', '  ').length === 1 && !splitMatch('ciao', '').at(0)?.hit)
check('evidenza: caratteri speciali letterali', splitMatch('sconto 50% oggi', '50%').some((p) => p.hit && p.text === '50%'))
check('evidenza: nessuna occorrenza', splitMatch('ciao', 'xyz').every((p) => !p.hit))

// ---------------------------------------------------------------- reazioni (AC10)
type M = { id: string; type: string; direction: string; body: string | null; wamid?: string | null; details?: unknown }
const msg = (id: string, over: Partial<M> = {}): M => ({ id, type: 'text', direction: 'in', body: 'x', wamid: `wamid.${id}`, ...over })
const reaction = (id: string, target: string, emoji: string | null, direction = 'in'): M =>
  msg(id, { type: 'reaction', body: emoji, direction, details: { messageId: target } })

const r1 = attachReactions([msg('1'), msg('2', { direction: 'out' }), reaction('3', 'wamid.2', 'X')])
check('reazione attaccata al messaggio', r1.shown.length === 2 && r1.reactions['wamid.2']?.join() === 'X', r1)
const r2 = attachReactions([msg('1'), reaction('2', 'wamid.1', 'A'), reaction('3', 'wamid.1', 'B')])
check('vale l ultima reazione della stessa parte', r2.reactions['wamid.1']?.join() === 'B', r2.reactions)
const r3 = attachReactions([msg('1'), reaction('2', 'wamid.1', 'A'), reaction('3', 'wamid.1', null)])
check('reazione tolta', r3.reactions['wamid.1'] === undefined && r3.shown.length === 1, r3)
const r4 = attachReactions([msg('1'), reaction('2', 'wamid.1', 'A'), reaction('3', 'wamid.1', 'B', 'out')])
check('una reazione per parte', r4.reactions['wamid.1']?.join() === 'A,B', r4.reactions)
const r5 = attachReactions([msg('1'), reaction('2', 'wamid.vecchio', 'A')])
check('reazione a un messaggio non caricato resta come riga', r5.shown.length === 2 && Object.keys(r5.reactions).length === 0, r5)

// ---------------------------------------------------------------- posizione
check('mappa con coordinate', mapsUrl(45.46, 9.19) === 'https://www.google.com/maps/search/?api=1&query=45.46,9.19')
check('mappa con coordinate in testo', mapsUrl('45.46', '9.19') !== null)
check('mappa senza coordinate', mapsUrl(null, undefined) === null)
check('mappa fuori scala', mapsUrl(91, 0) === null && mapsUrl(0, 181) === null)
check('mappa con testo non numerico', mapsUrl('abc', 1) === null)

// ---------------------------------------------------------------- etichette della casella
const item = (over: Partial<ConversationItem>): ConversationItem =>
  ({ id: 'c', last_message_at: '2026-12-28T10:00:00+00:00', last_type: 'text', last_direction: 'in', last_origin: null, last_body: 'Ciao', last_deleted_at: null, ...over }) as ConversationItem
check('anteprima in arrivo', previewText(item({})) === 'Ciao')
check('anteprima in uscita', previewText(item({ last_direction: 'out', last_origin: 'dashboard' })) === 'Tu: Ciao')
check('anteprima dal telefono', previewText(item({ last_direction: 'out', last_origin: 'phone' })) === 'Dal telefono: Ciao')
check('anteprima eliminato', previewText(item({ last_deleted_at: '2026-12-28T10:01:00+00:00' })) === 'Messaggio eliminato')
check('anteprima spazi compattati', previewText(item({ last_body: 'riga 1\n\n  riga 2' })) === 'riga 1 riga 2')
check('anteprima immagine con didascalia', previewText(item({ last_type: 'image', last_body: 'foto' })).endsWith(': foto'), previewText(item({ last_type: 'image', last_body: 'foto' })))
check('anteprima immagine senza testo', previewText(item({ last_type: 'image', last_body: null })).length > 0)
check('anteprima vuota senza messaggi', previewText(item({ last_type: null })) === '')

const chat = (over: Partial<ChatMessage>) => ({ id: 'm', direction: 'out', origin: 'dashboard', is_history: false, ...over }) as ChatMessage
check('mittente: contatto senza etichetta', senderLabel(chat({ direction: 'in' })) === null)
check('mittente: telefono', senderLabel(chat({ origin: 'phone' })) === 'Dal telefono')
check('mittente: campagna', senderLabel(chat({ origin: 'campaign' })) === 'Campagna')
check('mittente: cronologia prima di tutto', senderLabel(chat({ direction: 'in', is_history: true })) === 'Cronologia')
check('mittente: dashboard', senderLabel(chat({ origin: 'dashboard' })) === 'Dalla dashboard')

check('giorno di Roma dopo mezzanotte', romeDay('2026-12-27T23:30:00Z') === '2026-12-28', romeDay('2026-12-27T23:30:00Z'))
check('giorno di Roma in estate', romeDay('2026-07-01T22:30:00Z') === '2026-07-02')

const sorted = [
  chat({ id: 'b', occurred_at: '2026-12-28T10:00:00.12+00:00' }),
  chat({ id: 'a', occurred_at: '2026-12-28T10:00:00.1+00:00' }),
  chat({ id: 'c', occurred_at: '2026-12-28T10:00:00+00:00' }),
  chat({ id: 'd', occurred_at: '2026-12-28T10:00:00.1+00:00' }),
].sort(byTime).map((m) => m.id).join('')
check('ordine dei messaggi per ora, poi id', sorted === 'cadb', sorted)
const listed = [
  item({ id: '1', last_message_at: '2026-12-28T09:00:00+00:00' }),
  item({ id: '2', last_message_at: '2026-12-28T10:00:00+00:00' }),
  item({ id: '3', last_message_at: '2026-12-28T10:00:00+00:00' }),
].sort(byLastMessage).map((c) => c.id).join('')
check('ordine dell elenco: piu recente prima', listed === '321', listed)

console.log(`${checks - failures}/${checks} prove superate`)
if (failures) process.exit(1)
