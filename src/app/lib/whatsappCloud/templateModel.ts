/**
 * Traduzioni tra il template dello studio e i formati di Meta: richiesta di creazione (variabili con nome, esempi,
 * pulsanti in due gruppi), lettura dei template di Meta (anche creati altrove, con variabili numerate), nome tecnico,
 * anteprima e componenti d'invio. Puro: nessun accesso a rete o database.
 */

import {
  ANY_PLACEHOLDER,
  CONTACT_NAME_VARIABLE,
  OPTOUT_LABEL,
  isMediaHeader,
  placeholdersIn,
  type MediaKind,
  type TemplateButton,
  type TemplateCategory,
  type TemplateContent,
  type TemplateVariable,
} from './templateContent'

export type MetaButton = { type?: string; text?: string; url?: string; phone_number?: string; example?: string[] }
export type MetaComponent = { type?: string; format?: string; text?: string; example?: Record<string, unknown>; buttons?: MetaButton[] }
export type MetaTemplate = {
  id?: string
  name: string
  language: string
  status?: string
  category?: string
  parameter_format?: string
  components?: MetaComponent[]
}

/** Dato del pulsante di disiscrizione: una parola di disiscrizione, riconosciuta anche senza la scritta. */
const OPTOUT_PAYLOAD = 'STOP'
const SUPPORTED_COMPONENTS = new Set(['HEADER', 'BODY', 'FOOTER', 'BUTTONS'])
const SUPPORTED_HEADERS = new Set(['TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT'])
const SUPPORTED_BUTTONS = new Set(['QUICK_REPLY', 'URL', 'PHONE_NUMBER'])

// ---------------------------------------------------------------- nomi tecnici

/** Dal titolo: minuscole senza accenti, `_` al posto del resto, al massimo 60 caratteri. */
export function technicalName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
    .replace(/_+$/g, '')
  return slug || 'template'
}

