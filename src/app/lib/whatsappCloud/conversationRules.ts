/**
 * Regole della casella delle conversazioni: allegati in uscita, messaggi liberi gratuiti, sincronizzazione,
 * evidenza della ricerca, reazioni. Puro: lo usano server e browser.
 */

const MB = 1024 * 1024

export type OutgoingKind = 'image' | 'document'

/** Allegati in uscita della prima versione (spec, assunzione 3). */
export const OUTGOING_MEDIA: Record<string, { kind: OutgoingKind; maxBytes: number; ext: string }> = {
  'image/jpeg': { kind: 'image', maxBytes: 5 * MB, ext: 'jpg' },
  'image/png': { kind: 'image', maxBytes: 5 * MB, ext: 'png' },
  'application/pdf': { kind: 'document', maxBytes: 16 * MB, ext: 'pdf' },
}

export const OUTGOING_ACCEPT = Object.keys(OUTGOING_MEDIA).join(',')

/** Didascalia di un'immagine o di un documento: limite di WhatsApp. */
export const MAX_CAPTION = 1024

/** Null se il file si puo' inviare, altrimenti il motivo in italiano. */
export function checkOutgoingFile(mimeType: string, size: number): string | null {
  const rule = OUTGOING_MEDIA[mimeType]
  if (!rule) return 'Si possono inviare solo immagini JPEG o PNG e documenti PDF.'
  if (size <= 0) return 'Il file è vuoto.'
  if (size > rule.maxBytes) return rule.kind === 'image' ? "L'immagine supera i 5 MB." : 'Il PDF supera i 16 MB.'
  return null
}

/** Il tipo vero del file dai primi byte, non dal nome: JPEG, PNG o PDF, altrimenti null. */
export function sniffMime(bytes: Uint8Array): string | null {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b)
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'
  return null
}

/** Messaggi liberi gratuiti al mese per numero, poi a pagamento (spec, assunzione 12). */
export const FREE_FORM_PER_MONTH = 1000
export const FREE_FORM_PRICE_EUR = 0.0248

/** Inizio del mese in UTC: il conteggio di Meta riparte il primo del mese. */
export function monthStartUtc(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

/**
 * Sovrapposizione della sincronizzazione: una transazione che si chiude in ritardo porta un'ora di cambiamento
 * gia' passata; rileggere gli ultimi 10 secondi la recupera, il browser fonde i doppioni per id.
 */
export const SYNC_OVERLAP_MS = 10_000

export function syncFrom(cursor: string): string {
  return new Date(new Date(cursor).getTime() - SYNC_OVERLAP_MS).toISOString()
}

/** Il cursore successivo: il cambiamento piu' recente visto, o quello di prima (confronto per ora, non per testo). */
export function nextCursor(previous: string, seen: Array<string | null | undefined>): string {
  let max = previous
  for (const at of seen) if (at && Date.parse(at) > Date.parse(max)) max = at
  return max
}

/** Fonde righe nuove su quelle presenti, per id: la nuova sostituisce la vecchia. */
export function mergeById<T extends { id: string }>(current: T[], fresh: T[]): T[] {
  if (fresh.length === 0) return current
  const byId = new Map(current.map((row) => [row.id, row]))
  for (const row of fresh) byId.set(row.id, row)
  return [...byId.values()]
}

/** Il testo diviso attorno alle occorrenze della ricerca, senza distinguere maiuscole: per evidenziarle. */
export function splitMatch(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const needle = query.trim().toLowerCase()
  if (!needle) return [{ text, hit: false }]
  const parts: Array<{ text: string; hit: boolean }> = []
  const lower = text.toLowerCase()
  let from = 0
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), hit: false })
    parts.push({ text: text.slice(at, at + needle.length), hit: true })
    from = at + needle.length
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false })
  return parts
}

type ReactionLike = { id: string; type: string; direction: string; body: string | null; wamid?: string | null; details?: unknown }

const reactionTarget = (m: ReactionLike) => {
  const details = m.details as { messageId?: unknown } | null
  return typeof details?.messageId === 'string' ? details.messageId : null
}

/**
 * Reazioni attaccate al messaggio a cui si riferiscono (per identificativo di Meta), se e' tra quelli mostrati;
 * le altre restano nell'elenco come righe proprie. Vale l'ultima reazione di ciascuna parte, in ordine di tempo;
 * una reazione senza emoji e' una reazione tolta.
 */
export function attachReactions<T extends ReactionLike>(messages: T[]): { shown: T[]; reactions: Record<string, string[]> } {
  const present = new Set(messages.map((m) => m.wamid).filter(Boolean) as string[])
  const latest = new Map<string, Map<string, string | null>>()
  const shown: T[] = []
  for (const m of messages) {
    const target = m.type === 'reaction' ? reactionTarget(m) : null
    if (!target || !present.has(target)) {
      shown.push(m)
      continue
    }
    const sides = latest.get(target) ?? new Map<string, string | null>()
    sides.set(m.direction, m.body)
    latest.set(target, sides)
  }
  const reactions: Record<string, string[]> = {}
  for (const [target, sides] of latest) {
    const emojis = [...sides.values()].filter((e): e is string => !!e)
    if (emojis.length > 0) reactions[target] = emojis
  }
  return { shown, reactions }
}

/** Collegamento alla mappa per una posizione ricevuta, o null senza coordinate valide. */
export function mapsUrl(latitude: unknown, longitude: unknown): string | null {
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}
