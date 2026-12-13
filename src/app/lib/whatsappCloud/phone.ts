/**
 * Numeri al confine: tutto in E.164 (`+393331234567`). Puro: nessun accesso a rete o database.
 */

const E164 = /^\+[1-9]\d{7,14}$/

/** `wa_id` di Meta: cifre col prefisso internazionale, senza `+`. */
export function fromWaId(waId: unknown): string | null {
  if (typeof waId !== 'string' || !/^\d{8,15}$/.test(waId)) return null
  return `+${waId}`
}

/**
 * Un numero scritto dal cliente. Senza prefisso vale l'Italia. Un numero italiano deve essere un cellulare:
 * i fissi non usano WhatsApp e l'invio verrebbe rifiutato.
 */
export function toE164(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  let digits = trimmed.replace(/\D/g, '')
  if (!digits) return null
  if (trimmed.startsWith('+')) digits = digits.replace(/^0+/, '')
  else if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('3') && digits.length === 10) digits = `39${digits}`
  const e164 = `+${digits}`
  if (!E164.test(e164)) return null
  if (e164.startsWith('+39') && !/^\+393\d{8,9}$/.test(e164)) return null
  return e164
}

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}
