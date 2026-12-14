import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { getConnection, listConnections } from '@/app/lib/whatsappCloud/connections'
import { disconnectConnection } from '@/app/lib/whatsappCloud/disconnect'
import { completeOnboarding } from '@/app/lib/whatsappCloud/onboarding'
import { isUuid } from '@/app/lib/whatsappCloud/routeAuth'
import { loadConnection } from '@/app/lib/whatsappCloud/serverConnection'
import type { SignupResult } from '@/app/lib/whatsappCloud/embeddedSignup'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** Il collegamento fa fino a sette chiamate a Meta in fila (codice, numero, iscrizione, indirizzo, cronologia). */
export const maxDuration = 60

/** Utente dal Bearer token della sessione, e solo se ha la sezione WhatsApp Business attiva. */
async function authorize(request: NextRequest): Promise<{ userId: string } | { error: NextResponse }> {
  const authHeader = request.headers.get('authorization')
  if (!authHeader) return { error: NextResponse.json({ error: 'Authorization header required' }, { status: 401 }) }

  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) {
    console.warn(`[whatsapp-business] ${request.method} rifiutata: sessione non valida (${error?.message ?? 'nessun utente'})`)
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const { data: services } = await supabaseAdmin()
    .from('user_services')
    .select('has_whatsapp_business')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!services?.has_whatsapp_business) {
    console.warn(`[whatsapp-business] ${request.method} rifiutata: sezione non attiva (utente ${user.id})`)
    return { error: NextResponse.json({ error: 'WhatsApp Business non è attivo per questo account.' }, { status: 403 }) }
  }
  return { userId: user.id }
}

function isSignup(value: unknown): value is SignupResult {
  const s = value as Partial<SignupResult> | null
  return !!s && typeof s.code === 'string' && typeof s.phoneNumberId === 'string' && typeof s.wabaId === 'string'
}

/** Scollega un numero del cliente: solo il proprietario, e la risposta e' la connessione aggiornata. */
async function disconnect(userId: string, connectionId: unknown) {
  const admin = supabaseAdmin()
  const connection = isUuid(connectionId) ? await loadConnection(admin, connectionId) : null
  if (!connection || connection.user_id !== userId) return NextResponse.json({ error: 'Numero non trovato.' }, { status: 404 })
  await disconnectConnection(admin, connection)
  return NextResponse.json({ connection: await getConnection(admin, userId, connection.id) })
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request)
  if ('error' in auth) return auth.error
  const connections = await listConnections(supabaseAdmin(), auth.userId)
  return NextResponse.json({ connections })
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request)
  if ('error' in auth) return auth.error

  const body = (await request.json().catch(() => null)) as
    | { action?: string; signup?: unknown; step?: unknown; detail?: unknown; connectionId?: unknown }
    | null
  if (body?.action === 'trace') {
    console.info(`[whatsapp-business] traccia (utente ${auth.userId}): ${String(body.step).slice(0, 60)} | ${String(body.detail ?? '').slice(0, 300)}`)
    return new NextResponse(null, { status: 204 })
  }
  if (body?.action === 'disconnect') return disconnect(auth.userId, body.connectionId)
  if (body?.action !== 'complete' || !isSignup(body.signup)) {
    console.warn(`[whatsapp-business] completamento rifiutato (utente ${auth.userId}): corpo non valido, campi ${Object.keys(body?.signup ?? {}).join(', ')}`)
    return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 })
  }
  const { code, phoneNumberId, wabaId, businessId } = body.signup
  const result = await completeOnboarding(supabaseAdmin(), auth.userId, {
    code,
    phoneNumberId,
    wabaId,
    businessId: typeof businessId === 'string' ? businessId : null,
  })
  if (!result.ok) {
    console.warn(`[whatsapp-business] onboarding rifiutato (utente ${auth.userId}, numero ${phoneNumberId}): ${result.status} ${result.error}`)
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ connection: result.connection })
}
