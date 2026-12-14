/** Forme delle risposte delle rotte dello studio dei template, lette dalle pagine. */

import type { TemplateRow } from '@/app/lib/whatsappCloud/templates'

export type StudioTemplate = TemplateRow

export type StudioAccount = {
  last_attempt_at: string | null
  last_success_at: string | null
  template_count: number
  template_cap: number
} | null

export type StudioConnection = { id: string; wabaId: string; status: string; phone: string | null }

export type StudioList = { templates: StudioTemplate[]; account: StudioAccount; connection: StudioConnection }

export type StudioSync = StudioList & { synced: boolean; error: string | null }

/** Problema restituito dal server, con il campo a cui si riferisce. */
export type FieldProblem = { field: string; message: string }

export const studioPath = (connectionId: string, templateId?: string) =>
  `/dashboard/whatsapp-business/${connectionId}/template${templateId ? `/${templateId}` : ''}`

export const templatesApi = (templateId?: string) => `/api/whatsapp-business/templates${templateId ? `/${templateId}` : ''}`

/** Un template si puo' inviare: approvato, supportato, non sostituito da una versione piu' recente. */
export const isSendable = (t: StudioTemplate) => t.status === 'approved' && t.supported && !t.superseded_at
