/**
 * Dal messaggio di Meta (in arrivo, eco dal telefono o cronologia) a cio' che si archivia: tipo, testo leggibile,
 * dettagli, media da scaricare. Puro: nessun accesso a rete o database.
 */

type Obj = Record<string, unknown>

export const MEDIA_TYPES = ['image', 'audio', 'video', 'document', 'sticker'] as const

export type MediaRef = { mediaId: string; mimeType: string | null; fileName: string | null; sha256: string | null }

export type MessageContent = {
  type: string
  body: string | null
  details: Obj
  media: MediaRef | null
}

const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

function mediaRef(part: Obj): MediaRef | null {
  const mediaId = str(part.id)
  if (!mediaId) return null
  return { mediaId, mimeType: str(part.mime_type), fileName: str(part.filename), sha256: str(part.sha256) }
}

export function describeMessage(message: Obj): MessageContent {
  const type = str(message.type) ?? 'unsupported'
  const part = isObj(message[type]) ? (message[type] as Obj) : {}
  const details: Obj = {}
  if (isObj(message.context)) details.context = message.context

  if (type === 'text') return { type, body: str(part.body), details, media: null }
  if ((MEDIA_TYPES as readonly string[]).includes(type)) {
    return { type, body: str(part.caption), details: { ...details, fileName: str(part.filename), mimeType: str(part.mime_type) }, media: mediaRef(part) }
  }
  if (type === 'button') return { type, body: str(part.text), details: { ...details, payload: str(part.payload) }, media: null }
  if (type === 'interactive') {
    const reply = (isObj(part.button_reply) && part.button_reply) || (isObj(part.list_reply) && part.list_reply) || {}
    return { type, body: str((reply as Obj).title), details: { ...details, replyId: str((reply as Obj).id) }, media: null }
  }
  if (type === 'reaction') return { type, body: str(part.emoji), details: { ...details, messageId: str(part.message_id) }, media: null }
  if (type === 'location') {
    const label = [str(part.name), str(part.address)].filter(Boolean).join(', ')
    return { type, body: label || null, details: { ...details, latitude: part.latitude, longitude: part.longitude }, media: null }
  }
  if (type === 'contacts') {
    const names = (Array.isArray(message.contacts) ? message.contacts : [])
      .map((contact) => (isObj(contact) && isObj(contact.name) ? str(contact.name.formatted_name) : null))
      .filter(Boolean)
    return { type, body: names.join(', ') || null, details: { ...details, contacts: message.contacts }, media: null }
  }
  if (type === 'media_placeholder') return { type, body: null, details: { ...details, placeholder: true }, media: null }
  if (type === 'unsupported') {
    const declared = isObj(message.unsupported) ? str(message.unsupported.type) : null
    return { type, body: null, details: { ...details, declaredType: declared, errors: message.errors ?? null }, media: null }
  }
  return { type, body: null, details: { ...details, raw: part }, media: null }
}

/** L'ora di Meta (secondi in stringa), altrimenti quella di riserva. */
export function metaTime(seconds: unknown, fallback: number | null = null): string {
  const value = Number(seconds)
  if (Number.isFinite(value) && value > 0) return new Date(value * 1000).toISOString()
  if (fallback) return new Date(fallback * 1000).toISOString()
  return new Date().toISOString()
}

/** Modifica o eliminazione di un messaggio gia' inviato (`edit` e `revoke`). */
export function editOrRevoke(message: Obj): { kind: 'edit' | 'revoke'; originalId: string; content: MessageContent | null } | null {
  const type = str(message.type)
  if (type !== 'edit' && type !== 'revoke') return null
  const part = isObj(message[type]) ? (message[type] as Obj) : {}
  const originalId = str(part.original_message_id)
  if (!originalId) return null
  const edited = type === 'edit' && isObj(part.message) ? describeMessage(part.message) : null
  return { kind: type, originalId, content: edited }
}
