/**
 * Accesso allo studio dei template: sessione valida e una connessione dell'utente, da cui si ricava l'account
 * WhatsApp (TD1). I template si cercano sempre con quell'account: un identificativo di un altro account non si
 * trova (AC38). Con la connessione non attiva lo studio si legge ma non manda nulla a Meta.
 */

import type { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deny, isUuid, sessionUserId } from './routeAuth'
import { loadConnection, type ServerConnection } from './serverConnection'
import { loadTemplate, type TemplateRow } from './templates'

export type StudioAccess = { userId: string; connection: ServerConnection }

export async function studioAccess(request: NextRequest, admin: SupabaseClient, connectionId: unknown): Promise<StudioAccess | { error: NextResponse }> {
  const userId = await sessionUserId(request)
  if (!userId) return { error: deny(401, 'Sessione non valida.') }
  if (!isUuid(connectionId)) return { error: deny(404, 'Numero non trovato.') }
  const connection = await loadConnection(admin, connectionId)
  if (!connection || connection.user_id !== userId) return { error: deny(404, 'Numero non trovato.') }
  return { userId, connection }
}

export async function studioTemplate(admin: SupabaseClient, access: StudioAccess, templateId: string): Promise<TemplateRow | { error: NextResponse }> {
  const template = isUuid(templateId) ? await loadTemplate(admin, access.connection.waba_id, templateId) : null
  return template ?? { error: deny(404, 'Template non trovato.') }
}
