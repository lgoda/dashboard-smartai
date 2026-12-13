import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { deny, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Avvisi WhatsApp del cliente.
 *
 * GET  ?countOnly=1                    -> { unread }
 * GET                                  -> { alerts, unread }
 * POST { action: 'read', ids? }        -> segna letti quelli indicati, o tutti
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function unreadCount(userId: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from('whatsapp_cloud_alerts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
    .is('resolved_at', null)
  if (error) throw new Error(`Cannot count WhatsApp alerts: ${error.message}`)
  return count ?? 0
}

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const unread = await unreadCount(userId)
  if (request.nextUrl.searchParams.get('countOnly')) return NextResponse.json({ unread })
  const { data, error } = await supabaseAdmin()
    .from('whatsapp_cloud_alerts')
    .select('id, connection_id, kind, severity, message, created_at, read_at, resolved_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw new Error(`Cannot list WhatsApp alerts: ${error.message}`)
  return NextResponse.json({ alerts: data ?? [], unread })
}

export async function POST(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const body = ((await request.json().catch(() => null)) ?? {}) as { action?: unknown; ids?: unknown }
  if (body.action !== 'read') return deny(400, 'Azione non valida.')
  let query = supabaseAdmin().from('whatsapp_cloud_alerts').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null)
  if (Array.isArray(body.ids)) query = query.in('id', body.ids.filter(isUuid))
  const { error } = await query
  if (error) throw new Error(`Cannot mark WhatsApp alerts: ${error.message}`)
  return NextResponse.json({ ok: true })
}
