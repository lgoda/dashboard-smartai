import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { decodeCursor, encodeCursor, lastInboundAt, listMessages } from '@/app/lib/whatsappCloud/messages'
import { deny, isUuid, ownsConnection, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'
import { sendMessage } from '@/app/lib/whatsappCloud/send'
import { windowRemainingMs } from '@/app/lib/whatsappCloud/window'

/**
 * Registro attivita' di un numero (GET) e invio di un messaggio singolo (POST). Solo sui numeri dell'utente.
 *
 * GET  ?connectionId=<id>&before=<cursore>            -> { messages, nextBefore } (cursore opaco: ora|id)
 * GET  ?connectionId=<id>&contactId=<id>&window=1      -> { windowRemainingMs }
 * POST { connectionId, contactId? | phone?, text? | template?: { id | name+language, variables? },
 *        media?: { path, caption?, fileName? }, idempotencyKey?, confirmExcluded?, test? }
 *                                                       -> { message, replay } | { error, code, message? }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** Un invio con template legge il template e poi invia: due chiamate a Meta da 10 secondi al massimo. */
export const maxDuration = 60

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const params = request.nextUrl.searchParams
  const connectionId = params.get('connectionId') ?? ''
  const admin = supabaseAdmin()
  if (!connectionId || !(await ownsConnection(admin, userId, connectionId))) return deny(404, 'Numero non trovato.')

  const contactId = params.get('contactId')
  if (contactId && params.get('window')) {
    if (!isUuid(contactId)) return deny(404, 'Contatto non trovato.')
    return NextResponse.json({ windowRemainingMs: windowRemainingMs(await lastInboundAt(admin, connectionId, contactId)) })
  }
  const before = params.get('before')
  const cursor = before ? decodeCursor(before) : null
  if (before && !cursor) return deny(400, 'Pagina non valida.')
  const messages = await listMessages(admin, userId, connectionId, cursor)
  const last = messages[messages.length - 1] as { occurred_at: string; id: string } | undefined
  return NextResponse.json({ messages, nextBefore: messages.length === 50 && last ? encodeCursor(last) : null })
}

type SendBody = {
  connectionId?: unknown
  contactId?: unknown
  phone?: unknown
  text?: unknown
  template?: { id?: unknown; name?: unknown; language?: unknown; variables?: unknown } | null
  idempotencyKey?: unknown
  confirmExcluded?: unknown
  test?: unknown
  media?: { path?: unknown; caption?: unknown; fileName?: unknown } | null
}

const str = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

export async function POST(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const body = ((await request.json().catch(() => null)) ?? {}) as SendBody
  const connectionId = str(body.connectionId)
  if (!connectionId) return deny(400, 'Numero mancante.')
  if (!isUuid(connectionId)) return deny(404, 'Numero non trovato.')
  const contactId = str(body.contactId)
  if (contactId && !isUuid(contactId)) return deny(404, 'Contatto non trovato.')

  const templateId = body.template ? str(body.template.id) : null
  if (templateId && !isUuid(templateId)) return deny(404, 'Template non trovato.')
  const template = body.template && (templateId || (str(body.template.name) && str(body.template.language)))
    ? {
        id: templateId,
        name: str(body.template.name),
        language: str(body.template.language),
        variables: (Array.isArray(body.template.variables) || (body.template.variables && typeof body.template.variables === 'object')
          ? body.template.variables
          : []) as Record<string, string> | string[],
      }
    : null
  const mediaPath = body.media ? str(body.media.path) : null
  const media = mediaPath
    ? { path: mediaPath, caption: typeof body.media?.caption === 'string' ? body.media.caption : null, fileName: str(body.media?.fileName) }
    : null
  if (!template && !media && typeof body.text !== 'string') return deny(400, 'Scrivere un messaggio o scegliere un template.')

  const outcome = await sendMessage(supabaseAdmin(), {
    userId,
    connectionId,
    contactId,
    phone: str(body.phone),
    text: typeof body.text === 'string' ? body.text : null,
    template,
    media: template ? null : media,
    origin: body.test === true ? 'test' : 'dashboard',
    idempotencyKey: str(body.idempotencyKey),
    createdBy: userId,
    confirmExcluded: body.confirmExcluded === true,
  })
  if (!outcome.ok) return NextResponse.json({ error: outcome.error, code: outcome.code, message: outcome.message ?? null }, { status: outcome.status })
  return NextResponse.json({ message: outcome.message, replay: outcome.replay })
}
