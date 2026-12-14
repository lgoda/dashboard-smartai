import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { studioAccess } from '@/app/lib/whatsappCloud/templateAccess'
import { emptyContent, parseContent } from '@/app/lib/whatsappCloud/templateContent'
import { createDraft, listTemplates } from '@/app/lib/whatsappCloud/templates'
import { findStarter } from '@/app/lib/whatsappCloud/templateStarters'
import { syncAccount } from '@/app/lib/whatsappCloud/templateSync'

/**
 * Studio dei template di un numero collegato: elenco dell'account WhatsApp, nuova bozza, "Aggiorna ora".
 *
 * GET  ?connectionId=<id>                                         -> { templates, account, connection }
 * POST { connectionId, action: 'create', title?, content?, starter? } -> { template }
 * POST { connectionId, action: 'sync' }                           -> { templates, account, connection, synced, error? }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** "Aggiorna ora" legge l'elenco di Meta a pagine e toglie le versioni sostituite. */
export const maxDuration = 60

const connectionView = (c: { id: string; waba_id: string; status: string; display_phone_number: string | null }) => ({
  id: c.id,
  wabaId: c.waba_id,
  status: c.status,
  phone: c.display_phone_number,
})

export async function GET(request: NextRequest) {
  const admin = supabaseAdmin()
  const access = await studioAccess(request, admin, request.nextUrl.searchParams.get('connectionId'))
  if ('error' in access) return access.error
  const list = await listTemplates(admin, access.connection.waba_id)
  return NextResponse.json({ ...list, connection: connectionView(access.connection) })
}

type Body = { connectionId?: unknown; action?: unknown; title?: unknown; content?: unknown; starter?: unknown }

export async function POST(request: NextRequest) {
  const admin = supabaseAdmin()
  const body = ((await request.json().catch(() => null)) ?? {}) as Body
  const access = await studioAccess(request, admin, body.connectionId)
  if ('error' in access) return access.error
  const wabaId = access.connection.waba_id

  if (body.action === 'sync') {
    if (access.connection.status !== 'active') {
      return NextResponse.json({ error: 'Il numero non è attivo: non si può aggiornare da Meta.' }, { status: 409 })
    }
    const outcome = await syncAccount(admin, wabaId)
    const list = await listTemplates(admin, wabaId)
    return NextResponse.json({ ...list, connection: connectionView(access.connection), synced: outcome.ok, error: outcome.ok ? null : outcome.reason })
  }

  if (body.action === 'create') {
    const starter = typeof body.starter === 'string' ? findStarter(body.starter) : null
    if (body.starter && !starter) return NextResponse.json({ error: 'Modello di partenza non trovato.' }, { status: 404 })
    const content = starter?.content ?? (body.content ? parseContent(body.content) : emptyContent())
    const title = starter?.title ?? (typeof body.title === 'string' ? body.title : '')
    const template = await createDraft(admin, wabaId, access.userId, title, content)
    return NextResponse.json({ template }, { status: 201 })
  }

  return NextResponse.json({ error: 'Azione non valida.' }, { status: 400 })
}
