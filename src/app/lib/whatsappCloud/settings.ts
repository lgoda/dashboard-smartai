/**
 * Impostazioni WhatsApp del cliente. Senza riga valgono i valori predefiniti della spec.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_OPTOUT_CONFIRMATION } from './optOut'

export type WhatsAppSettings = {
  optoutKeywords: string[]
  optoutConfirmation: string
  messageRetentionMonths: number
  mediaRetentionDays: number
}

export const DEFAULT_SETTINGS: WhatsAppSettings = {
  optoutKeywords: [],
  optoutConfirmation: DEFAULT_OPTOUT_CONFIRMATION,
  messageRetentionMonths: 12,
  mediaRetentionDays: 90,
}

type SettingsRow = {
  optout_keywords: string[]
  optout_confirmation: string | null
  message_retention_months: number
  media_retention_days: number
}

export async function getSettings(admin: SupabaseClient, userId: string): Promise<WhatsAppSettings> {
  const { data, error } = await admin
    .from('whatsapp_cloud_settings')
    .select('optout_keywords, optout_confirmation, message_retention_months, media_retention_days')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp settings: ${error.message}`)
  const row = data as SettingsRow | null
  if (!row) return DEFAULT_SETTINGS
  return {
    optoutKeywords: row.optout_keywords,
    optoutConfirmation: row.optout_confirmation?.trim() || DEFAULT_OPTOUT_CONFIRMATION,
    messageRetentionMonths: row.message_retention_months,
    mediaRetentionDays: row.media_retention_days,
  }
}

export async function saveSettings(admin: SupabaseClient, userId: string, settings: WhatsAppSettings) {
  const { error } = await admin.from('whatsapp_cloud_settings').upsert({
    user_id: userId,
    optout_keywords: settings.optoutKeywords,
    optout_confirmation: settings.optoutConfirmation,
    message_retention_months: settings.messageRetentionMonths,
    media_retention_days: settings.mediaRetentionDays,
  })
  if (error) throw new Error(`Cannot save WhatsApp settings: ${error.message}`)
}
