import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { getContact } from '@/app/lib/whatsappCloud/contacts'
import { contactCampaigns, conversationMessages, MESSAGES_PAGE } from '@/app/lib/whatsappCloud/conversationMessages'
import { getConversation } from '@/app/lib/whatsappCloud/conversations'
import { isExcluded } from '@/app/lib/whatsappCloud/exclusions'
import { decodeCursor, encodeCursor } from '@/app/lib/whatsappCloud/messages'
import { deny, isUuid, ownsConnection, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Una conversazione: messaggi dal piu' recente a pagine e, alla prima pagina, contatto, stato della conversazione,
 * esclusione e campagne ricevute.
 *
 * GET ?connectionId&contactId&before? -> { messages, nextBefore, cursor, contact?, conversation?, excluded?, campaigns? }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const admin = supabaseAdmin()
  const params = request.nextUrl.searchParams
  const connectionId = params.get('connectionId') ?? ''
  if (!(await ownsConnection(admin, userId, connectionId))) return deny(404, 'Numero non trovato.')
  const contactId = params.get('contactId')
  const contact = isUuid(contactId) ? await getContact(admin, userId, contactId) : null
  if (!contact) return deny(404, 'Contatto non trovato.')
  const before = params.get('before')
  const cursor = before ? decodeCursor(before) : null
  if (before && !cursor) return deny(400, 'Pagina non valida.')

  const startedAt = new Date().toISOString()
  const messages = await conversationMessages(admin, userId, connectionId, contact.id, cursor)
  const last = messages[messages.length - 1]
  const page = { messages, nextBefore: messages.length === MESSAGES_PAGE && last ? encodeCursor(last) : null, cursor: startedAt }
  if (cursor) return NextResponse.json(page)

  const [conversation, excluded, campaigns] = await Promise.all([
    getConversation(admin, userId, connectionId, contact.id),
    isExcluded(admin, userId, { phone: contact.phone_e164, waUserId: contact.wa_user_id }),
    contactCampaigns(admin, userId, contact.id),
  ])
  return NextResponse.json({ ...page, contact, conversation, excluded, campaigns })
}
