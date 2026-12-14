/**
 * Le regole di Meta controllate prima di mandare un template (spec AC6-AC13), con i problemi in italiano e il campo
 * a cui si riferiscono. I problemi bloccano "Manda a Meta"; gli avvisi no (quello sul Marketing senza disiscrizione
 * chiede una conferma). Puro: lo usano l'editor nel browser e il server prima di ogni invio.
 */

import {
  ANY_PLACEHOLDER,
  LANGUAGES,
  LIMITS,
  MEDIA_RULES,
  PLACEHOLDER,
  isMediaHeader,
  placeholdersIn,
  type MediaKind,
  type TemplateButton,
  type TemplateContent,
} from './templateContent'

/** `field`: title, category, language, header, media, body, footer, buttons, button:<i>, variable:<nome>. */
export type TemplateProblem = { field: string; message: string }
export type TemplateWarning = { code: 'marketing_without_optout' | 'promotional_utility' | 'authentication_like'; message: string }
export type TemplateCheck = { problems: TemplateProblem[]; warnings: TemplateWarning[] }

const EMOJI = /\p{Extended_Pictographic}/u
/** Non globale: `.test()` su una regex globale ricorda la posizione tra una chiamata e l'altra. */
const HAS_PLACEHOLDER = /\{\{[^}]*\}\}/
const FORMATTING = /[*_~`]/
const VARIABLE_NAME = /^[a-z_]+$/
const E164 = /^\+[1-9]\d{6,18}$/
const PROMO_WORDS = /\b(scont[oi]|offert[ae]|promo(zion[ei])?|gratis|saldi|coupon|black friday)\b|\d+\s?%/i
const AUTH_WORDS = /\b(codice di (verifica|accesso|sicurezza)|otp|password|pin)\b/i

const problem = (field: string, message: string): TemplateProblem => ({ field, message })

function placeholderProblems(field: string, what: string, text: string, known: Set<string>): TemplateProblem[] {
  const problems: TemplateProblem[] = []
  for (const match of text.matchAll(ANY_PLACEHOLDER)) {
    const name = match[1].trim()
    if (!VARIABLE_NAME.test(name)) problems.push(problem(field, `${what}: {{${name}}} non è una variabile valida. Inserire le variabili dall'elenco.`))
    else if (!known.has(name)) problems.push(problem(field, `${what}: la variabile {{${name}}} non esiste. Aggiungerla all'elenco delle variabili.`))
  }
  return problems
}

