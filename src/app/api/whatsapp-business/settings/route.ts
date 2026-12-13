import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { DEFAULT_OPTOUT_KEYWORDS } from '@/app/lib/whatsappCloud/optOut'
import { deny, requireWhatsAppUser } from '@/app/lib/whatsappCloud/routeAuth'
import { getSettings, saveSettings } from '@/app/lib/whatsappCloud/settings'

/**
 * Impostazioni WhatsApp del cliente: parole di disiscrizione aggiunte, testo di conferma, conservazione.
 *
 * GET -> { settings, defaultKeywords }
 * PUT { optoutKeywords: string[], optoutConfirmation: string, messageRetentionMonths: number, mediaRetentionDays: number }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  return NextResponse.json({ settings: await getSettings(admin, auth.userId), defaultKeywords: DEFAULT_OPTOUT_KEYWORDS })
}

export async function PUT(request: NextRequest) {
  const admin = supabaseAdmin()
  const auth = await requireWhatsAppUser(request, admin)
  if ('error' in auth) return auth.error
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const keywords = body.optoutKeywords
  if (!Array.isArray(keywords) || keywords.some((k) => typeof k !== 'string')) return deny(400, 'Parole di disiscrizione non valide.')
  const confirmation = typeof body.optoutConfirmation === 'string' ? body.optoutConfirmation.trim() : ''
  if (!confirmation || confirmation.length > 1000) return deny(400, 'Il testo di conferma è obbligatorio (al massimo 1000 caratteri).')
  const months = Number(body.messageRetentionMonths)
  const days = Number(body.mediaRetentionDays)
  if (!Number.isInteger(months) || months < 1 || months > 120) return deny(400, 'Conservazione dei messaggi: da 1 a 120 mesi.')
  if (!Number.isInteger(days) || days < 1 || days > 3650) return deny(400, 'Conservazione dei file: da 1 a 3650 giorni.')

  const settings = {
    optoutKeywords: [...new Set((keywords as string[]).map((k) => k.trim()).filter(Boolean))].slice(0, 30),
    optoutConfirmation: confirmation,
    messageRetentionMonths: months,
    mediaRetentionDays: days,
  }
  await saveSettings(admin, auth.userId, settings)
  return NextResponse.json({ settings })
}
