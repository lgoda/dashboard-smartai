import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { changedMessages } from '@/app/lib/whatsappCloud/conversationMessages'
import { changedConversations, unreadTotal } from '@/app/lib/whatsappCloud/conversations'
import { deny, isUuid, ownsConnection, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Aggiornamento della casella, chiamato ogni pochi secondi: conversazioni del numero cambiate dal cursore e, se una
 * e' aperta, i suoi messaggi cambiati dal suo cursore. I cursori sono opachi per il browser (ore del server).
 *
 * GET ?connectionId&since&contactId?&messagesSince? -> { conversations, cursor, messages, messagesCursor, unread }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const validTime = (value: string | null): value is string => !!value && !Number.isNaN(Date.parse(value))

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const admin = supabaseAdmin()
  const params = request.nextUrl.searchParams
  const connectionId = params.get('connectionId') ?? ''
  if (!(await ownsConnection(admin, userId, connectionId))) return deny(404, 'Numero non trovato.')
  const since = params.get('since')
  if (!validTime(since)) return deny(400, 'Cursore non valido.')
  const contactId = params.get('contactId')
  const messagesSince = params.get('messagesSince')
  if (contactId && (!isUuid(contactId) || !validTime(messagesSince))) return deny(400, 'Cursore non valido.')

  const [conversations, messages, unread] = await Promise.all([
    changedConversations(admin, userId, connectionId, since),
    contactId ? changedMessages(admin, userId, connectionId, contactId, messagesSince as string) : null,
    unreadTotal(admin, userId),
  ])
  return NextResponse.json({
    conversations: conversations.rows,
    cursor: conversations.cursor,
    messages: messages?.rows ?? [],
    messagesCursor: messages?.cursor ?? null,
    unread,
  })
}
