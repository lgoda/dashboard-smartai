import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { CONTACT_COLUMNS, eraseContact, getContact } from '@/app/lib/whatsappCloud/contacts'
import { deny, isUuid, requireWhatsAppUser } from '@/app/lib/whatsappCloud/routeAuth'

/**
 * Contatti WhatsApp del cliente.
 *
 * GET    ?q=<testo>&page=<n>                 -> { contacts, total, excluded: { [contactId]: true } }
 * PATCH  { id, displayName?, tags? }         -> { contact }
 * DELETE ?id=<id>                            -> cancella messaggi, media e anagrafica (l'esclusione resta)
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 50

export async function GET(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const params = request.nextUrl.searchParams
  const page = Math.max(0, Number(params.get('page')) || 0)
  const q = (params.get('q') ?? '').replace(/[,()"\\%]/g, ' ').trim()

  let query = admin
    .from('whatsapp_cloud_contacts')
    .select(CONTACT_COLUMNS, { count: 'exact' })
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (q) query = query.or(`phone_e164.ilike.%${q}%,profile_name.ilike.%${q}%,display_name.ilike.%${q}%`)
  const { data, count, error } = await query
  if (error) throw new Error(`Cannot list WhatsApp contacts: ${error.message}`)
  const contacts = data ?? []

  const phones = contacts.map((c) => c.phone_e164).filter(Boolean) as string[]
  const userIds = contacts.map((c) => c.wa_user_id).filter(Boolean) as string[]
  const excluded: Record<string, true> = {}
  if (phones.length + userIds.length > 0) {
    const { data: rows, error: exError } = await admin
      .from('whatsapp_cloud_exclusions')
      .select('phone_e164, wa_user_id')
      .eq('user_id', auth.userId)
      .is('removed_at', null)
      .or([phones.length ? `phone_e164.in.(${phones.map((p) => `"${p}"`).join(',')})` : null, userIds.length ? `wa_user_id.in.(${userIds.map((u) => `"${u}"`).join(',')})` : null].filter(Boolean).join(','))
    if (exError) throw new Error(`Cannot check WhatsApp exclusions: ${exError.message}`)
    for (const contact of contacts) {
      if ((rows ?? []).some((r) => (r.phone_e164 && r.phone_e164 === contact.phone_e164) || (r.wa_user_id && r.wa_user_id === contact.wa_user_id))) {
        excluded[contact.id] = true
      }
    }
  }
  return NextResponse.json({ contacts, total: count ?? 0, excluded })
}

export async function PATCH(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const body = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown; displayName?: unknown; tags?: unknown }
  if (!isUuid(body.id) || !(await getContact(admin, auth.userId, body.id))) return deny(404, 'Contatto non trovato.')

  const patch: Record<string, unknown> = {}
  if (body.displayName !== undefined) {
    if (body.displayName !== null && typeof body.displayName !== 'string') return deny(400, 'Nome non valido.')
    patch.display_name = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) || null : null
  }
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== 'string')) return deny(400, 'Tag non validi.')
    patch.tags = [...new Set((body.tags as string[]).map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 20)
  }
  const { data, error } = await admin.from('whatsapp_cloud_contacts').update(patch).eq('id', body.id).eq('user_id', auth.userId).select(CONTACT_COLUMNS).single()
  if (error) throw new Error(`Cannot update WhatsApp contact: ${error.message}`)
  return NextResponse.json({ contact: data })
}

export async function DELETE(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const id = request.nextUrl.searchParams.get('id') ?? ''
  if (!isUuid(id) || !(await eraseContact(admin, auth.userId, id))) return deny(404, 'Contatto non trovato.')
  console.info(`[whatsapp-contacts] dati del contatto ${id} cancellati su richiesta (utente ${auth.userId})`)
  return NextResponse.json({ ok: true })
}
