import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { moveFromGhl } from '@/app/lib/whatsappCloud/campaignRecipients'
import { createCampaign } from '@/app/lib/whatsappCloud/campaigns'
import { deny, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Sposta i contatti in coda di una campagna GHL in pausa in una nuova campagna diretta in bozza (AC28). In una sola
 * transazione i contatti diventano destinatari della nuova e "spostati" nella vecchia: nessun motore li invia due volte.
 *
 * POST { ghlCampaignId, name, connectionId, consent: true } -> { campaign, added, moved, invalid } (201)
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MOVE_ERRORS: Record<string, [number, string]> = {
  not_found: [404, 'Campagna GHL non trovata.'],
  not_paused: [409, 'Metti in pausa la campagna GHL prima di spostarne i contatti.'],
  target_not_found: [409, 'La nuova campagna non è più disponibile: riprova.'],
}

export async function POST(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const body = ((await request.json().catch(() => null)) ?? {}) as { ghlCampaignId?: unknown; name?: unknown; connectionId?: unknown; consent?: unknown }
  if (!isUuid(body.ghlCampaignId)) return deny(404, 'Campagna GHL non trovata.')
  if (body.consent !== true) return deny(400, 'Per spostare i contatti accetta la dichiarazione sul consenso.')

  const admin = supabaseAdmin()
  const created = await createCampaign(admin, userId, { name: body.name, connectionId: body.connectionId, sourceCampaignId: body.ghlCampaignId })
  if (!created.ok) return deny(created.status, created.error)

  const moved = await moveFromGhl(admin, userId, body.ghlCampaignId, created.campaign)
  if (!moved.ok) {
    // La bozza appena creata e' vuota: si toglie, cosi' un rifiuto non lascia campagne orfane.
    const { error } = await admin.from('whatsapp_cloud_campaigns').delete().eq('id', created.campaign.id)
    if (error) throw new Error(`Cannot remove WhatsApp campaign draft: ${error.message}`)
    const [status, message] = MOVE_ERRORS[moved.error] ?? [500, 'Spostamento non riuscito.']
    return deny(status, message)
  }
  return NextResponse.json({ campaign: created.campaign, added: moved.added, moved: moved.moved, invalid: moved.invalid }, { status: 201 })
}
