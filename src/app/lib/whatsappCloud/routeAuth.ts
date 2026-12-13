/**
 * Autorizzazione delle rotte WhatsApp. Ogni operazione deriva dal possesso, verificato qui, di una connessione:
 * i flag di `user_services` decidono solo cosa mostrare (oggi ogni utente puo' modificarli da se').
 */

import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const deny = (status: number, error: string) => NextResponse.json({ error }, { status })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Un id malformato non arriva al database (che risponderebbe con un errore): la rotta lo tratta come assente. */
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** L'utente della sessione dal Bearer token, o null. */
export async function sessionUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get('authorization')
  if (!authHeader) return null
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user } } = await client.auth.getUser()
  return user?.id ?? null
}

/** Vero se la connessione esiste ed e' dell'utente, in qualunque stato. */
export async function ownsConnection(admin: SupabaseClient, userId: string, connectionId: string): Promise<boolean> {
  if (!isUuid(connectionId)) return false
  const { data, error } = await admin.from('whatsapp_cloud_connections').select('id').eq('id', connectionId).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`Cannot check WhatsApp connection: ${error.message}`)
  return !!data
}

/** Vero se l'utente ha almeno una connessione, in qualunque stato: serve per gestire contatti ed esclusioni. */
export async function hasConnection(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.from('whatsapp_cloud_connections').select('id').eq('user_id', userId).limit(1)
  if (error) throw new Error(`Cannot check WhatsApp connections: ${error.message}`)
  return (data ?? []).length > 0
}

export async function isPlatformAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (error) throw new Error(`Cannot load profile: ${error.message}`)
  return data?.role === 'admin'
}

/** Sessione valida e almeno una connessione. Altrimenti la risposta di rifiuto. */
export async function requireWhatsAppUser(request: NextRequest, admin: SupabaseClient): Promise<{ userId: string } | { error: NextResponse }> {
  const userId = await sessionUserId(request)
  if (!userId) return { error: deny(401, 'Sessione non valida.') }
  if (!(await hasConnection(admin, userId))) return { error: deny(403, 'Nessun numero WhatsApp Business collegato a questo account.') }
  return { userId }
}

/** Chiamante automatico: `Authorization: Bearer <CRON_SECRET>`, mai nell'indirizzo. Senza segreto rifiuta tutto. */
export function cronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  const header = request.headers.get('authorization')
  if (!secret || !header?.startsWith('Bearer ')) return false
  const left = Buffer.from(header.slice('Bearer '.length))
  const right = Buffer.from(secret)
  return left.length === right.length && timingSafeEqual(left, right)
}
