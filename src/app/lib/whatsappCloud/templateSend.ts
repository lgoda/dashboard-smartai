/**
 * Preparazione dell'invio di un template (TD6). Stato e struttura si leggono da Meta al momento dell'invio, che e' la
 * verita' (AC35); contenuto, valori di riserva e file dell'intestazione vengono dal registro dello studio. Costruisce
 * intestazione (testo o file), corpo, fine variabile dell'indirizzo e dato delle risposte rapide, e il testo
 * effettivamente inviato per l'archivio.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { graphFetch, type GraphError } from './graph'
import { isMediaHeader, mediaFits, type MediaKind } from './templateContent'
import { SEND_LINK_SECONDS, signedLink } from './templateMedia'
import { cleanParameter, contentFromMeta, sendComponents, sendSlots, unsupportedReason, variableNameFor, type MetaTemplate } from './templateModel'
import { loadTemplate, type TemplateRow } from './templates'

export type TemplateVariables = Record<string, string> | string[]

/** Il template da inviare: dal registro (`id`) o, come nella fase 1, per nome e lingua. */
export type TemplateChoice = { id?: string | null; name?: string | null; language?: string | null; variables?: TemplateVariables }

export type PreparedTemplate =
  | {
      ok: true
      category: string
      text: string
      templateId: string | null
      name: string
      language: string
      payload: { name: string; language: { code: string }; components?: unknown[] }
    }
  | { ok: false; status: number; code: string; error: string; graphError?: GraphError }

type ListedForSend = MetaTemplate & { status: string; category: string }

const fail = (status: number, code: string, error: string, graphError?: GraphError): PreparedTemplate => ({ ok: false, status, code, error, graphError })

async function findTemplate(token: string, wabaId: string, name: string, language: string) {
  const result = await graphFetch<{ data?: ListedForSend[] }>(`/${wabaId}/message_templates`, {
    token,
    query: { name, fields: 'id,name,language,status,category,parameter_format,components', limit: '50' },
  })
  if (!result.ok) return result
  return { ok: true as const, data: (result.data.data ?? []).find((t) => t.name === name && t.language === language) ?? null }
}

/** I valori come li manda il chiamante, per nome di variabile dello studio (le chiavi numeriche sono del corpo). */
function valuesByName(variables: TemplateVariables | undefined): Record<string, string> {
  if (!variables) return {}
  const entries = Array.isArray(variables) ? variables.map((value, index) => [String(index + 1), value] as const) : Object.entries(variables)
  return Object.fromEntries(entries.map(([key, value]) => [/^\d+$/.test(key) ? variableNameFor('body', key) : key, String(value ?? '')]))
}

async function registryRow(admin: SupabaseClient, wabaId: string, choice: TemplateChoice): Promise<TemplateRow | null> {
  if (choice.id) return loadTemplate(admin, wabaId, choice.id)
  if (!choice.name || !choice.language) return null
  const { data, error } = await admin
    .from('whatsapp_cloud_templates')
    .select('id')
    .eq('waba_id', wabaId)
    .eq('name', choice.name)
    .eq('language', choice.language)
    .neq('status', 'deleted')
    .maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp template: ${error.message}`)
  return data ? loadTemplate(admin, wabaId, data.id as string) : null
}

export async function prepareTemplate(
  admin: SupabaseClient,
  token: string,
  wabaId: string,
  choice: TemplateChoice,
  contactName: string | null
): Promise<PreparedTemplate> {
  const row = await registryRow(admin, wabaId, choice)
  if (choice.id && !row) return fail(404, 'template_not_found', 'Template non trovato.')
  const name = row?.name ?? choice.name
  const language = row?.language ?? choice.language
  if (!name || !language) return fail(409, 'template_not_sent', 'Il template non è ancora stato mandato a Meta.')

  const found = await findTemplate(token, wabaId, name, language)
  if (!found.ok) return fail(502, 'template_lookup_failed', 'Non sono riuscito a leggere il template da Meta.', found.error)
  const template = found.data
  if (!template) return fail(404, 'template_not_found', 'Il template non esiste su Meta in questa lingua.')
  if (template.status !== 'APPROVED') return fail(409, 'template_not_approved', 'Il template non è approvato da Meta in questo momento: non si può inviare.')
  const reason = unsupportedReason(template)
  if (reason) return fail(409, 'template_unsupported', reason)

  const content = row?.content ?? contentFromMeta(template)
  const given = valuesByName(choice.variables)
  const values: Record<string, string> = {}
  for (const slot of sendSlots(content)) {
    const value = cleanParameter(given[slot.name] ?? '') || (slot.source === 'contact_name' ? cleanParameter(contactName ?? '') : '') || cleanParameter(slot.fallback)
    if (!value) return fail(400, 'empty_variable', `Manca il valore di «${slot.label}»: compilalo prima di inviare.`)
    values[slot.name] = value
  }

  let media = null
  if (isMediaHeader(content.header)) {
    if (!row?.media_path || !mediaFits(content.header, row.media_mime)) {
      return fail(409, 'media_missing', "Il template ha un file nell'intestazione: caricalo nello studio prima di inviare.")
    }
    media = { kind: content.header.type as MediaKind, link: await signedLink(admin, row.media_path, SEND_LINK_SECONDS), filename: row.media_name }
  }

  const built = sendComponents(template, content, values, media)
  const empty = built.components.some((component) =>
    ((component.parameters as Array<{ type: string; text?: string }>) ?? []).some((p) => p.type === 'text' && !p.text)
  )
  if (empty) return fail(400, 'empty_variable', 'Una variabile del template è vuota: compilala prima di inviare.')

  return {
    ok: true,
    category: template.category,
    text: built.text,
    templateId: row?.id ?? null,
    name,
    language,
    payload: { name, language: { code: language }, ...(built.components.length ? { components: built.components } : {}) },
  }
}
