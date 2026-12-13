import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { checkClock } from '@/app/lib/whatsappCloud/clock'
import { cronAuthorized } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Battito, chiamato da un Vercel Cron giornaliero indipendente dall'orologio principale: se l'orologio e' fermo da
 * piu' di 30 minuti apre l'avviso di piattaforma.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await checkClock(supabaseAdmin()))
}
