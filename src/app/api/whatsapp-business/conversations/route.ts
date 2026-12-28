import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { getContact, upsertContact } from '@/app/lib/whatsappCloud/contacts'
import { deleteConversation } from '@/app/lib/whatsappCloud/conversationMessages'
import { freeFormUsage, isConversationFilter, type ConversationFilter, listConversations, LIST_PAGE, markRead, markUnread, unreadTotal } from '@/app/lib/whatsappCloud/conversations'
import { decodeCursor, encodeCursor } from '@/app/lib/whatsappCloud/messages'
import { createUploadSlot } from '@/app/lib/whatsappCloud/outgoingMedia'
import { toE164 } from '@/app/lib/whatsappCloud/phone'
import { deny, isUuid, ownsConnection, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'
import { loadConnection } from '@/app/lib/whatsappCloud/serverConnection'

/**
 * Casella delle conversazioni di un numero dell'utente.
 *
 * GET  ?countOnly=1                                       -> { unread } (tutti i numeri)
 * GET  ?connectionId&filter?&campaignId?&replied?&q?&before?
 *                                                         -> { conversations, nextBefore, cursor, campaign, freeForm }
 * POST { action: 'read' | 'unread' | 'delete', connectionId, contactId }      -> { ok }
 * POST { action: 'start', connectionId, phone }                               -> { contact }
 * POST { action: 'upload', connectionId, mimeType, size }                     -> { path, token } (caricamento firmato)
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function ownedCampaign(userId: string, connectionId: string, campaignId: string) {
  const { data, error } = await supabaseAdmin()
    .from('whatsapp_cloud_campaigns')
    .select('id, name')
    .eq('id', campaignId)
    .eq('user_id', userId)
    .eq('connection_id', connectionId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp campaign: ${error.message}`)
  return data as { id: string; name: string } | null
}

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const admin = supabaseAdmin()
  const params = request.nextUrl.searchParams
  if (params.get('countOnly')) return NextResponse.json({ unread: await unreadTotal(admin, userId) })

  const connectionId = params.get('connectionId') ?? ''
  if (!(await ownsConnection(admin, userId, connectionId))) return deny(404, 'Numero non trovato.')
  const filter = params.get('filter')
  if (filter && !isConversationFilter(filter)) return deny(400, 'Filtro non valido.')
  const campaignId = params.get('campaignId')
  const campaign = campaignId ? (isUuid(campaignId) ? await ownedCampaign(userId, connectionId, campaignId) : null) : null
  if (campaignId && !campaign) return deny(404, 'Campagna non trovata.')
  const before = params.get('before')
  const cursor = before ? decodeCursor(before) : null
  if (before && !cursor) return deny(400, 'Pagina non valida.')

  const startedAt = new Date().toISOString()
  const [conversations, freeForm] = await Promise.all([
    listConversations(admin, userId, connectionId, {
      filter: (filter || null) as ConversationFilter | null,
      campaignId: campaign?.id ?? null,
      repliedOnly: params.get('replied') === '1',
      query: (params.get('q') ?? '').slice(0, 100),
      before: cursor,
    }),
    freeFormUsage(admin, connectionId),
  ])
  const last = conversations[conversations.length - 1]
  return NextResponse.json({
    conversations,
    nextBefore: conversations.length === LIST_PAGE && last ? encodeCursor({ occurred_at: last.last_message_at, id: last.id }) : null,
    cursor: startedAt,
    campaign,
    freeForm,
  })
}

type Body = { action?: unknown; connectionId?: unknown; contactId?: unknown; phone?: unknown; mimeType?: unknown; size?: unknown }

export async function POST(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const body = ((await request.json().catch(() => null)) ?? {}) as Body
  const admin = supabaseAdmin()
  const connectionId = typeof body.connectionId === 'string' ? body.connectionId : ''
  const connection = isUuid(connectionId) ? await loadConnection(admin, connectionId) : null
  if (!connection || connection.user_id !== userId) return deny(404, 'Numero non trovato.')

  if (body.action === 'upload') {
    const slot = await createUploadSlot(admin, userId, String(body.mimeType ?? ''), Number(body.size ?? 0))
    if ('error' in slot) return deny(400, slot.error as string)
    return NextResponse.json(slot)
  }

  if (body.action === 'start') {
    const phone = toE164(body.phone)
    if (!phone) return deny(400, 'Numero non valido: serve un cellulare con prefisso internazionale.')
    return NextResponse.json({ contact: await upsertContact(admin, userId, { phone }) })
  }

  const contactId = body.contactId
  if (!isUuid(contactId) || !(await getContact(admin, userId, contactId))) return deny(404, 'Contatto non trovato.')
  if (body.action === 'read') {
    await markRead(admin, connection, contactId)
    return NextResponse.json({ ok: true })
  }
  if (body.action === 'unread') {
    if (!(await markUnread(admin, userId, connectionId, contactId))) return deny(404, 'Conversazione non trovata.')
    return NextResponse.json({ ok: true })
  }
  if (body.action === 'delete') {
    await deleteConversation(admin, userId, connectionId, contactId)
    console.info(`[whatsapp-conversations] conversazione eliminata dalla dashboard (numero ${connectionId}, contatto ${contactId}, utente ${userId})`)
    return NextResponse.json({ ok: true })
  }
  return deny(400, 'Azione non valida.')
}
