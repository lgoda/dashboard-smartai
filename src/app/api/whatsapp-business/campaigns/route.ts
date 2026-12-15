import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { activeConnections } from '@/app/lib/whatsappCloud/campaignViews'
import { createCampaign, listCampaigns } from '@/app/lib/whatsappCloud/campaigns'
import { deny, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Le campagne WhatsApp dirette dell'utente. Senza numeri collegati l'elenco e' vuoto.
 *
 * GET                          -> { campaigns: [{ campaign, stats, number }], connections: [{ id, label, name }] }
 * POST { name, connectionId }  -> { campaign } (201), in bozza
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const admin = supabaseAdmin()
  const [campaigns, connections] = await Promise.all([listCampaigns(admin, userId), activeConnections(admin, userId)])
  return NextResponse.json({ campaigns, connections })
}

export async function POST(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const body = ((await request.json().catch(() => null)) ?? {}) as { name?: unknown; connectionId?: unknown }
  const outcome = await createCampaign(supabaseAdmin(), userId, { name: body.name, connectionId: body.connectionId })
  return outcome.ok ? NextResponse.json({ campaign: outcome.campaign }, { status: 201 }) : deny(outcome.status, outcome.error)
}
