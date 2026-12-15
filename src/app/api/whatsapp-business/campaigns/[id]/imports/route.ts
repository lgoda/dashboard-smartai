import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { importRecipients, type ImportMapping } from '@/app/lib/whatsappCloud/campaignRecipients'
import { loadCampaign } from '@/app/lib/whatsappCloud/campaigns'
import { deny, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Import di contatti in una campagna diretta. Il file si legge nel browser: qui arrivano le righe con le sole colonne
 * scelte. `dryRun` restituisce il riepilogo senza inserire; l'import vero richiede il consenso (AC2, AC3, AC20).
 *
 * POST { fileName, rows: object[], mapping: { phone, fullName?, firstName?, lastName?, extra? }, consent, dryRun }
 *   -> { summary }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Params = { params: Promise<{ id: string }> }
type Body = { fileName?: unknown; rows?: unknown; mapping?: unknown; consent?: unknown; dryRun?: unknown }

const isRow = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

export async function POST(request: NextRequest, { params }: Params) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const admin = supabaseAdmin()
  const { id } = await params
  const campaign = isUuid(id) ? await loadCampaign(admin, userId, id) : null
  if (!campaign) return deny(404, 'Campagna non trovata.')

  const body = ((await request.json().catch(() => null)) ?? {}) as Body
  if (!Array.isArray(body.rows) || !body.rows.every(isRow)) return deny(400, 'Righe del file non valide.')
  if (!isRow(body.mapping) || typeof body.mapping.phone !== 'string') return deny(400, 'Indica la colonna del telefono.')

  const outcome = await importRecipients(admin, campaign, userId, {
    fileName: typeof body.fileName === 'string' ? body.fileName : 'file',
    rows: body.rows,
    mapping: body.mapping as ImportMapping,
    consent: body.consent === true,
    dryRun: body.dryRun !== false,
  })
  return outcome.ok ? NextResponse.json({ summary: outcome.summary }) : deny(outcome.status, outcome.error)
}
