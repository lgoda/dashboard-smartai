import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { cronAuthorized } from '@/app/lib/whatsappCloud/routeAuth'
import { runTick } from '@/app/lib/whatsappCloud/tick'

/**
 * Giro dell'orologio di sistema (ogni minuto): eventi da rielaborare, media, invii fermi, controllo periodico,
 * pulizia giornaliera. Solo con `Authorization: Bearer <CRON_SECRET>`; la stessa intestazione di Vercel Cron.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handle(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const results = await runTick(supabaseAdmin())
  return NextResponse.json({ ok: results.every((r) => r.ok), results })
}

export const GET = handle
export const POST = handle
