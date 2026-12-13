import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { signedMediaUrl } from '@/app/lib/whatsappCloud/media'
import { deny, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'

/** Collegamento firmato di 5 minuti al file di un messaggio, solo per il proprietario. */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await sessionUserId(request)
  if (!userId) return deny(401, 'Sessione non valida.')
  const { id } = await params
  const media = isUuid(id) ? await signedMediaUrl(supabaseAdmin(), userId, id) : null
  if (!media) return deny(404, 'File non trovato.')
  return NextResponse.json(media)
}
