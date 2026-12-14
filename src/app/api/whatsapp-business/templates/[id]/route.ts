import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { studioAccess, studioTemplate } from '@/app/lib/whatsappCloud/templateAccess'
import { parseContent, type MediaKind } from '@/app/lib/whatsappCloud/templateContent'
import { signedLink } from '@/app/lib/whatsappCloud/templateMedia'
import {
  attachMedia,
  duplicateTemplate,
  mediaUploadUrl,
  newVersion,
  removeTemplate,
  saveDraft,
  submitTemplate,
  type Failure,
} from '@/app/lib/whatsappCloud/templates'

/**
 * Un template dello studio, sempre dentro l'account WhatsApp della connessione dell'utente (AC38).
 *
 * GET    ?connectionId=<id>                                   -> { template }
 * PATCH  { connectionId, title, content, updatedAt }          -> { template } | 409 stale (AC15)
 * POST   { connectionId, action: 'submit', confirmed? }       -> { template } | { error, code?, problems? }
 * POST   { connectionId, action: 'version' | 'duplicate' }    -> { template }
 * POST   { connectionId, action: 'media_upload', kind, mime, size } -> { path, token }
 * POST   { connectionId, action: 'media_attach', kind, path, name } -> { template }
 * POST   { connectionId, action: 'media_view' }               -> { url } (5 minuti)
 * DELETE ?connectionId=<id>                                   -> { ok }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** "Manda a Meta" puo' caricare il file d'esempio e poi creare il template. */
export const maxDuration = 60

type Params = { params: Promise<{ id: string }> }

const failure = (outcome: Failure) =>
  NextResponse.json({ error: outcome.error, code: outcome.code ?? null, problems: outcome.problems ?? null }, { status: outcome.status })

const KINDS: MediaKind[] = ['image', 'video', 'document']
const isKind = (value: unknown): value is MediaKind => KINDS.includes(value as MediaKind)

export async function GET(request: NextRequest, { params }: Params) {
  const admin = supabaseAdmin()
  const access = await studioAccess(request, admin, request.nextUrl.searchParams.get('connectionId'))
  if ('error' in access) return access.error
  const template = await studioTemplate(admin, access, (await params).id)
  if ('error' in template) return template.error
  return NextResponse.json({ template })
}

type PatchBody = { connectionId?: unknown; title?: unknown; content?: unknown; updatedAt?: unknown }

export async function PATCH(request: NextRequest, { params }: Params) {
  const admin = supabaseAdmin()
  const body = ((await request.json().catch(() => null)) ?? {}) as PatchBody
  const access = await studioAccess(request, admin, body.connectionId)
  if ('error' in access) return access.error
  const template = await studioTemplate(admin, access, (await params).id)
  if ('error' in template) return template.error
  if (typeof body.updatedAt !== 'string') return NextResponse.json({ error: 'Versione della bozza mancante.' }, { status: 400 })

  const outcome = await saveDraft(admin, template, {
    title: typeof body.title === 'string' ? body.title : template.title,
    content: parseContent(body.content),
    updatedAt: body.updatedAt,
  })
  return outcome.ok ? NextResponse.json({ template: outcome.template }) : failure(outcome)
}

type PostBody = {
  connectionId?: unknown
  action?: unknown
  confirmed?: unknown
  kind?: unknown
  mime?: unknown
  size?: unknown
  path?: unknown
  name?: unknown
}

export async function POST(request: NextRequest, { params }: Params) {
  const admin = supabaseAdmin()
  const body = ((await request.json().catch(() => null)) ?? {}) as PostBody
  const access = await studioAccess(request, admin, body.connectionId)
  if ('error' in access) return access.error
  const template = await studioTemplate(admin, access, (await params).id)
  if ('error' in template) return template.error

  switch (body.action) {
    case 'submit': {
      const outcome = await submitTemplate(admin, template, access.connection, { confirmed: body.confirmed === true })
      return outcome.ok ? NextResponse.json({ template: outcome.template }) : failure(outcome)
    }
    case 'version': {
      const outcome = await newVersion(admin, template, access.userId)
      return outcome.ok ? NextResponse.json({ template: outcome.template }) : failure(outcome)
    }
    case 'duplicate':
      return NextResponse.json({ template: await duplicateTemplate(admin, template, access.userId) }, { status: 201 })
    case 'media_upload': {
      if (!isKind(body.kind) || typeof body.mime !== 'string' || typeof body.size !== 'number') {
        return NextResponse.json({ error: 'File non valido.' }, { status: 400 })
      }
      const signed = await mediaUploadUrl(admin, template, body.kind, { mime: body.mime, size: body.size })
      return signed.ok
        ? NextResponse.json({ path: signed.path, token: signed.token })
        : NextResponse.json({ error: signed.error, problems: [{ field: 'media', message: signed.error }] }, { status: 422 })
    }
    case 'media_attach': {
      if (!isKind(body.kind) || typeof body.path !== 'string') return NextResponse.json({ error: 'File non valido.' }, { status: 400 })
      const outcome = await attachMedia(admin, template, { path: body.path, name: typeof body.name === 'string' ? body.name : 'file', kind: body.kind })
      return outcome.ok ? NextResponse.json({ template: outcome.template }) : failure(outcome)
    }
    case 'media_view':
      if (!template.media_path) return NextResponse.json({ error: 'Nessun file.' }, { status: 404 })
      return NextResponse.json({ url: await signedLink(admin, template.media_path) })
    default:
      return NextResponse.json({ error: 'Azione non valida.' }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const admin = supabaseAdmin()
  const access = await studioAccess(request, admin, request.nextUrl.searchParams.get('connectionId'))
  if ('error' in access) return access.error
  const template = await studioTemplate(admin, access, (await params).id)
  if ('error' in template) return template.error
  const outcome = await removeTemplate(admin, template, access.connection)
  return outcome.ok ? NextResponse.json({ ok: true }) : failure(outcome)
}
