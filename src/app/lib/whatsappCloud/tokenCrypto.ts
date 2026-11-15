import crypto from 'crypto'

/**
 * Cifratura del token di Meta prima di salvarlo (AES-256-GCM).
 * Chiave: WHATSAPP_TOKEN_ENC_KEY, 32 byte in base64 (`openssl rand -base64 32`).
 * Formato salvato: `v1.<iv>.<tag>.<ciphertext>` in base64url.
 */

function key(): Buffer {
  const raw = process.env.WHATSAPP_TOKEN_ENC_KEY
  if (!raw) throw new Error('WHATSAPP_TOKEN_ENC_KEY mancante')
  const buf = Buffer.from(raw, 'base64')
  if (buf.length !== 32) throw new Error('WHATSAPP_TOKEN_ENC_KEY deve essere di 32 byte (base64)')
  return buf
}

export function encryptToken(plain: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return ['v1', iv, tag, data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.')
}

export function decryptToken(stored: string): string {
  const [version, iv, tag, data] = stored.split('.')
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Token cifrato non valido')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
}
