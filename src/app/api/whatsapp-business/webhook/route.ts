import { NextResponse, after } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { readMetaEnv } from '@/app/lib/whatsappCloud/graph'
import { afterWebhook, recordItems } from '@/app/lib/whatsappCloud/ingest'
import { webhookItems } from '@/app/lib/whatsappCloud/webhookItems'
import { verifySignature, verifyToken } from '@/app/lib/whatsappCloud/webhookSignature'

/**
 * Ricezione degli eventi di Meta per i numeri collegati alla dashboard (indirizzo dedicato per account WhatsApp).
 * Ogni POST vale solo se firmato col segreto dell'app; l'evento si registra prima di rispondere 200 e si elabora
 * dopo la risposta. Nei log mai il corpo.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const reply = (status: number, result: string) => NextResponse.json({ ok: status < 400, result }, { status })

export async function GET(request: Request) {
  const env = readMetaEnv()
  if (!env) {
    console.error('[whatsapp-webhook] variabili di Meta mancanti: nessuna verifica accettata')
    return reply(500, 'not_configured')
  }
  const params = new URL(request.url).searchParams
  if (params.get('hub.mode') !== 'subscribe' || !verifyToken(params.get('hub.verify_token'), env.webhookVerifyToken)) {
    return reply(403, 'invalid_token')
  }
  return new Response(params.get('hub.challenge') ?? '', { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

export async function POST(request: Request) {
  const env = readMetaEnv()
  if (!env) {
    console.error('[whatsapp-webhook] variabili di Meta mancanti: nessun evento accettato')
    return reply(500, 'not_configured')
  }

  const raw = Buffer.from(await request.arrayBuffer())
  if (!verifySignature(raw, request.headers.get('x-hub-signature-256'), env.appSecret)) {
    console.warn(`[whatsapp-webhook] firma non valida (${raw.length} byte)`)
    return reply(401, 'invalid_signature')
  }

  let body: unknown
  try {
    body = JSON.parse(raw.toString('utf8'))
  } catch {
    console.warn('[whatsapp-webhook] corpo firmato ma non leggibile')
    return reply(400, 'invalid_body')
  }

  const admin = supabaseAdmin()
  let ids: number[]
  try {
    ids = await recordItems(admin, webhookItems(body))
  } catch (error) {
    console.error(`[whatsapp-webhook] registrazione non riuscita: ${(error as Error).message}`)
    return reply(500, 'not_recorded')
  }

  after(async () => {
    try {
      await afterWebhook(admin, ids)
    } catch (error) {
      console.error(`[whatsapp-webhook] elaborazione dopo la risposta non riuscita: ${(error as Error).message}`)
    }
  })
  return reply(200, 'received')
}
