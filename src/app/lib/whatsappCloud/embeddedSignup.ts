/**
 * L'esito dell'Embedded Signup come arriva nel browser: un `message` della
 * finestra di Meta. Puro, portato da zenith-book.
 */

export type SignupFinish = { phoneNumberId: string; wabaId: string; businessId: string | null }

export type SignupMessage =
  | ({ kind: 'finish' } & SignupFinish)
  | { kind: 'cancel'; step: string | null }
  | { kind: 'error'; message: string }

/** Il corpo di POST /api/whatsapp-business con action=complete. */
export type SignupResult = SignupFinish & { code: string }

/** v5 dice FINISH; v4 con la coesistenza uno dei nomi lunghi. */
const FINISH_EVENTS = new Set(['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', 'FINISH_ONLY_WABA'])

/** Solo https e solo facebook.com o un suo sottodominio. */
function fromFacebook(origin: string): boolean {
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && (url.hostname === 'facebook.com' || url.hostname.endsWith('.facebook.com'))
  } catch {
    return false
  }
}

function asObject(data: unknown): Record<string, unknown> | null {
  if (typeof data === 'string') {
    try {
      return asObject(JSON.parse(data))
    } catch {
      return null
    }
  }
  return data !== null && typeof data === 'object' ? (data as Record<string, unknown>) : null
}

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

/** Nome dell'evento e campi ricevuti, per diagnosticare un messaggio non riconosciuto. Solo nomi, nessun valore. */
export function describeSignupMessage(origin: string, data: unknown): string | null {
  if (!fromFacebook(origin)) return null
  const message = asObject(data)
  if (message?.type !== 'WA_EMBEDDED_SIGNUP') return null
  return `${String(message.event)} [${Object.keys(asObject(message.data) ?? {}).join(', ')}]`
}

export function readSignupMessage(origin: string, data: unknown): SignupMessage | null {
  if (!fromFacebook(origin)) return null
  const message = asObject(data)
  if (message?.type !== 'WA_EMBEDDED_SIGNUP') return null
  const details = asObject(message.data) ?? {}

  if (typeof message.event === 'string' && FINISH_EVENTS.has(message.event)) {
    const accounts = Array.isArray(details.messaging_account_ids) ? details.messaging_account_ids : []
    const phoneNumberId = text(details.phone_number_id)
    const wabaId = text(accounts[0]) ?? text(details.waba_id)
    if (!phoneNumberId || !wabaId) return null
    return { kind: 'finish', phoneNumberId, wabaId, businessId: text(details.business_id) }
  }
  if (message.event === 'CANCEL') return { kind: 'cancel', step: text(details.current_step) }
  if (message.event === 'ERROR') return { kind: 'error', message: text(details.error_message) ?? '' }
  return null
}
