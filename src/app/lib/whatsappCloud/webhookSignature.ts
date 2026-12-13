/**
 * Verifica di cio' che arriva da Meta sul webhook: firma del corpo grezzo e token della stretta di mano.
 * Portato da zenith-book. Puro: nessun accesso a rete o database.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

/** `X-Hub-Signature-256: sha256=<hex>`, HMAC-SHA256 dei byte ricevuti col segreto dell'app. */
export function verifySignature(rawBody: Buffer, header: string | null, appSecret: string): boolean {
  const received = header?.startsWith('sha256=') ? header.slice('sha256='.length) : null
  if (!received || !/^[0-9a-f]{64}$/i.test(received)) return false
  const expected = createHmac('sha256', appSecret).update(rawBody).digest()
  return timingSafeEqual(expected, Buffer.from(received, 'hex'))
}

/** Il token della verifica dell'indirizzo, confrontato in tempo costante. */
export function verifyToken(received: string | null, expected: string): boolean {
  if (!received) return false
  const left = Buffer.from(received)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}