/** Parole fisse del corpo, senza le variabili. */
function fixedWords(body: string): number {
  return body.replace(PLACEHOLDER, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
}

function titleProblems(title: string): TemplateProblem[] {
  const value = title.trim()
  if (!value) return [problem('title', 'Dare un titolo al template.')]
  if (value.length > LIMITS.title) return [problem('title', `Il titolo supera i ${LIMITS.title} caratteri.`)]
  return []
}

function headerProblems(content: TemplateContent, known: Set<string>, hasMedia: boolean): TemplateProblem[] {
  const header = content.header
  if (isMediaHeader(header)) {
    return hasMedia ? [] : [problem('media', `Caricare il file dell'intestazione: ${MEDIA_RULES[header.type].label}.`)]
  }
  if (header.type !== 'text') return []
  const text = header.text.trim()
  const problems: TemplateProblem[] = []
  if (!text) problems.push(problem('header', "Scrivere il testo dell'intestazione o toglierla."))
  if (text.length > LIMITS.header) problems.push(problem('header', `L'intestazione supera i ${LIMITS.header} caratteri.`))
  if (/[\r\n]/.test(text)) problems.push(problem('header', "L'intestazione sta su una riga sola."))
  if (EMOJI.test(text) || FORMATTING.test(text.replace(PLACEHOLDER, ''))) {
    problems.push(problem('header', "L'intestazione non può contenere emoji o formattazione (* _ ~ `)."))
  }
  if (placeholdersIn(text).length > 1) problems.push(problem('header', "L'intestazione può contenere al massimo una variabile."))
  return [...problems, ...placeholderProblems('header', "Nell'intestazione", text, known)]
}

function bodyProblems(body: string, known: Set<string>): TemplateProblem[] {
  const text = body.trim()
  if (!text) return [problem('body', 'Scrivere il testo del messaggio.')]
  const problems: TemplateProblem[] = []
  if (text.length > LIMITS.body) problems.push(problem('body', `Il testo supera i ${LIMITS.body} caratteri (ora ${text.length}).`))
  if (/^\{\{/.test(text)) problems.push(problem('body', 'Meta non accetta un testo che inizia con una variabile: mettere una parola prima.'))
  if (/\}\}$/.test(text)) problems.push(problem('body', 'Meta non accetta un testo che finisce con una variabile: aggiungere una parola o un punto dopo.'))
  const variables = placeholdersIn(text).length
  if (variables > 0 && fixedWords(text) < variables * LIMITS.wordsPerVariable) {
    problems.push(problem('body', `Troppe variabili per un testo così breve: servono almeno ${variables * LIMITS.wordsPerVariable} parole fisse, ora ${fixedWords(text)}.`))
  }
  return [...problems, ...placeholderProblems('body', 'Nel testo', text, known)]
}

function footerProblems(footer: string): TemplateProblem[] {
  const text = footer.trim()
  if (!text) return []
  const problems: TemplateProblem[] = []
  if (text.length > LIMITS.footer) problems.push(problem('footer', `Il piè di pagina supera i ${LIMITS.footer} caratteri.`))
  if (/[\r\n]/.test(text)) problems.push(problem('footer', 'Il piè di pagina sta su una riga sola.'))
  if (HAS_PLACEHOLDER.test(text)) problems.push(problem('footer', 'Il piè di pagina non può contenere variabili.'))
  return problems
}

function urlProblem(button: Extract<TemplateButton, { type: 'url' }>, known: Set<string>): string | null {
  const url = button.url.trim()
  if (/\{\{/.test(url)) return "L'indirizzo non può contenere {{ }}: per la parte variabile usare l'opzione apposita."
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return "Scrivere un indirizzo completo, per esempio https://www.sito.it/pagina."
  }
  if (parsed.protocol !== 'https:') return "L'indirizzo deve iniziare con https://."
  if (url.length > LIMITS.url - (button.variable ? 200 : 0)) return "L'indirizzo è troppo lungo."
  if (button.variable && !known.has(button.variable)) return 'La parte variabile dell\'indirizzo usa una variabile che non esiste.'
  return null
}

function buttonProblem(button: TemplateButton, known: Set<string>): string | null {
  const label = button.text.trim()
  if (!label) return 'Ogni pulsante vuole la sua scritta.'
  if (label.length > LIMITS.buttonText) return `La scritta «${label}» supera i ${LIMITS.buttonText} caratteri.`
  if (/[\r\n]/.test(label) || EMOJI.test(label) || FORMATTING.test(label) || HAS_PLACEHOLDER.test(label)) {
    return `La scritta «${label}» deve essere testo semplice: niente emoji, formattazione o variabili.`
  }
  if (button.type === 'url') return urlProblem(button, known)
  if (button.type === 'phone') {
    const phone = button.phone.replace(/[\s.-]/g, '')
    if (!E164.test(phone) || phone.length > LIMITS.phone) return 'Scrivere il numero con il prefisso internazionale, per esempio +39 02 1234567.'
  }
  return null
}

function buttonsProblems(buttons: TemplateButton[], known: Set<string>): TemplateProblem[] {
  const problems: TemplateProblem[] = []
  const count = (type: TemplateButton['type']) => buttons.filter((button) => button.type === type).length
  if (buttons.length > LIMITS.buttons) problems.push(problem('buttons', `Al massimo ${LIMITS.buttons} pulsanti.`))
  if (count('url') > LIMITS.urlButtons) problems.push(problem('buttons', `Al massimo ${LIMITS.urlButtons} pulsanti con indirizzo.`))
  if (count('phone') > LIMITS.phoneButtons) problems.push(problem('buttons', 'Al massimo un pulsante di chiamata.'))
  if (count('optout') > 1) problems.push(problem('buttons', 'Un solo pulsante di disiscrizione.'))
  buttons.forEach((button, index) => {
    const found = buttonProblem(button, known)
    if (found) problems.push(problem(`button:${index}`, found))
  })
  const labels = buttons.map((button) => button.text.trim().toLowerCase()).filter(Boolean)
  if (new Set(labels).size !== labels.length) problems.push(problem('buttons', 'Due pulsanti hanno la stessa scritta: Meta li vuole diversi.'))
  return problems
}

function variableProblems(content: TemplateContent, used: Set<string>): TemplateProblem[] {
  const problems: TemplateProblem[] = []
  const seen = new Set<string>()
  for (const variable of content.variables) {
    const field = `variable:${variable.name}`
    if (!VARIABLE_NAME.test(variable.name)) problems.push(problem(field, `Il nome «${variable.name}» può contenere solo lettere minuscole e trattini bassi.`))
    if (seen.has(variable.name)) problems.push(problem(field, `Due variabili si chiamano «${variable.name}».`))
    seen.add(variable.name)
    if (!variable.example.trim()) problems.push(problem(field, `Dare un esempio per «${variable.name}»: Meta lo richiede.`))
    if (!variable.fallback.trim()) problems.push(problem(field, `Dare un valore di riserva per «${variable.name}»: si usa quando il dato manca.`))
    if (!used.has(variable.name)) problems.push(problem(field, `La variabile «${variable.name}» non è usata: inserirla nel testo o toglierla.`))
  }
  return problems
}

/** Le variabili usate da intestazione, corpo e pulsanti. */
export function usedVariables(content: TemplateContent): Set<string> {
  const used = new Set(placeholdersIn(content.body))
  if (content.header.type === 'text') for (const name of placeholdersIn(content.header.text)) used.add(name)
  for (const button of content.buttons) if (button.type === 'url' && button.variable) used.add(button.variable)
  return used
}

function warningsOf(content: TemplateContent): TemplateWarning[] {
  const text = [content.header.type === 'text' ? content.header.text : '', content.body, content.footer].join(' ')
  if (content.category === 'MARKETING') {
    return content.buttons.some((button) => button.type === 'optout')
      ? []
      : [{ code: 'marketing_without_optout', message: 'Per un template Marketing si consiglia il pulsante di disiscrizione: riduce blocchi e segnalazioni.' }]
  }
  const warnings: TemplateWarning[] = []
  if (PROMO_WORDS.test(text)) {
    warnings.push({ code: 'promotional_utility', message: 'Il testo sembra una promozione: Meta probabilmente lo approverà come Marketing, che costa di più.' })
  }
  if (AUTH_WORDS.test(text)) {
    warnings.push({ code: 'authentication_like', message: 'Il testo sembra un codice di accesso: Meta rifiuta i template che dovrebbero essere di autenticazione.' })
  }
  return warnings
}

export function checkTemplate(input: { title: string; content: TemplateContent; hasMedia: boolean }): TemplateCheck {
  const { content } = input
  const known = new Set(content.variables.map((variable) => variable.name))
  const problems = [
    ...titleProblems(input.title),
    ...(content.category === 'MARKETING' || content.category === 'UTILITY' ? [] : [problem('category', 'Scegliere Marketing o Utilità.')]),
    ...(LANGUAGES.some((language) => language.code === content.language) ? [] : [problem('language', 'Lingua non disponibile.')]),
    ...headerProblems(content, known, input.hasMedia),
    ...bodyProblems(content.body, known),
    ...footerProblems(content.footer),
    ...buttonsProblems(content.buttons, known),
    ...variableProblems(content, usedVariables(content)),
  ]
  return { problems, warnings: warningsOf(content) }
}

/** Perche' un template non si modifica: Meta non accetta modifiche in revisione, e un approvato vuole una nuova versione. */
export const LOCKS = {
  read_only: 'Template creato fuori dalla dashboard: duplicalo per modificarlo.',
  in_review: "Il template è in revisione e Meta non accetta modifiche: attendi l'esito o duplicalo.",
  needs_version: 'Il template è già su Meta: per cambiarlo crea una nuova versione.',
  not_editable: 'Questo template non si può più modificare: duplicalo.',
} as const
export type LockCode = keyof typeof LOCKS

/** Perche' il contenuto non si puo' cambiare, o null. Un rifiutato si corregge; un approvato vuole una nuova versione. */
export function editBlock(row: { source: string; status: string }): { error: string; code: LockCode } | null {
  const lock = (code: LockCode) => ({ error: LOCKS[code], code })
  if (row.source !== 'dashboard') return lock('read_only')
  if (row.status === 'draft' || row.status === 'rejected') return null
  if (row.status === 'pending' || row.status === 'in_appeal') return lock('in_review')
  if (row.status === 'approved' || row.status === 'paused' || row.status === 'disabled') return lock('needs_version')
  return lock('not_editable')
}

/** Il file dell'intestazione, prima del caricamento: tipo e dimensione ammessi per quel tipo di intestazione. */
export function checkMediaFile(kind: MediaKind, file: { mime: string; size: number }): string | null {
  const rule = MEDIA_RULES[kind]
  if (!rule.mimes.includes(file.mime)) return `File non ammesso: serve un ${rule.label}.`
  if (file.size > rule.maxBytes) return `File troppo grande: serve un ${rule.label}.`
  if (file.size === 0) return 'Il file è vuoto.'
  return null
}