/** Il primo nome libero: `base`, poi `base_2`, `base_3`... */
export function nextFreeName(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}_${n}`)) return `${base}_${n}`
}

/** Il nome di una versione: la prima tiene il nome base, le successive aggiungono `_v<n>`. */
export function versionName(firstName: string, version: number): string {
  return version <= 1 ? firstName : `${firstName.replace(/_v\d+$/, '')}_v${version}`
}

// ---------------------------------------------------------------- pulsanti in due gruppi

const isQuickReply = (button: TemplateButton) => button.type === 'quick_reply' || button.type === 'optout'

/** Prima le risposte rapide, poi indirizzi e chiamata: Meta non accetta i due gruppi alternati. */
export function orderedButtons(buttons: TemplateButton[]): TemplateButton[] {
  return [...buttons.filter(isQuickReply), ...buttons.filter((button) => !isQuickReply(button))]
}

// ---------------------------------------------------------------- richiesta di creazione

const exampleOf = (content: TemplateContent, name: string) => content.variables.find((v) => v.name === name)?.example.trim() ?? ''

function namedExamples(content: TemplateContent, text: string) {
  return [...new Set(placeholdersIn(text))].map((name) => ({ param_name: name, example: exampleOf(content, name) }))
}

function headerComponent(content: TemplateContent, mediaHandle: string | null): MetaComponent | null {
  const header = content.header
  if (isMediaHeader(header)) return { type: 'HEADER', format: header.type.toUpperCase(), example: { header_handle: [mediaHandle ?? ''] } }
  if (header.type !== 'text' || !header.text.trim()) return null
  const text = header.text.trim()
  const params = namedExamples(content, text)
  return { type: 'HEADER', format: 'TEXT', text, ...(params.length ? { example: { header_text_named_params: params } } : {}) }
}

function metaButton(content: TemplateContent, button: TemplateButton): MetaButton {
  if (button.type === 'url') {
    const url = button.url.trim()
    if (!button.variable) return { type: 'URL', text: button.text.trim(), url }
    return { type: 'URL', text: button.text.trim(), url: `${url}{{1}}`, example: [`${url}${encodeURI(exampleOf(content, button.variable))}`] }
  }
  if (button.type === 'phone') return { type: 'PHONE_NUMBER', text: button.text.trim(), phone_number: button.phone.replace(/[\s.-]/g, '') }
  return { type: 'QUICK_REPLY', text: button.text.trim() }
}

/** I componenti come li vuole Meta alla creazione e alla modifica. `mediaHandle`: riferimento del file d'esempio. */
export function metaComponents(content: TemplateContent, mediaHandle: string | null = null): MetaComponent[] {
  const body = content.body.trim()
  const bodyParams = namedExamples(content, body)
  const components: Array<MetaComponent | null> = [
    headerComponent(content, mediaHandle),
    { type: 'BODY', text: body, ...(bodyParams.length ? { example: { body_text_named_params: bodyParams } } : {}) },
    content.footer.trim() ? { type: 'FOOTER', text: content.footer.trim() } : null,
    content.buttons.length ? { type: 'BUTTONS', buttons: orderedButtons(content.buttons).map((button) => metaButton(content, button)) } : null,
  ]
  return components.filter((component): component is MetaComponent => component !== null)
}

export function createRequest(content: TemplateContent, name: string, mediaHandle: string | null = null) {
  return {
    name,
    language: content.language,
    category: content.category,
    parameter_format: 'named',
    components: metaComponents(content, mediaHandle),
  }
}

// ---------------------------------------------------------------- lettura dei template di Meta

/** Perche' un template di Meta non si puo' usare dalla dashboard, o null se si puo'. */
export function unsupportedReason(template: MetaTemplate): string | null {
  if (template.category === 'AUTHENTICATION') return 'Template di autenticazione: non gestito dalla dashboard.'
  for (const component of template.components ?? []) {
    const type = component.type ?? ''
    if (!SUPPORTED_COMPONENTS.has(type)) return `Contiene un elemento non gestito (${type.toLowerCase() || 'sconosciuto'}).`
    if (type === 'HEADER' && !SUPPORTED_HEADERS.has(component.format ?? '')) return "Intestazione di un tipo non gestito (per esempio posizione o GIF)."
    if (type === 'BUTTONS' && (component.buttons ?? []).some((button) => !SUPPORTED_BUTTONS.has(button.type ?? ''))) {
      return 'Contiene pulsanti non gestiti (per esempio copia codice, catalogo o Flow).'
    }
  }
  return null
}

const part = (template: MetaTemplate, type: string) => template.components?.find((component) => component.type === type)
const tokensIn = (text: string) => [...text.matchAll(ANY_PLACEHOLDER)].map((match) => match[1].trim())
const isPositional = (token: string) => /^\d+$/.test(token)
const letter = (n: number) => String.fromCharCode(96 + Math.min(Math.max(n, 1), 26))

/** Il nome di variabile dello studio per un segnaposto di Meta: quelli con nome restano, i numerati diventano var_a... */
export function variableNameFor(place: 'header' | 'body', token: string): string {
  if (!isPositional(token)) return token
  return place === 'header' ? 'intestazione' : `var_${letter(Number(token))}`
}

function toStudioText(place: 'header' | 'body', text: string): string {
  return text.replace(ANY_PLACEHOLDER, (_match, token: string) => `{{${variableNameFor(place, token.trim())}}}`)
}

/** Gli esempi di Meta, per nome di variabile dello studio. */
function metaExamples(component: MetaComponent | undefined, place: 'header' | 'body'): Record<string, string> {
  const example = (component?.example ?? {}) as Record<string, unknown>
  const named = (example[`${place}_text_named_params`] ?? []) as Array<{ param_name?: string; example?: string }>
  const examples: Record<string, string> = {}
  for (const param of named) if (param.param_name) examples[param.param_name] = param.example ?? ''
  const positional = example[`${place}_text`]
  const values = (place === 'body' ? (positional as string[][] | undefined)?.[0] : (positional as string[] | undefined)) ?? []
  values.forEach((value, index) => { examples[variableNameFor(place, String(index + 1))] = value })
  return examples
}

function studioButtons(template: MetaTemplate, examples: Record<string, string>): TemplateButton[] {
  return (part(template, 'BUTTONS')?.buttons ?? []).map((button, index): TemplateButton => {
    const text = button.text ?? ''
    if (button.type === 'PHONE_NUMBER') return { type: 'phone', text, phone: button.phone_number ?? '' }
    if (button.type === 'URL') {
      const url = button.url ?? ''
      if (!url.includes('{{')) return { type: 'url', text, url }
      const base = url.replace(/\{\{[^}]*\}\}$/, '')
      const variable = `link_${letter(index + 1)}`
      const sample = button.example?.[0] ?? ''
      examples[variable] = sample.startsWith(base) ? decodeURI(sample.slice(base.length)) : sample
      return { type: 'url', text, url: base, variable }
    }
    return text === OPTOUT_LABEL ? { type: 'optout', text } : { type: 'quick_reply', text }
  })
}

/**
 * Un template di Meta come contenuto dello studio: per l'anteprima, la duplicazione e l'invio dei template creati
 * altrove. Le variabili numerate prendono un nome di sole lettere (var_a, intestazione, link_a); i valori di riserva restano vuoti.
 */
export function contentFromMeta(template: MetaTemplate): TemplateContent {
  const header = part(template, 'HEADER')
  const body = part(template, 'BODY')
  const examples = { ...metaExamples(header, 'header'), ...metaExamples(body, 'body') }
  const format = header?.format ?? ''
  const buttons = studioButtons(template, examples)
  const content: TemplateContent = {
    category: (template.category === 'UTILITY' ? 'UTILITY' : 'MARKETING') as TemplateCategory,
    language: template.language,
    header: !header
      ? { type: 'none' }
      : format === 'TEXT'
        ? { type: 'text', text: toStudioText('header', header.text ?? '') }
        : { type: format.toLowerCase() as MediaKind },
    body: toStudioText('body', body?.text ?? ''),
    footer: part(template, 'FOOTER')?.text ?? '',
    buttons,
    variables: [],
  }
  const names = [
    ...(content.header.type === 'text' ? placeholdersIn(content.header.text) : []),
    ...placeholdersIn(content.body),
    ...buttons.flatMap((button) => (button.type === 'url' && button.variable ? [button.variable] : [])),
  ]
  content.variables = [...new Set(names)].map((name): TemplateVariable => ({
    name,
    source: name === CONTACT_NAME_VARIABLE ? 'contact_name' : 'custom',
    example: examples[name] ?? '',
    fallback: '',
  }))
  return content
}

// ---------------------------------------------------------------- anteprima

export type PreviewButton = { text: string; kind: 'reply' | 'url' | 'phone' }
export type TemplatePreview = {
  header: { kind: 'none' } | { kind: 'text'; text: string } | { kind: MediaKind }
  body: string
  footer: string
  buttons: PreviewButton[]
}

export function fill(text: string, values: Record<string, string>): string {
  return text.replace(ANY_PLACEHOLDER, (match, token: string) => values[token.trim()] || match)
}

/** Come apparira' su WhatsApp, con i valori dati (o gli esempi) al posto delle variabili. */
export function previewOf(content: TemplateContent, values?: Record<string, string>): TemplatePreview {
  const shown = values ?? Object.fromEntries(content.variables.map((variable) => [variable.name, variable.example]))
  const header = content.header
  return {
    header: isMediaHeader(header) ? { kind: header.type } : header.type === 'text' ? { kind: 'text', text: fill(header.text, shown) } : { kind: 'none' },
    body: fill(content.body, shown),
    footer: content.footer,
    buttons: orderedButtons(content.buttons).map((button) => ({
      text: button.text,
      kind: button.type === 'url' ? 'url' : button.type === 'phone' ? 'phone' : 'reply',
    })),
  }
}

// ---------------------------------------------------------------- invio

/** Una variabile da riempire all'invio, con cio' che serve all'interfaccia per chiederla. */
export type SendSlot = { name: string; label: string; source: 'contact_name' | 'custom'; example: string; fallback: string }

/** Le variabili da riempire per inviare il template, nell'ordine in cui compaiono. */
export function sendSlots(content: TemplateContent): SendSlot[] {
  const buttons = orderedButtons(content.buttons)
  return content.variables.map((variable) => {
    const button = buttons.find((b) => b.type === 'url' && b.variable === variable.name)
    const label = variable.source === 'contact_name'
      ? 'Nome del contatto'
      : button
        ? `Fine dell'indirizzo del pulsante «${button.text}»`
        : variable.name === 'intestazione'
          ? "Variabile dell'intestazione"
          : /^var_[a-z]$/.test(variable.name)
            ? `Variabile ${variable.name.charCodeAt(4) - 96}`
            : variable.name.replace(/_/g, ' ')
    return { name: variable.name, label, source: variable.source, example: variable.example, fallback: variable.fallback }
  })
}

