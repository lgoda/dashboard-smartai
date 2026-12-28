/** Forme delle risposte delle rotte della casella delle conversazioni. */

import type { ConversationFilter, ConversationItem } from '@/app/lib/whatsappCloud/conversations'
import type { Contact, LogMessage, MediaStatus } from '../types'

export type { ConversationFilter, ConversationItem }

export type ChatMedia = { id: string; status: MediaStatus; mime_type: string | null; file_name: string | null; size_bytes: number | null; url: string | null }

export type ChatMessage = Omit<LogMessage, 'contact' | 'media' | 'details'> & {
  wamid: string | null
  updated_at: string
  campaign_id: string | null
  campaign: { id: string; name: string } | null
  details: {
    template?: { name?: string | null; language?: string | null }
    context?: { id?: string; from?: string }
    messageId?: string
    latitude?: unknown
    longitude?: unknown
    payload?: string | null
    fileName?: string | null
    declaredType?: string | null
    edited?: boolean
  } | null
  media: ChatMedia | ChatMedia[] | null
}

export type ListPage = {
  conversations: ConversationItem[]
  nextBefore: string | null
  cursor: string
  campaign: { id: string; name: string } | null
  freeForm: { sent: number; free: number }
}

export type ConversationState = { id: string; last_inbound_at: string | null; unread_count: number; campaign_id: string | null } | null

export type ContactCampaign = { campaignId: string; name: string; status: string; sentAt: string | null; repliedAt: string | null; optedOutAt: string | null }

export type ConversationPage = {
  messages: ChatMessage[]
  nextBefore: string | null
  cursor: string
  contact?: Contact
  conversation?: ConversationState
  excluded?: boolean
  campaigns?: ContactCampaign[]
}

export type SyncPage = {
  conversations: ConversationItem[]
  cursor: string
  messages: ChatMessage[]
  messagesCursor: string | null
  unread: number
}

/** Evento della finestra: i non letti sono cambiati, il menu ricarica il contatore. */
export const CONVERSATIONS_CHANGED = 'whatsapp-conversations-changed'
