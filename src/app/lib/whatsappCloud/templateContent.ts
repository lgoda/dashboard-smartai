/**
 * Il template come lo scrive lo studio: tipi e limiti condivisi da regole, modello, server e browser. Puro: nessun
 * accesso a rete o database, importabile anche dai componenti client.
 */

export type TemplateCategory = 'MARKETING' | 'UTILITY'
export type MediaKind = 'image' | 'video' | 'document'

export type TemplateHeader = { type: 'none' } | { type: 'text'; text: string } | { type: MediaKind }

/** `optout` e' una risposta rapida con testo fisso, riconosciuta come disiscrizione. `variable` rende variabile la fine dell'indirizzo. */
export type TemplateButton =
  | { type: 'quick_reply'; text: string }
  | { type: 'optout'; text: string }
  | { type: 'url'; text: string; url: string; variable?: string | null }
  | { type: 'phone'; text: string; phone: string }

/** `contact_name` si riempie dal nome del contatto; `custom` dal valore dato all'invio (fase 3: colonna dell'import). */
export type TemplateVariable = { name: string; source: 'contact_name' | 'custom'; example: string; fallback: string }

export type TemplateContent = {
  category: TemplateCategory
  language: string
  header: TemplateHeader
  body: string
  footer: string
  buttons: TemplateButton[]
  variables: TemplateVariable[]
}

export const LIMITS = {
  title: 100,
  header: 60,
  body: 1024,
  footer: 60,
  buttonText: 25,
  url: 2000,
  phone: 20,
  buttons: 3,
  urlButtons: 2,
  phoneButtons: 1,
  /** Parole fisse richieste per ogni variabile del corpo: soglia prudente, Meta non pubblica la sua. */
  wordsPerVariable: 3,
} as const

export const LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'it', label: 'Italiano' },
  { code: 'en', label: 'Inglese' },
  { code: 'en_US', label: 'Inglese (USA)' },
  { code: 'de', label: 'Tedesco' },
  { code: 'fr', label: 'Francese' },
  { code: 'es', label: 'Spagnolo' },
]

const MB = 1024 * 1024
export const MEDIA_RULES: Record<MediaKind, { mimes: string[]; maxBytes: number; label: string }> = {
  image: { mimes: ['image/jpeg', 'image/png'], maxBytes: 5 * MB, label: 'immagine JPEG o PNG fino a 5 MB' },
  video: { mimes: ['video/mp4'], maxBytes: 16 * MB, label: 'video MP4 fino a 16 MB' },
  document: { mimes: ['application/pdf'], maxBytes: 16 * MB, label: 'documento PDF fino a 16 MB' },
}

export const OPTOUT_LABEL = 'Non voglio più messaggi'
export const CONTACT_NAME_VARIABLE = 'nome'

export const CATEGORY_LABELS: Record<string, string> = { MARKETING: 'Marketing', UTILITY: 'Utilità', AUTHENTICATION: 'Autenticazione' }

/** Stati del registro come li legge il cliente. */
export const STATUS_LABELS: Record<string, string> = {
  draft: 'Bozza',
  pending: 'In revisione',
  approved: 'Approvato',
  rejected: 'Rifiutato',
  paused: 'In pausa',
  disabled: 'Disattivato',
  in_appeal: 'Ricorso in corso',
  limit_exceeded: 'Oltre il limite',
  pending_deletion: 'In eliminazione',
  deleted: 'Eliminato',
  archived: 'Archiviato',
}

export const QUALITY_LABELS: Record<string, string> = { green: 'Alta', yellow: 'Media', red: 'Bassa', unknown: 'Non ancora valutata' }

/** Segnaposto valido dello studio: `{{nome_variabile}}`. */
export const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g
/** Qualunque cosa tra doppie graffe, valida o no. */
export const ANY_PLACEHOLDER = /\{\{([^}]*)\}\}/g

export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1])
}

export const isMediaHeader = (header: TemplateHeader): header is { type: MediaKind } =>
  header.type === 'image' || header.type === 'video' || header.type === 'document'

/** Il file legato al template e' del tipo che l'intestazione chiede: un JPEG non vale per un'intestazione video. */
export function mediaFits(header: TemplateHeader, mime: string | null): boolean {
  return isMediaHeader(header) && !!mime && MEDIA_RULES[header.type].mimes.includes(mime)
}

export function emptyContent(category: TemplateCategory = 'MARKETING'): TemplateContent {
  return { category, language: 'it', header: { type: 'none' }, body: '', footer: '', buttons: [], variables: [] }
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')

function parseButton(value: unknown): TemplateButton | null {
  const b = (value ?? {}) as Record<string, unknown>
  const label = text(b.text, 100)
  if (b.type === 'quick_reply') return { type: 'quick_reply', text: label }
  if (b.type === 'optout') return { type: 'optout', text: OPTOUT_LABEL }
  if (b.type === 'url') return { type: 'url', text: label, url: text(b.url, 2100), variable: typeof b.variable === 'string' && b.variable ? text(b.variable, 60) : null }
  if (b.type === 'phone') return { type: 'phone', text: label, phone: text(b.phone, 40) }
  return null
}

/**
 * Il contenuto mandato dal browser, ridotto alla forma dello studio: tipi sconosciuti scartati, testi troncati
 * oltre ogni limite utile. Non sostituisce i controlli di `checkTemplate`, che restano all'invio a Meta.
 */
export function parseContent(value: unknown): TemplateContent {
  const c = (value ?? {}) as Record<string, unknown>
  const h = (c.header ?? {}) as Record<string, unknown>
  const header: TemplateHeader =
    h.type === 'text' ? { type: 'text', text: text(h.text, 200) }
      : h.type === 'image' || h.type === 'video' || h.type === 'document' ? { type: h.type }
        : { type: 'none' }
  const buttons = (Array.isArray(c.buttons) ? c.buttons : []).slice(0, 10).map(parseButton).filter((b): b is TemplateButton => b !== null)
  const variables = (Array.isArray(c.variables) ? c.variables : []).slice(0, 30).map((v): TemplateVariable => {
    const variable = (v ?? {}) as Record<string, unknown>
    return {
      name: text(variable.name, 60),
      source: variable.source === 'contact_name' ? 'contact_name' : 'custom',
      example: text(variable.example, 500),
      fallback: text(variable.fallback, 500),
    }
  })
  return {
    category: c.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
    language: text(c.language, 10) || 'it',
    header,
    body: text(c.body, 2000),
    footer: text(c.footer, 200),
    buttons,
    variables,
  }
}
