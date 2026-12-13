import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { addExclusion, importExclusions, removeExclusion } from '@/app/lib/whatsappCloud/exclusions'
import { toE164 } from '@/app/lib/whatsappCloud/phone'
import { deny, isUuid, requireWhatsAppUser } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Lista di esclusione del cliente (vale su tutti i suoi numeri).
 *
 * GET    ?removed=1&page=<n>                           -> { exclusions, total }
 * POST   { action: 'add', phone }                      -> { added }
 * POST   { action: 'import', numbers: string[] }       -> { summary: { added, alreadyPresent, invalid, duplicatesInFile } }
 * DELETE { id, consentConfirmed: true, note? }         -> rimozione registrata con data e autore
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** Un'importazione di 20.000 numeri fa circa 140 richieste al database. */
export const maxDuration = 60

const PAGE_SIZE = 50
const MAX_IMPORT = 20_000

export async function GET(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const params = request.nextUrl.searchParams
  const page = Math.max(0, Number(params.get('page')) || 0)
  let query = admin
    .from('whatsapp_cloud_exclusions')
    .select('id, phone_e164, wa_user_id, source, connection_id, created_by, created_at, removed_at, removed_by, removal_note', { count: 'exact' })
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (!params.get('removed')) query = query.is('removed_at', null)
  const { data, count, error } = await query
  if (error) throw new Error(`Cannot list WhatsApp exclusions: ${error.message}`)
  return NextResponse.json({ exclusions: data ?? [], total: count ?? 0 })
}

export async function POST(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const body = ((await request.json().catch(() => null)) ?? {}) as { action?: unknown; phone?: unknown; numbers?: unknown }

  if (body.action === 'add') {
    const phone = toE164(body.phone)
    if (!phone) return deny(400, 'Numero non valido: serve un cellulare con prefisso internazionale.')
    const added = await addExclusion(admin, { userId: auth.userId, phone, source: 'manual', createdBy: auth.userId })
    return NextResponse.json({ added })
  }
  if (body.action === 'import') {
    if (!Array.isArray(body.numbers) || body.numbers.some((n) => typeof n !== 'string')) return deny(400, 'Elenco non valido.')
    if (body.numbers.length > MAX_IMPORT) return deny(400, `Al massimo ${MAX_IMPORT} numeri per importazione.`)
    const summary = await importExclusions(admin, auth.userId, body.numbers as string[], auth.userId)
    return NextResponse.json({ summary })
  }
  return deny(400, 'Azione non valida.')
}

export async function DELETE(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const body = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown; consentConfirmed?: unknown; note?: unknown }
  if (!isUuid(body.id)) return deny(404, 'Esclusione non trovata.')
  if (body.consentConfirmed !== true) return deny(400, 'Per togliere un numero dalla lista serve confermare di avere un nuovo consenso.')
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) || null : null
  if (!(await removeExclusion(admin, auth.userId, body.id, auth.userId, note))) return deny(404, 'Esclusione non trovata.')
  return NextResponse.json({ ok: true })
}