/** Meta rifiuta a capo, tabulazioni e spazi multipli nei parametri. */
export function cleanParameter(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export type SendMedia = { kind: MediaKind; link: string; filename?: string | null }

function textParams(text: string, place: 'header' | 'body', named: boolean, values: Record<string, string>) {
  const tokens = [...new Set(tokensIn(text))]
  const ordered = named ? tokens : tokens.sort((a, b) => Number(a) - Number(b))
  return ordered.map((token) => {
    const value = values[variableNameFor(place, token)] ?? ''
    return named ? { type: 'text', parameter_name: token, text: value } : { type: 'text', text: value }
  })
}

/**
 * I componenti d'invio per un template di Meta, con i valori gia' risolti per nome di variabile dello studio.
 * `content` e' quello del registro: da li' viene la variabile della fine di un indirizzo. Ritorna anche il testo
 * effettivamente inviato, per l'archivio.
 */
export function sendComponents(template: MetaTemplate, content: TemplateContent, values: Record<string, string>, media: SendMedia | null) {
  const named = template.parameter_format === 'NAMED'
  const components: Array<Record<string, unknown>> = []
  const header = part(template, 'HEADER')
  const body = part(template, 'BODY')
  let headerText = ''
  if (header?.format === 'TEXT' && header.text) {
    headerText = fill(toStudioText('header', header.text), values)
    const params = textParams(header.text, 'header', named, values)
    if (params.length) components.push({ type: 'header', parameters: params })
  } else if (header && media) {
    const file = media.kind === 'document' ? { link: media.link, ...(media.filename ? { filename: media.filename } : {}) } : { link: media.link }
    components.push({ type: 'header', parameters: [{ type: media.kind, [media.kind]: file }] })
  }
  const bodyParams = textParams(body?.text ?? '', 'body', named, values)
  if (bodyParams.length) components.push({ type: 'body', parameters: bodyParams })

  const studioButtons = orderedButtons(content.buttons)
  ;(part(template, 'BUTTONS')?.buttons ?? []).forEach((button, index) => {
    if (button.type === 'URL' && (button.url ?? '').includes('{{')) {
      const studio = studioButtons[index]
      const name = studio?.type === 'url' && studio.variable ? studio.variable : `link_${letter(index + 1)}`
      components.push({ type: 'button', sub_type: 'url', index: String(index), parameters: [{ type: 'text', text: encodeURI(values[name] ?? '') }] })
    } else if (button.type === 'QUICK_REPLY') {
      const payload = button.text === OPTOUT_LABEL ? OPTOUT_PAYLOAD : button.text ?? ''
      components.push({ type: 'button', sub_type: 'quick_reply', index: String(index), parameters: [{ type: 'payload', payload }] })
    }
  })

  const bodyText = fill(toStudioText('body', body?.text ?? ''), values)
  const footer = part(template, 'FOOTER')?.text ?? ''
  const text = [headerText, bodyText, footer].filter(Boolean).join('\n\n')
  return { components, text }
}
