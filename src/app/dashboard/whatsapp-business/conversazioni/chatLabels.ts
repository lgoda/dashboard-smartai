/** Etichette italiane della casella: anteprima, provenienza, giorni e ore (ora di Roma). */

import { typeLabel } from '../messageLabels'
import type { ChatMedia, ChatMessage, ConversationItem } from './inboxTypes'

const TZ = 'Europe/Rome'
const time = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const shortDay = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' })
const longDay = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export const formatTime = (iso: string) => time.format(new Date(iso))

/** Il giorno di Roma come chiave ordinabile, per i separatori tra un giorno e l'altro. */
export const romeDay = (iso: string) => dayKey.format(new Date(iso))

function relativeDay(iso: string): 'oggi' | 'ieri' | null {
  const day = romeDay(iso)
  if (day === romeDay(new Date().toISOString())) return 'oggi'
  if (day === romeDay(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())) return 'ieri'
  return null
}

/** Nell'elenco: l'ora se oggi, "ieri", altrimenti la data breve. */
export function listTime(iso: string) {
  const relative = relativeDay(iso)
  if (relative === 'oggi') return formatTime(iso)
  if (relative === 'ieri') return 'Ieri'
  return shortDay.format(new Date(iso))
}

/** Separatore nella conversazione: "Oggi", "Ieri" o la data per esteso. */
export function dayLabel(iso: string) {
  const relative = relativeDay(iso)
  if (relative === 'oggi') return 'Oggi'
  if (relative === 'ieri') return 'Ieri'
  const text = longDay.format(new Date(iso))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Anteprima dell'ultimo messaggio: "Tu: " per quelli in uscita, il tipo se non c'e' testo. */
export function previewText(item: ConversationItem) {
  if (!item.last_type) return ''
  if (item.last_deleted_at) return 'Messaggio eliminato'
  const prefix = item.last_direction === 'out' ? (item.last_origin === 'phone' ? 'Dal telefono: ' : 'Tu: ') : ''
  const typed = item.last_type !== 'text' ? typeLabel(item.last_type) : ''
  const body = item.last_body?.replace(/\s+/g, ' ').trim() ?? ''
  if (item.last_type === 'reaction') return `${prefix}Reazione ${body}`.trim()
  return `${prefix}${typed && body ? `${typed}: ${body}` : typed || body}`
}

export const contactLabel = (c: { display_name: string | null; profile_name: string | null; phone_e164: string | null; wa_user_id: string | null }) =>
  c.display_name || c.profile_name || c.phone_e164 || c.wa_user_id || 'Contatto'

/** Chi ha scritto un messaggio in uscita. Quelli del contatto non hanno etichetta. */
export function senderLabel(m: ChatMessage): string | null {
  if (m.is_history) return 'Cronologia'
  if (m.direction === 'in') return null
  switch (m.origin) {
    case 'phone': return 'Dal telefono'
    case 'campaign': return 'Campagna'
    case 'ai': return 'Assistente IA'
    case 'system': return 'Messaggio automatico'
    case 'test': return 'Prova'
    default: return 'Dalla dashboard'
  }
}

export const mediaOf = (m: ChatMessage): ChatMedia | null => (Array.isArray(m.media) ? m.media[0] ?? null : m.media)

/** Ordine della conversazione: ora data da Meta, poi id. */
export function byTime(a: ChatMessage, b: ChatMessage) {
  return a.occurred_at === b.occurred_at ? (a.id < b.id ? -1 : 1) : a.occurred_at < b.occurred_at ? -1 : 1
}

/** Ordine dell'elenco: ultimo messaggio piu' recente prima. */
export function byLastMessage(a: ConversationItem, b: ConversationItem) {
  return a.last_message_at === b.last_message_at ? (a.id < b.id ? 1 : -1) : a.last_message_at < b.last_message_at ? 1 : -1
}
