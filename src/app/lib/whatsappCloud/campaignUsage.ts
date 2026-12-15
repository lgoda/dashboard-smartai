/**
 * Template usati da campagne non concluse (CD14): non si eliminano, né dallo studio né in automatico quando una nuova
 * versione viene approvata. Modulo a parte per non legare il registro dei template al motore delle campagne.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

export const OPEN_STATUSES = ['draft', 'scheduled', 'active', 'paused', 'auto_paused']

/** Il nome della prima campagna non conclusa che usa il template, o null. */
export async function campaignUsingTemplate(admin: SupabaseClient, templateId: string): Promise<string | null> {
  const { data, error } = await admin
    .from('whatsapp_cloud_campaigns')
    .select('name')
    .eq('template_id', templateId)
    .in('status', OPEN_STATUSES)
    .limit(1)
  if (error) throw new Error(`Cannot check WhatsApp campaigns: ${error.message}`)
  return (data?.[0]?.name as string | undefined) ?? null
}
