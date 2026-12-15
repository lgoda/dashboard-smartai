import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabaseAdmin'
import { adminCampaigns } from '@/app/lib/whatsappCloud/campaignViews'
import { checkClock, listJobs } from '@/app/lib/whatsappCloud/clock'
import { checkConnection } from '@/app/lib/whatsappCloud/healthCheck'
import { requestHistory } from '@/app/lib/whatsappCloud/history'
import { processEvents } from '@/app/lib/whatsappCloud/ingest'
import { deny, isPlatformAdmin, isUuid, sessionUserId } from '@/app/lib/whatsappCloud/routeAuth'
import { loadConnection } from '@/app/lib/whatsappCloud/serverConnection'
import { ensureReceiving, webhookUrl } from '@/app/lib/whatsappCloud/subscription'

/**
 * Vista dell'amministratore su tutte le connessioni WhatsApp Business, e azioni.
 *
 * GET  -> { connections, ignored, jobs, clock, campaigns, platformAlerts, webhookConfigured }
 * POST { action: 'disable_sending' | 'enable_sending' | 'check_now' | 'activate_receiving' | 'reprocess', connectionId }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DAY_MS = 24 * 60 * 60 * 1000

async function requireAdmin(request: NextRequest) {
  const userId = await sessionUserId(request)
  if (!userId) return { error: deny(401, 'Sessione non valida.') }
  if (!(await isPlatformAdmin(supabaseAdmin(), userId))) return { error: deny(403, 'Non autorizzato.') }
  return { userId }
}

type Counts = { connection_id: string; failed_since: number; events_pending: number; events_failed: number }

type TemplateCounts = { byStatus: Record<string, number>; rejected30d: number; lastSyncAt: string | null; count: number; cap: number }

/** Template per account: per stato, rifiuti degli ultimi 30 giorni, ultimo allineamento (AC42). Letti a pagine. */
async function templateCounts(admin: ReturnType<typeof supabaseAdmin>): Promise<Map<string, TemplateCounts>> {
  const since = Date.now() - 30 * DAY_MS
  const result = new Map<string, TemplateCounts>()
  const entry = (wabaId: string) => {
    if (!result.has(wabaId)) result.set(wabaId, { byStatus: {}, rejected30d: 0, lastSyncAt: null, count: 0, cap: 250 })
    return result.get(wabaId) as TemplateCounts
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('whatsapp_cloud_templates').select('waba_id, status, submitted_at').neq('status', 'deleted').order('id').range(from, from + 999)
    if (error) throw new Error(`Cannot load WhatsApp template counts: ${error.message}`)
    for (const row of data ?? []) {
      const counts = entry(row.waba_id as string)
      counts.byStatus[row.status as string] = (counts.byStatus[row.status as string] ?? 0) + 1
      if (row.status === 'rejected' && row.submitted_at && new Date(row.submitted_at as string).getTime() >= since) counts.rejected30d++
    }
    if ((data ?? []).length < 1000) break
  }
  const { data: accounts, error } = await admin.from('whatsapp_cloud_template_accounts').select('waba_id, last_success_at, template_count, template_cap')
  if (error) throw new Error(`Cannot load WhatsApp template accounts: ${error.message}`)
  for (const account of accounts ?? []) {
    Object.assign(entry(account.waba_id as string), {
      lastSyncAt: account.last_success_at as string | null,
      count: account.template_count as number,
      cap: account.template_cap as number,
    })
  }
  return result
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('error' in auth) return auth.error
  const admin = supabaseAdmin()
  const since = new Date(Date.now() - DAY_MS).toISOString()

  // I conteggi arrivano gia' raggruppati dal database: una lista di righe si fermerebbe a 1000.
  const [connections, counts, ignored, alerts] = await Promise.all([
    admin
      .from('whatsapp_cloud_connections')
      .select('id, user_id, waba_id, display_phone_number, verified_name, status, last_error, receiving, receiving_since, receiving_error, last_event_at, can_send, quality_rating, messaging_limit, phone_status, health_checked_at, sending_disabled_at, history_status, connected_at')
      .order('created_at', { ascending: true }),
    admin.rpc('whatsapp_cloud_admin_counts', { p_since: since }),
    admin.from('whatsapp_cloud_webhook_ignored').select('day, target, count, last_at').gte('day', new Date(Date.now() - 7 * DAY_MS).toISOString().slice(0, 10)).order('day', { ascending: false }),
    admin.from('whatsapp_cloud_alerts').select('id, kind, severity, message, created_at').is('user_id', null).is('resolved_at', null).order('created_at', { ascending: false }),
  ])
  for (const result of [connections, counts, ignored, alerts]) {
    if (result.error) throw new Error(`Cannot load WhatsApp admin view: ${result.error.message}`)
  }
  const ownerIds = [...new Set((connections.data ?? []).map((c) => c.user_id as string))]
  const profiles = ownerIds.length > 0 ? await admin.from('profiles').select('id, full_name, company').in('id', ownerIds) : { data: [], error: null }
  if (profiles.error) throw new Error(`Cannot load WhatsApp admin view: ${profiles.error.message}`)

  const owners = new Map((profiles.data ?? []).map((p) => [p.id as string, p]))
  const byConnection = new Map(((counts.data ?? []) as Counts[]).map((c) => [c.connection_id, c]))
  const templates = await templateCounts(admin)

  return NextResponse.json({
    connections: (connections.data ?? []).map((c) => ({
      ...c,
      owner: owners.get(c.user_id as string) ?? null,
      failed24h: Number(byConnection.get(c.id as string)?.failed_since ?? 0),
      eventsToReprocess: Number(byConnection.get(c.id as string)?.events_failed ?? 0),
      eventsPending: Number(byConnection.get(c.id as string)?.events_pending ?? 0),
      templates: templates.get(c.waba_id as string) ?? null,
    })),
    ignored: ignored.data ?? [],
    jobs: await listJobs(admin),
    clock: await checkClock(admin),
    campaigns: await adminCampaigns(admin),
    platformAlerts: alerts.data ?? [],
    webhookConfigured: !!webhookUrl(),
  })
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('error' in auth) return auth.error
  const admin = supabaseAdmin()
  const body = ((await request.json().catch(() => null)) ?? {}) as { action?: unknown; connectionId?: unknown }
  const connection = isUuid(body.connectionId) ? await loadConnection(admin, body.connectionId) : null
  if (!connection) return deny(404, 'Connessione non trovata.')

  const update = async (patch: Record<string, unknown>) => {
    const { error } = await admin.from('whatsapp_cloud_connections').update(patch).eq('id', connection.id)
    if (error) throw new Error(`Cannot update WhatsApp connection: ${error.message}`)
  }

  switch (body.action) {
    case 'disable_sending':
      await update({ sending_disabled_at: new Date().toISOString(), sending_disabled_by: auth.userId })
      console.warn(`[whatsapp-admin] invii disattivati (connessione ${connection.id}, admin ${auth.userId})`)
      return NextResponse.json({ ok: true })
    case 'enable_sending':
      await update({ sending_disabled_at: null, sending_disabled_by: null })
      return NextResponse.json({ ok: true })
    case 'check_now':
      if (connection.status !== 'active') return deny(409, 'Si possono controllare solo i numeri collegati.')
      await checkConnection(admin, connection)
      return NextResponse.json({ ok: true })
    case 'activate_receiving': {
      if (!webhookUrl()) return deny(409, "L'indirizzo di ricezione (WHATSAPP_WEBHOOK_URL) non è configurato sul server.")
      if (connection.status !== 'active') return deny(409, 'Si può attivare la ricezione solo su un numero collegato.')
      const receiving = await ensureReceiving(admin, connection)
      const fresh = receiving === 'active' ? await loadConnection(admin, connection.id) : null
      if (fresh) await requestHistory(admin, fresh)
      console.info(`[whatsapp-admin] attivazione della ricezione (connessione ${connection.id}): ${receiving}`)
      return NextResponse.json({ ok: receiving === 'active', receiving })
    }
    case 'reprocess': {
      const { error } = await admin
        .from('whatsapp_cloud_webhook_events')
        .update({ status: 'pending', attempts: 0, last_error: null })
        .eq('connection_id', connection.id)
        .eq('status', 'failed')
      if (error) throw new Error(`Cannot reset WhatsApp events: ${error.message}`)
      return NextResponse.json({ ok: true, result: await processEvents(admin, { deadline: Date.now() + 40_000 }) })
    }
    default:
      return deny(400, 'Azione non valida.')
  }
}
