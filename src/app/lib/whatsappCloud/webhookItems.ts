/**
 * Scompone il corpo di un webhook di Meta in elementi indipendenti: un messaggio, uno stato, un messaggio scritto
 * dal telefono, un blocco di cronologia. Ogni elemento ha una chiave deterministica, cosi' lo stesso evento
 * rimandato da Meta non entra due volte. Puro: nessun accesso a rete o database.
 */

import { createHash } from 'node:crypto'

export type ItemKind = 'message' | 'status' | 'echo' | 'history' | 'history_error'

export type WebhookItem = {
  wabaId: string
  phoneNumberId: string | null
  kind: ItemKind
  dedupeKey: string
  payload: Record<string, unknown>
}

type Obj = Record<string, unknown>

const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): Obj[] => (Array.isArray(value) ? value.filter(isObj) : [])
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32)

function messagesItems(base: Omit<WebhookItem, 'kind' | 'dedupeKey' | 'payload'>, value: Obj, time: number | null): WebhookItem[] {
  const contacts = list(value.contacts)
  const phone = base.phoneNumberId ?? base.wabaId
  const messages = list(value.messages).map((message) => ({
    ...base,
    kind: 'message' as const,
    dedupeKey: `msg:${phone}:${typeof message.id === 'string' ? message.id : hash(message)}`,
    payload: { message, contacts, time },
  }))
  const statuses = list(value.statuses).map((status) => ({
    ...base,
    kind: 'status' as const,
    dedupeKey: `st:${phone}:${String(status.id)}:${String(status.status)}:${hash(status.errors ?? null).slice(0, 8)}`,
    payload: { status, contacts, time },
  }))
  return [...messages, ...statuses]
}

function echoItems(base: Omit<WebhookItem, 'kind' | 'dedupeKey' | 'payload'>, value: Obj, time: number | null): WebhookItem[] {
  const contacts = list(value.contacts)
  const phone = base.phoneNumberId ?? base.wabaId
  return list(value.message_echoes).map((echo) => ({
    ...base,
    kind: 'echo' as const,
    dedupeKey: `echo:${phone}:${typeof echo.id === 'string' ? echo.id : hash(echo)}`,
    payload: { echo, contacts, time },
  }))
}

/** Un elemento per conversazione della cronologia; gli errori (per esempio cronologia rifiutata) a parte. */
function historyItems(base: Omit<WebhookItem, 'kind' | 'dedupeKey' | 'payload'>, value: Obj): WebhookItem[] {
  const phone = base.phoneNumberId ?? base.wabaId
  return list(value.history).flatMap((chunk): WebhookItem[] => {
    const errors = list(chunk.errors)
    if (errors.length > 0) {
      return [{ ...base, kind: 'history_error' as const, dedupeKey: `histerr:${phone}:${hash(errors)}`, payload: { errors } }]
    }
    const metadata = isObj(chunk.metadata) ? chunk.metadata : {}
    const threads = list(chunk.threads)
    if (threads.length === 0 && Number(metadata.progress) === 100) {
      // Ultimo blocco vuoto: porta solo il segnale di cronologia completa.
      return [{ ...base, kind: 'history' as const, dedupeKey: `hist:${phone}:done:${hash(metadata)}`, payload: { thread: null, metadata } }]
    }
    return threads.map((thread) => ({
      ...base,
      kind: 'history' as const,
      dedupeKey: `hist:${phone}:${hash(thread)}`,
      payload: { thread, metadata },
    }))
  })
}

/**
 * Gli elementi da registrare. I campi che la dashboard non usa (per esempio la sincronizzazione della rubrica,
 * o i media della cronologia che arrivano a parte) restano fuori.
 */
export function webhookItems(body: unknown): WebhookItem[] {
  if (!isObj(body) || body.object !== 'whatsapp_business_account') return []
  return list(body.entry).flatMap((entry) => {
    if (typeof entry.id !== 'string') return []
    const time = typeof entry.time === 'number' ? entry.time : null
    return list(entry.changes).flatMap((change) => {
      const value = isObj(change.value) ? change.value : null
      if (!value || typeof change.field !== 'string') return []
      const metadata = isObj(value.metadata) ? value.metadata : {}
      const base = {
        wabaId: entry.id as string,
        phoneNumberId: typeof metadata.phone_number_id === 'string' ? metadata.phone_number_id : null,
      }
      if (change.field === 'messages') return messagesItems(base, value, time)
      if (change.field === 'smb_message_echoes') return echoItems(base, value, time)
      if (change.field === 'history' && Array.isArray(value.history)) return historyItems(base, value)
      return []
    })
  })
}
