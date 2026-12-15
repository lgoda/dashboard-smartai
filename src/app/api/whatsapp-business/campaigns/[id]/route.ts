import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { campaignDetail } from '@/app/lib/whatsappCloud/campaignViews'
import {
  deleteCampaign,
  launchCampaign,
  loadCampaign,
  pauseCampaign,
  reopenCampaign,
  updateCampaign,
  type CampaignRow,
  type Failure,
} from '@/app/lib/whatsappCloud/campaigns'
import { deny, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Una campagna diretta dell'utente. La campagna di un altro utente risponde come inesistente (AC40).
 *
 * GET    ?page=<n>&status=<stato|replied|opted_out>  -> dettaglio (campagna, conteggi, prontezza, template, esiti, nota)
 * PATCH  { name?, connectionId?, templateId?, variableMap?, sendDays?, windowStart?, windowEnd?, timezone?,
 *          dailyLimit?, intervalMinSeconds?, intervalMaxSeconds?, startAt?, endAt? } -> { campaign }
 * POST   { action: 'launch' | 'resume', confirmed: string[] }   -> { campaign, readiness } | 409 { code, readiness }
 * POST   { action: 'pause' | 'delete' }                         -> { campaign } | { ok }
 * POST   { action: 'reopen', endAt }                            -> { campaign }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

const failure = (outcome: Failure) =>
  NextResponse.json({ error: outcome.error, code: outcome.code ?? null, readiness: outcome.readiness ?? null }, { status: outcome.status })

async function ownCampaign(request: NextRequest, params: Params['params']): Promise<{ userId: string; campaign: CampaignRow } | { error: NextResponse }> {
  const userId = await sessionUserId(request)
  if (!userId) return { error: deny(401, 'Sessione non valida.') }
  const { id } = await params
  const campaign = isUuid(id) ? await loadCampaign(supabaseAdmin(), userId, id) : null
  return campaign ? { userId, campaign } : { error: deny(404, 'Campagna non trovata.') }
}

export async function GET(request: NextRequest, { params }: Params) {
  const own = await ownCampaign(request, params)
  if ('error' in own) return own.error
  const page = Math.max(0, Math.floor(Number(request.nextUrl.searchParams.get('page') ?? 0)) || 0)
  const status = request.nextUrl.searchParams.get('status') || null
  return NextResponse.json(await campaignDetail(supabaseAdmin(), own.campaign, { page, status }))
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const own = await ownCampaign(request, params)
  if ('error' in own) return own.error
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const outcome = await updateCampaign(supabaseAdmin(), own.campaign, body)
  return outcome.ok ? NextResponse.json({ campaign: outcome.campaign }) : failure(outcome)
}

export async function POST(request: NextRequest, { params }: Params) {
  const own = await ownCampaign(request, params)
  if ('error' in own) return own.error
  const admin = supabaseAdmin()
  const body = ((await request.json().catch(() => null)) ?? {}) as { action?: unknown; confirmed?: unknown; endAt?: unknown }

  switch (body.action) {
    case 'launch':
    case 'resume': {
      const outcome = await launchCampaign(admin, own.campaign, own.userId, body.confirmed)
      return outcome.ok ? NextResponse.json({ campaign: outcome.campaign, readiness: outcome.readiness }) : failure(outcome)
    }
    case 'pause': {
      const outcome = await pauseCampaign(admin, own.campaign)
      return outcome.ok ? NextResponse.json({ campaign: outcome.campaign }) : failure(outcome)
    }
    case 'delete': {
      const outcome = await deleteCampaign(admin, own.campaign)
      return outcome.ok ? NextResponse.json({ ok: true }) : failure(outcome)
    }
    case 'reopen': {
      const outcome = await reopenCampaign(admin, own.campaign, body.endAt)
      return outcome.ok ? NextResponse.json({ campaign: outcome.campaign }) : failure(outcome)
    }
    default:
      return deny(400, 'Azione non valida.')
  }
}
