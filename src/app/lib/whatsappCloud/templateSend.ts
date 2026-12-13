/**
 * Invio di un template gia' approvato su Meta, senza registro locale (arriva con la fase dei template): categoria
 * e struttura si leggono da Meta al momento dell'invio. In questa fase solo variabili del corpo; intestazioni con
 * dati o media e pulsanti con indirizzo variabile restano alla fase dei template.
 */

import { graphFetch, type GraphError } from './graph'

type Component = { type?: string; format?: string; text?: string; buttons?: Array<{ type?: string; url?: string }> }

type MetaTemplate = {
  name: string
  language: string
  status: string
  category: string
  parameter_format?: 'POSITIONAL' | 'NAMED'
  components?: Component[]
}

export type TemplateVariables = Record<string, string> | string[]

export type PreparedTemplate =
  | {
      ok: true
      category: string
      text: string
      payload: { name: string; language: { code: string }; components?: unknown[] }
    }
  | { ok: false; status: number; code: string; error: string; graphError?: GraphError }

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1])
}

function valueFor(variables: TemplateVariables, name: string): string {
  const raw = Array.isArray(variables) ? variables[Number(name) - 1] : variables[name]
  // Le variabili arrivano dal corpo della richiesta: un numero o un valore assente diventano testo.
  return String(raw ?? '').replace(/\s+/g, ' ').trim()
}

function unsupported(components: Component[]): boolean {
  return components.some(
    (c) =>
      (c.type === 'HEADER' && (c.format !== 'TEXT' || placeholders(c.text ?? '').length > 0)) ||
      (c.type === 'BUTTONS' && (c.buttons ?? []).some((b) => (b.url ?? '').includes('{{') || b.type === 'COPY_CODE' || b.type === 'OTP'))
  )
}

async function findTemplate(token: string, wabaId: string, name: string, language: string) {
  const result = await graphFetch<{ data?: MetaTemplate[] }>(`/${wabaId}/message_templates`, {
    token,
    query: { name, fields: 'name,language,status,category,parameter_format,components', limit: '50' },
  })
  if (!result.ok) return result
  const template = (result.data.data ?? []).find((t) => t.name === name && t.language === language) ?? null
  return { ok: true as const, data: template }
}

export async function prepareTemplate(
  token: string,
  wabaId: string,
  name: string,
  language: string,
  variables: TemplateVariables
): Promise<PreparedTemplate> {
  const found = await findTemplate(token, wabaId, name, language)
  if (!found.ok) return { ok: false, status: 502, code: 'template_lookup_failed', error: 'Non sono riuscito a leggere il template da Meta.', graphError: found.error }
  const template = found.data
  if (!template) return { ok: false, status: 404, code: 'template_not_found', error: 'Il template non esiste in questa lingua sul numero scelto.' }
  if (template.status !== 'APPROVED') return { ok: false, status: 409, code: 'template_not_approved', error: 'Il template non è approvato da Meta.' }

  const components = template.components ?? []
  if (unsupported(components)) {
    return { ok: false, status: 409, code: 'template_unsupported', error: "Questo template ha un'intestazione o pulsanti con dati: si potrà inviare con la gestione dei template." }
  }
  const bodyText = components.find((c) => c.type === 'BODY')?.text ?? ''
  const names = placeholders(bodyText)
  const values = names.map((n) => valueFor(variables, n))
  if (values.some((v) => v === '')) {
    return { ok: false, status: 400, code: 'empty_variable', error: 'Una variabile del template è vuota: compilarla prima di inviare.' }
  }

  const named = template.parameter_format === 'NAMED'
  const parameters = names.map((n, i) => (named ? { type: 'text', parameter_name: n, text: values[i] } : { type: 'text', text: values[i] }))
  const text = names.reduce((acc, n, i) => acc.replace(new RegExp(`\\{\\{\\s*${n}\\s*\\}\\}`, 'g'), () => values[i]), bodyText)
  return {
    ok: true,
    category: template.category,
    text,
    payload: {
      name: template.name,
      language: { code: template.language },
      ...(parameters.length > 0 ? { components: [{ type: 'body', parameters }] } : {}),
    },
  }
}
