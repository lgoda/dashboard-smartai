/**
 * Le viste delle campagne dirette per le rotte: il dettaglio per il cliente (conteggi, prontezza, template, esiti a
 * pagine, perche' non invia) e la tabella per l'amministratore (AC42). Sola lettura, tranne l'avviso di motore fermo.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { CONSENT_TEXT } from './campaignLabels'
import { engineStale, sendingNote } from './campaignNote'
import { importedColumns, listImports, listRecipients, sampleRecipients } from './campaignRecipients'
import { campaignStats, campaignTemplate, labelOf, loadCampaignConnection, readinessFor, scheduleOf, type CampaignRow } from './campaigns'
import { checkJob, listJobs } from './clock'
import { connectionLabel } from './serverConnection'
import { isMediaHeader, mediaFits } from './templateContent'
import { sendSlots } from './templateModel'
import { listTemplates, type TemplateRow } from './templates'

export const RECIPIENTS_PAGE_SIZE = 50
const DAY_MS = 24 * 60 * 60 * 1000

/** Il template come serve alla pagina: contenuto per l'anteprima e variabili da collegare. */
function templateView(t: TemplateRow) {
  return {
    id: t.id,
    title: t.title,
    name: t.name,
    language: t.language,
    category: t.category,
    status: t.status,
    supported: t.supported,
    content: t.content,
    slots: sendSlots(t.content),
    mediaReady: !isMediaHeader(t.content.header) || (mediaFits(t.content.header, t.media_mime) && !!t.media_path),
  }
}

/** I template approvati e inviabili dell'account WhatsApp del numero: le scelte possibili per la campagna. */
async function templateOptions(admin: SupabaseClient, wabaId: string) {
  const { templates } = await listTemplates(admin, wabaId)
  return templates.filter((t) => t.status === 'approved' && t.supported).map(templateView)
}

export async function campaignDetail(admin: SupabaseClient, c: CampaignRow, options: { page: number; status: string | null }, now = new Date()) {
  const connection = await loadCampaignConnection(admin, c.connection_id)
  const [stats, readiness, imports, samples, recipients, columns, jobs, templates, current] = await Promise.all([
    campaignStats(admin, c, now),
    readinessFor(admin, c, now),
    listImports(admin, c.id),
    sampleRecipients(admin, c.id),
    listRecipients(admin, c.id, { status: options.status, page: options.page, pageSize: RECIPIENTS_PAGE_SIZE }),
    importedColumns(admin, c.id),
    listJobs(admin),
    connection ? templateOptions(admin, connection.waba_id) : Promise.resolve([]),
    campaignTemplate(admin, c, connection),
  ])
  const engine = jobs.find((j) => j.name === 'campaigns')
  const engineLastSuccessAt = engine?.last_success_at ? new Date(engine.last_success_at) : null
  if (c.status === 'active' && engineStale(engineLastSuccessAt, now)) await checkJob(admin, 'campaigns', 'Motore delle campagne WhatsApp')

  return {
    campaign: c,
    number: labelOf(connection),
    connectionStatus: connection?.status ?? null,
    stats,
    readiness,
    template: current ? templateView(current) : null,
    templates,
    imports,
    samples,
    recipients: { rows: recipients.recipients, total: recipients.total, page: options.page, pageSize: RECIPIENTS_PAGE_SIZE },
    columns,
    note: sendingNote({
      status: c.status,
      schedule: scheduleOf(c),
      nextSendAt: c.next_send_at ? new Date(c.next_send_at) : null,
      attemptedToday: stats.attempted_today,
      engineLastSuccessAt,
      now,
    }),
    consentText: CONSENT_TEXT,
  }
}

/** I numeri attivi dell'utente, per la scelta del canale e del numero alla creazione. */
export async function activeConnections(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin
    .from('whatsapp_cloud_connections')
    .select('id, display_phone_number, phone_number_id, verified_name')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Cannot list WhatsApp connections: ${error.message}`)
  return (data ?? []).map((c) => ({
    id: c.id as string,
    label: connectionLabel(c as { display_phone_number: string | null; phone_number_id: string }),
    name: (c.verified_name as string | null) ?? null,
  }))
}

/**
 * Tutte le campagne dirette non eliminate per l'amministratore (AC42): cliente, numero, stato, ultimo invio, errori
 * delle ultime 24 ore con il motivo piu' frequente, motivo della pausa.
 */
export async function adminCampaigns(admin: SupabaseClient, now = new Date()) {
  const { data, error } = await admin
    .from('whatsapp_cloud_campaigns')
    .select('id, user_id, connection_id, name, status, last_attempt_at, next_send_at, pause_code, pause_reason, paused_at, paused_until, launched_at, completed_at')
    .neq('status', 'deleted')
    .order('updated_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(`Cannot list WhatsApp campaigns: ${error.message}`)
  const rows = data ?? []
  if (rows.length === 0) return []

  const { data: failed, error: failedError } = await admin
    .from('whatsapp_cloud_messages')
    .select('campaign_id, error_reason')
    .in('campaign_id', rows.map((r) => r.id as string))
    .eq('status', 'failed')
    .gt('created_at', new Date(now.getTime() - DAY_MS).toISOString())
    .limit(5000)
  if (failedError) throw new Error(`Cannot load WhatsApp campaign failures: ${failedError.message}`)
  const failures = new Map<string, Map<string, number>>()
  for (const f of failed ?? []) {
    const reasons = failures.get(f.campaign_id as string) ?? new Map<string, number>()
    const reason = (f.error_reason as string | null) ?? 'Motivo non indicato'
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
    failures.set(f.campaign_id as string, reasons)
  }

  const [connections, profiles] = await Promise.all([
    admin.from('whatsapp_cloud_connections').select('id, display_phone_number, phone_number_id').in('id', [...new Set(rows.map((r) => r.connection_id as string))]),
    admin.from('profiles').select('id, full_name, company').in('id', [...new Set(rows.map((r) => r.user_id as string))]),
  ])
  if (connections.error) throw new Error(`Cannot load WhatsApp connections: ${connections.error.message}`)
  if (profiles.error) throw new Error(`Cannot load profiles: ${profiles.error.message}`)
  const numbers = new Map((connections.data ?? []).map((c) => [c.id as string, connectionLabel(c as { display_phone_number: string | null; phone_number_id: string })]))
  const owners = new Map((profiles.data ?? []).map((p) => [p.id as string, p]))

  return rows.map((r) => {
    const reasons = [...(failures.get(r.id as string) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1])
    return {
      ...r,
      owner: owners.get(r.user_id as string) ?? null,
      number: numbers.get(r.connection_id as string) ?? 'Numero non disponibile',
      failed24h: reasons.reduce((sum, [, count]) => sum + count, 0),
      topFailure: reasons[0]?.[0] ?? null,
    }
  })
}
