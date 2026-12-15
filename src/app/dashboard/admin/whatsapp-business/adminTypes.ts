/** Risposta di GET /api/admin/whatsapp-business. */

export type AdminConnection = {
  id: string
  user_id: string
  display_phone_number: string | null
  verified_name: string | null
  status: 'active' | 'disconnected' | 'error'
  last_error: string | null
  receiving: 'off' | 'active' | 'inactive'
  receiving_since: string | null
  receiving_error: string | null
  last_event_at: string | null
  can_send: string | null
  quality_rating: string | null
  messaging_limit: string | null
  phone_status: string | null
  health_checked_at: string | null
  sending_disabled_at: string | null
  history_status: string | null
  connected_at: string | null
  owner: { id: string; full_name: string | null; company: string | null } | null
  failed24h: number
  eventsToReprocess: number
  eventsPending: number
  waba_id: string
  /** Template dell'account WhatsApp (AC42); null se lo studio non l'ha ancora mai allineato. */
  templates: { byStatus: Record<string, number>; rejected30d: number; lastSyncAt: string | null; count: number; cap: number } | null
}

export type IgnoredRow = { day: string; target: string; count: number; last_at: string }
export type JobRow = { name: string; last_run_at: string | null; last_success_at: string | null; last_note: string | null }
export type PlatformAlert = { id: string; kind: string; severity: 'info' | 'warning' | 'critical'; message: string; created_at: string }

/** Una campagna diretta per l'amministratore (AC42). */
export type AdminCampaign = {
  id: string
  user_id: string
  name: string
  status: string
  last_attempt_at: string | null
  next_send_at: string | null
  pause_code: string | null
  pause_reason: string | null
  paused_at: string | null
  paused_until: string | null
  owner: { id: string; full_name: string | null; company: string | null } | null
  number: string
  failed24h: number
  topFailure: string | null
}

export type AdminView = {
  connections: AdminConnection[]
  ignored: IgnoredRow[]
  jobs: JobRow[]
  clock: { lastSuccessAt: string | null; stopped: boolean }
  campaigns: AdminCampaign[]
  platformAlerts: PlatformAlert[]
  webhookConfigured: boolean
}

export type AdminAction = 'disable_sending' | 'enable_sending' | 'check_now' | 'activate_receiving' | 'reprocess'
