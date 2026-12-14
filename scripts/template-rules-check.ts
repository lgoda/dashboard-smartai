/**
 * Prove ripetibili dei moduli puri dello studio dei template (spec whatsapp-template-studio, task T04-T06, T10).
 * Nessuna rete, nessun database. Uso:
 *   npx tsc --outDir <cartella> --module commonjs --target es2022 --skipLibCheck scripts/template-rules-check.ts
 *   node <cartella>/scripts/template-rules-check.js
 */

import { emptyContent, mediaFits, OPTOUT_LABEL, type TemplateContent } from '../src/app/lib/whatsappCloud/templateContent'
import { checkMediaFile, checkTemplate } from '../src/app/lib/whatsappCloud/templateRules'
import {
  cleanParameter,
  contentFromMeta,
  createRequest,
  nextFreeName,
  previewOf,
  sendComponents,
  sendSlots,
  technicalName,
  unsupportedReason,
  versionName,
  type MetaTemplate,
} from '../src/app/lib/whatsappCloud/templateModel'
import { TEMPLATE_STARTERS } from '../src/app/lib/whatsappCloud/templateStarters'
import { estimateCost } from '../src/app/lib/whatsappCloud/pricing'
import { metaUpdatedAt, reconcile, rejectionText, type ListedTemplate, type RegistryRow } from '../src/app/lib/whatsappCloud/templateReconcile'
import { readAll } from '../src/app/lib/whatsappCloud/templateSync'
import { isOptOutText } from '../src/app/lib/whatsappCloud/optOut'
import { classifyMetaError } from '../src/app/lib/whatsappCloud/metaErrors'

let failures = 0
let checks = 0
function check(name: string, condition: boolean, detail?: unknown) {
  checks++
  if (condition) return
  failures++
  console.log(`FALLITO: ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`)
}

const base = (): TemplateContent => ({
  ...emptyContent('MARKETING'),
  body: 'Ciao {{nome}}, abbiamo una proposta pensata per te questo mese. Rispondi per saperne di più.',
  buttons: [{ type: 'optout', text: OPTOUT_LABEL }],
  variables: [{ name: 'nome', source: 'contact_name', example: 'Maria', fallback: 'cliente' }],
})
const problemsOf = (content: TemplateContent, hasMedia = false, title = 'Prova') => checkTemplate({ title, content, hasMedia }).problems
const fields = (content: TemplateContent, hasMedia = false) => problemsOf(content, hasMedia).map((p) => p.field)

// ------------------------------------------------------------------ regole (AC6-AC13)
check('base valida', problemsOf(base()).length === 0, problemsOf(base()))
check('titolo vuoto', problemsOf(base(), false, ' ').some((p) => p.field === 'title'))
check('corpo vuoto', fields({ ...base(), body: '  ' }).includes('body'))
check('corpo oltre 1024', fields({ ...base(), body: 'Ciao {{nome}}, ' + 'a'.repeat(1030) + '.' }).includes('body'))
check('inizia con variabile', fields({ ...base(), body: '{{nome}}, abbiamo una proposta pensata per te. Rispondi pure.' }).includes('body'))
check('finisce con variabile', fields({ ...base(), body: 'Abbiamo una proposta pensata per te, caro {{nome}}' }).includes('body'))
check('troppe variabili', fields({
  ...base(),
  body: 'Ciao {{nome}} {{a}} {{b}} ok.',
  variables: [...base().variables, { name: 'a', source: 'custom', example: 'x', fallback: 'x' }, { name: 'b', source: 'custom', example: 'y', fallback: 'y' }],
}).includes('body'))
check('variabile inesistente', fields({ ...base(), body: 'Ciao {{cognome}}, abbiamo una proposta pensata per te. Rispondi pure.' }).includes('body'))
check('segnaposto non valido', fields({ ...base(), body: 'Ciao {{1}}, abbiamo una proposta pensata per te. Rispondi pure.' }).includes('body'))
check('intestazione lunga', fields({ ...base(), header: { type: 'text', text: 'x'.repeat(61) } }).includes('header'))
check('intestazione due variabili', fields({ ...base(), header: { type: 'text', text: 'Per {{nome}} e {{nome}}' } }).includes('header'))
check('intestazione emoji', fields({ ...base(), header: { type: 'text', text: 'Offerta 🎉' } }).includes('header'))
check('intestazione grassetto', fields({ ...base(), header: { type: 'text', text: '*Offerta*' } }).includes('header'))
check('intestazione con variabile valida', !fields({ ...base(), header: { type: 'text', text: 'Per te, {{nome}}' } }).includes('header'))
check('intestazione file senza file', fields({ ...base(), header: { type: 'image' } }).includes('media'))
check('intestazione file con file', !fields({ ...base(), header: { type: 'image' } }, true).includes('media'))
check('piè di pagina lungo', fields({ ...base(), footer: 'y'.repeat(61) }).includes('footer'))
check('piè di pagina con variabile', fields({ ...base(), footer: 'Ciao {{nome}}' }).includes('footer'))
check('piè di pagina variabile ripetuto (regex globale)', fields({ ...base(), footer: 'Ciao {{nome}}' }).includes('footer'))
check('pulsante scritta lunga', fields({ ...base(), buttons: [{ type: 'quick_reply', text: 'z'.repeat(26) }] }).includes('button:0'))
check('pulsanti uguali', fields({ ...base(), buttons: [{ type: 'quick_reply', text: 'Sì' }, { type: 'quick_reply', text: 'sì' }] }).includes('buttons'))
check('quattro pulsanti', fields({ ...base(), buttons: ['a', 'b', 'c', 'd'].map((text) => ({ type: 'quick_reply' as const, text })) }).includes('buttons'))
check('tre indirizzi', fields({ ...base(), buttons: ['a', 'b', 'c'].map((text) => ({ type: 'url' as const, text, url: `https://x.it/${text}` })) }).includes('buttons'))
check('indirizzo http', fields({ ...base(), buttons: [{ type: 'url', text: 'Sito', url: 'http://x.it' }] }).includes('button:0'))
check('indirizzo non valido', fields({ ...base(), buttons: [{ type: 'url', text: 'Sito', url: 'www.x.it' }] }).includes('button:0'))
check('indirizzo valido', !fields({ ...base(), buttons: [{ type: 'url', text: 'Sito', url: 'https://www.x.it/p' }] }).includes('button:0'))
check('telefono senza prefisso', fields({ ...base(), buttons: [{ type: 'phone', text: 'Chiama', phone: '02 1234567' }] }).includes('button:0'))
check('telefono valido', !fields({ ...base(), buttons: [{ type: 'phone', text: 'Chiama', phone: '+39 02 1234567' }] }).includes('button:0'))
check('due chiamate', fields({ ...base(), buttons: [{ type: 'phone', text: 'A', phone: '+390212345' }, { type: 'phone', text: 'B', phone: '+390212346' }] }).includes('buttons'))
const noExample = { ...base(), variables: [{ name: 'nome', source: 'contact_name' as const, example: '', fallback: 'cliente' }] }
check('variabile senza esempio', fields(noExample).includes('variable:nome'))
const noFallback = { ...base(), variables: [{ name: 'nome', source: 'contact_name' as const, example: 'Maria', fallback: '' }] }
check('variabile senza riserva', fields(noFallback).includes('variable:nome'))
const badName = { ...base(), body: 'Ciao {{nome}}, una proposta pensata per te. Rispondi pure.', variables: [...base().variables, { name: 'Codice1', source: 'custom' as const, example: 'a', fallback: 'b' }] }
check('nome variabile non valido', fields(badName).includes('variable:Codice1'))
const unused = { ...base(), variables: [...base().variables, { name: 'extra', source: 'custom' as const, example: 'a', fallback: 'b' }] }
check('variabile non usata', fields(unused).includes('variable:extra'))
const urlVar: TemplateContent = { ...base(), buttons: [{ type: 'url', text: 'Apri', url: 'https://x.it/p/', variable: 'codice' }], variables: [...base().variables, { name: 'codice', source: 'custom', example: 'ab12', fallback: 'home' }] }
check('indirizzo con variabile valido', problemsOf(urlVar).length === 0, problemsOf(urlVar))
check('lingua sconosciuta', fields({ ...base(), language: 'xx' }).includes('language'))

const warn = (content: TemplateContent) => checkTemplate({ title: 'Prova', content, hasMedia: false }).warnings.map((w) => w.code)
check('marketing senza disiscrizione', warn({ ...base(), buttons: [] }).includes('marketing_without_optout'))
check('marketing con disiscrizione', !warn(base()).includes('marketing_without_optout'))
check('utilità promozionale', warn({ ...base(), category: 'UTILITY', body: 'Ciao {{nome}}, solo per oggi uno sconto del 30% su tutto il negozio.' }).includes('promotional_utility'))
check('utilità codice', warn({ ...base(), category: 'UTILITY', body: 'Ciao {{nome}}, il tuo codice di verifica è pronto nella tua area riservata.' }).includes('authentication_like'))

check('file immagine ok', checkMediaFile('image', { mime: 'image/png', size: 1000 }) === null)
check('file immagine pdf', checkMediaFile('image', { mime: 'application/pdf', size: 1000 }) !== null)
check('file video grande', checkMediaFile('video', { mime: 'video/mp4', size: 17 * 1024 * 1024 }) !== null)
check('documento 16 MB', checkMediaFile('document', { mime: 'application/pdf', size: 16 * 1024 * 1024 }) === null)

// ------------------------------------------------------------------ nomi tecnici
check('nome da titolo', technicalName('Promozione di Natale – 20%!') === 'promozione_di_natale_20', technicalName('Promozione di Natale – 20%!'))
check('nome accenti', technicalName('Città più bella') === 'citta_piu_bella', technicalName('Città più bella'))
check('nome vuoto', technicalName('!!!') === 'template')
check('nome lungo', technicalName('a'.repeat(200)).length <= 60)
check('nome libero', nextFreeName('promo', new Set(['promo', 'promo_2'])) === 'promo_3')
check('versione 1', versionName('promo', 1) === 'promo')
check('versione 3', versionName('promo_v2', 3) === 'promo_v3', versionName('promo_v2', 3))
check('nome valido per Meta', /^[a-z0-9_]+$/.test(technicalName('Ciao Mondo 2027')))

// ------------------------------------------------------------------ richiesta di creazione
const full: TemplateContent = {
  ...urlVar,
  header: { type: 'text', text: 'Per te, {{nome}}' },
  footer: 'Messaggio promozionale',
  buttons: [{ type: 'url', text: 'Apri', url: 'https://x.it/p/', variable: 'codice' }, { type: 'optout', text: OPTOUT_LABEL }, { type: 'phone', text: 'Chiama', phone: '+39 02 1234567' }],
}
const request = createRequest(full, 'promo', null)
check('formato con nome', request.parameter_format === 'named' && request.language === 'it' && request.category === 'MARKETING')
const header = request.components.find((c) => c.type === 'HEADER')
check('intestazione testo con esempio', header?.format === 'TEXT' && JSON.stringify(header?.example) === JSON.stringify({ header_text_named_params: [{ param_name: 'nome', example: 'Maria' }] }), header)
const bodyComponent = request.components.find((c) => c.type === 'BODY')
check('corpo con esempi con nome', JSON.stringify(bodyComponent?.example) === JSON.stringify({ body_text_named_params: [{ param_name: 'nome', example: 'Maria' }] }), bodyComponent)
const buttons = request.components.find((c) => c.type === 'BUTTONS')?.buttons ?? []
check('risposte rapide prima', buttons.map((b) => b.type).join(',') === 'QUICK_REPLY,URL,PHONE_NUMBER', buttons)
check('indirizzo con {{1}} ed esempio', buttons[1]?.url === 'https://x.it/p/{{1}}' && buttons[1]?.example?.[0] === 'https://x.it/p/ab12', buttons[1])
check('telefono senza spazi', buttons[2]?.phone_number === '+39021234567', buttons[2])
check('ordine componenti', request.components.map((c) => c.type).join(',') === 'HEADER,BODY,FOOTER,BUTTONS')
const mediaRequest = createRequest({ ...base(), header: { type: 'image' } }, 'promo', 'HANDLE')
check('intestazione immagine', JSON.stringify(mediaRequest.components[0]) === JSON.stringify({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['HANDLE'] } }), mediaRequest.components[0])
check('senza variabili niente example', !('example' in (createRequest({ ...base(), body: 'Un testo senza variabili per tutti.', variables: [] }, 'x').components[0])))

// ------------------------------------------------------------------ andata e ritorno, template creati altrove
const asMeta: MetaTemplate = { name: 'promo', language: 'it', category: 'MARKETING', parameter_format: 'NAMED', components: request.components }
const back = contentFromMeta(asMeta)
check('ritorno corpo', back.body === full.body.trim())
check('ritorno intestazione', back.header.type === 'text' && back.header.text === 'Per te, {{nome}}')
check('ritorno pulsanti', JSON.stringify(back.buttons) === JSON.stringify([
  { type: 'optout', text: OPTOUT_LABEL },
  { type: 'url', text: 'Apri', url: 'https://x.it/p/', variable: 'link_b' },
  { type: 'phone', text: 'Chiama', phone: '+39021234567' },
]), back.buttons)
check('ritorno esempi', back.variables.find((v) => v.name === 'nome')?.example === 'Maria' && back.variables.find((v) => v.name === 'link_b')?.example === 'ab12', back.variables)
check('ritorno: nomi di variabile validi per le regole', back.variables.every((v) => /^[a-z_]+$/.test(v.name)), back.variables)

const external: MetaTemplate = {
  name: 'vecchio',
  language: 'it',
  category: 'UTILITY',
  components: [
    { type: 'HEADER', format: 'TEXT', text: 'Ordine {{1}}', example: { header_text: ['A12'] } },
    { type: 'BODY', text: 'Gentile {{1}}, il suo ordine {{2}} è in consegna oggi.', example: { body_text: [['Mario', '555']] } },
  ],
}
const extContent = contentFromMeta(external)
check('esterno: variabili numerate rinominate', extContent.body === 'Gentile {{var_a}}, il suo ordine {{var_b}} è in consegna oggi.', extContent.body)
check('esterno: esempi', extContent.variables.map((v) => `${v.name}=${v.example}`).join(',') === 'intestazione=A12,var_a=Mario,var_b=555', extContent.variables)
check('esterno: etichette', sendSlots(extContent).map((s) => s.label).join('|') === "Variabile dell'intestazione|Variabile 1|Variabile 2", sendSlots(extContent))
check('supportato', unsupportedReason(external) === null)
check('autenticazione non supportata', unsupportedReason({ ...external, category: 'AUTHENTICATION' }) !== null)
check('carosello non supportato', unsupportedReason({ ...external, components: [{ type: 'CAROUSEL' }] }) !== null)
check('posizione non supportata', unsupportedReason({ ...external, components: [{ type: 'HEADER', format: 'LOCATION' }] }) !== null)
check('copia codice non supportato', unsupportedReason({ ...external, components: [{ type: 'BUTTONS', buttons: [{ type: 'COPY_CODE' }] }] }) !== null)

// ------------------------------------------------------------------ anteprima
const preview = previewOf(full)
check('anteprima esempi', preview.body.startsWith('Ciao Maria,') && preview.header.kind === 'text' && (preview.header as { text: string }).text === 'Per te, Maria')
check('anteprima pulsanti ordinati', preview.buttons.map((b) => b.kind).join(',') === 'reply,url,phone')

// ------------------------------------------------------------------ invio (T10)
const sent = sendComponents(asMeta, full, { nome: 'Luca', codice: 'a b/c' }, null)
check('invio intestazione con nome', JSON.stringify(sent.components[0]) === JSON.stringify({ type: 'header', parameters: [{ type: 'text', parameter_name: 'nome', text: 'Luca' }] }), sent.components[0])
check('invio corpo con nome', JSON.stringify(sent.components[1]) === JSON.stringify({ type: 'body', parameters: [{ type: 'text', parameter_name: 'nome', text: 'Luca' }] }), sent.components[1])
check('invio risposta rapida', JSON.stringify(sent.components[2]) === JSON.stringify({ type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'STOP' }] }), sent.components[2])
check('invio fine indirizzo codificata', JSON.stringify(sent.components[3]) === JSON.stringify({ type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: 'a%20b/c' }] }), sent.components[3])
check('invio senza componente per la chiamata', sent.components.length === 4)
check('testo archiviato', sent.text === `Per te, Luca\n\n${full.body.trim().replace('{{nome}}', 'Luca')}\n\nMessaggio promozionale`, sent.text)
const extSent = sendComponents(external, extContent, { intestazione: 'B7', var_a: 'Anna', var_b: '9' }, null)
check('invio esterno numerato', JSON.stringify(extSent.components) === JSON.stringify([
  { type: 'header', parameters: [{ type: 'text', text: 'B7' }] },
  { type: 'body', parameters: [{ type: 'text', text: 'Anna' }, { type: 'text', text: '9' }] },
]), extSent.components)
const mediaMeta: MetaTemplate = { name: 'img', language: 'it', parameter_format: 'NAMED', components: [{ type: 'HEADER', format: 'DOCUMENT' }, { type: 'BODY', text: 'Ecco il listino aggiornato per questa stagione.' }] }
const mediaSent = sendComponents(mediaMeta, contentFromMeta(mediaMeta), {}, { kind: 'document', link: 'https://f/x.pdf', filename: 'listino.pdf' })
check('invio documento', JSON.stringify(mediaSent.components) === JSON.stringify([{ type: 'header', parameters: [{ type: 'document', document: { link: 'https://f/x.pdf', filename: 'listino.pdf' } }] }]), mediaSent.components)
check('pulizia parametri', cleanParameter(' a\n\tb    c ') === 'a b c')

// ------------------------------------------------------------------ modelli di partenza (AC41)
check('almeno 8 modelli', TEMPLATE_STARTERS.length >= 8)
check('5 marketing e 3 utilità', TEMPLATE_STARTERS.filter((s) => s.content.category === 'MARKETING').length >= 5 && TEMPLATE_STARTERS.filter((s) => s.content.category === 'UTILITY').length >= 3)
for (const starter of TEMPLATE_STARTERS) {
  const result = checkTemplate({ title: starter.title, content: starter.content, hasMedia: false })
  check(`modello ${starter.key} valido`, result.problems.length === 0, result.problems)
  if (starter.content.category === 'UTILITY') check(`modello ${starter.key} senza avvisi`, result.warnings.length === 0, result.warnings)
  check(`modello ${starter.key} nome`, /^[a-z0-9_]+$/.test(technicalName(starter.title)))
}

// ------------------------------------------------------------------ listino (T03)
check('stima marketing', estimateCost('MARKETING', 1) === 0.0658)
check('stima utilità', estimateCost('UTILITY', 10) === 0.248)
check('stima fuori listino', estimateCost('AUTHENTICATION', 1) === null)

// ------------------------------------------------------------------ controlli d'invio (T11)
check('pulsante di disiscrizione riconosciuto', isOptOutText(OPTOUT_LABEL) && isOptOutText('non voglio piu messaggi!') && isOptOutText('STOP'))
check('frase che contiene la scritta: non disiscrive', !isOptOutText(`Ok ma ${OPTOUT_LABEL} domani`))
check('131063 in italiano', classifyMetaError(131063).reason.includes('Marketing'), classifyMetaError(131063))
check('131021 in italiano', classifyMetaError(131021).reason.includes('numero collegato'))

// ------------------------------------------------------------------ allineamento con Meta (T07)
const NOW = '2026-12-14T10:00:00.000Z'
let ids = 0
const newId = () => `fam-${++ids}`
const reg = (over: Partial<RegistryRow>): RegistryRow => ({
  id: 'r1', waba_id: 'W', family_id: 'F', version: 1, source: 'dashboard', title: 'Promo', name: 'promo', language: 'it',
  category: 'MARKETING', correct_category: null, status: 'pending', rejected_reason: null, quality: null, meta_template_id: 'm1',
  superseded_at: null, ...over,
})
const listedT = (over: Partial<ListedTemplate>): ListedTemplate => ({
  id: 'm1', name: 'promo', language: 'it', status: 'APPROVED', category: 'MARKETING', parameter_format: 'NAMED',
  components: [{ type: 'BODY', text: 'Ciao {{nome}}, abbiamo una proposta per te.' }], ...over,
})
const patchOf = (plan: ReturnType<typeof reconcile>, id: string) => plan.updates.find((u) => u.id === id)?.patch ?? {}

const adopt = reconcile('W', [], [listedT({ id: 'x1', name: 'vecchio' }), listedT({ id: 'x2', name: 'gone', status: 'DELETED' })], NOW, newId)
check('adozione creati altrove', adopt.inserts.length === 2 && adopt.inserts[0].source === 'external' && adopt.inserts[0].title === 'vecchio' && adopt.inserts[0].family_id === 'fam-1', adopt.inserts[0])
check('adozione senza avvisi', adopt.alerts.length === 0)
check('conteggio senza eliminati', adopt.count === 1, adopt.count)
check('adottato supportato con contenuto', adopt.inserts[0].supported === true && (adopt.inserts[0].content as TemplateContent).body.includes('{{nome}}'))

const dated = reconcile('W', [reg({})], [listedT({ last_updated_time: '2026-12-10T10:00:00+0000' })], NOW, newId)
check('data di Meta in ISO: letta', patchOf(dated, 'r1').meta_updated_at === '2026-12-10T10:00:00.000Z', patchOf(dated, 'r1'))
const datedNew = reconcile('W', [], [listedT({ id: 'x3', last_updated_time: '2026-12-10T10:00:00+0000' })], NOW, newId)
check('data di Meta in ISO: adozione', datedNew.inserts[0].meta_updated_at === '2026-12-10T10:00:00.000Z', datedNew.inserts[0])
check('data di Meta illeggibile: nessun errore', metaUpdatedAt('non una data') === null && metaUpdatedAt(undefined) === null)

const approved = reconcile('W', [reg({})], [listedT({})], NOW, newId)
check('approvato: stato', patchOf(approved, 'r1').status === 'approved' && patchOf(approved, 'r1').approved_at === NOW, patchOf(approved, 'r1'))
check('approvato: avviso', approved.alerts.length === 1 && approved.alerts[0].key === 'template:r1:approved' && approved.alerts[0].resolveKey === 'template:r1:pending', approved.alerts)
check('approvato: nessuna revisione', !approved.hasPending && approved.inserts.length === 0)
check('stato invariato: nessun avviso', reconcile('W', [reg({ status: 'approved' })], [listedT({})], NOW, newId).alerts.length === 0)

const rejected = reconcile('W', [reg({})], [listedT({ status: 'REJECTED', rejected_reason: 'PROMOTIONAL' })], NOW, newId)
const rejectedNote = String(patchOf(rejected, 'r1').status_note)
check('rifiutato: nota in italiano', rejectedNote.includes('Utilità') && !rejectedNote.includes('PROMOTIONAL'), rejectedNote)
check('rifiutato: avviso in italiano', rejected.alerts[0]?.message.includes('rifiutato') && !rejected.alerts[0]?.message.includes('PROMOTIONAL'), rejected.alerts)
check('rifiutato: motivo grezzo salvato a parte', patchOf(rejected, 'r1').rejected_reason === 'PROMOTIONAL')
check('rifiuto senza motivo', rejectionText('NONE').startsWith('Meta non ha indicato') && rejectionText('toString').startsWith('Meta non ha indicato'))

const pending = reconcile('W', [reg({ status: 'draft', meta_template_id: null })], [listedT({ id: 'm9', status: 'PENDING' })], NOW, newId)
check('nome riservato: ritrovato senza doppioni', pending.inserts.length === 0 && patchOf(pending, 'r1').meta_template_id === 'm9', pending)
check('in revisione: giro ravvicinato', pending.hasPending)

const gone = reconcile('W', [reg({ status: 'approved' })], [], NOW, newId)
check('sparito: eliminato', patchOf(gone, 'r1').status === 'deleted')
check('sparito: avviso se in uso', gone.alerts.some((a) => a.key === 'template:r1:deleted'), gone.alerts)
check('bozza senza Meta: intatta', reconcile('W', [reg({ status: 'draft', meta_template_id: null, name: null })], [], NOW, newId).updates.length === 0)

const v1 = reg({ id: 'v1', status: 'approved', meta_template_id: 'm1', name: 'promo' })
const v2 = reg({ id: 'v2', version: 2, status: 'pending', meta_template_id: 'm2', name: 'promo_v2' })
const swap = reconcile('W', [v1, v2], [listedT({}), listedT({ id: 'm2', name: 'promo_v2' })], NOW, newId)
check('nuova versione approvata: sostituisce la precedente', swap.supersede.length === 1 && swap.supersede[0].id === 'v1' && swap.supersede[0].deleteOnMeta && swap.supersede[0].patch.superseded_at === NOW, swap.supersede)
check('nuova versione approvata: avviso con sostituzione', swap.alerts.some((a) => a.rowId === 'v2' && a.message.includes('precedente')), swap.alerts)
const keep = reconcile('W', [v1, v2], [listedT({}), listedT({ id: 'm2', name: 'promo_v2', status: 'REJECTED' })], NOW, newId)
check('nuova versione rifiutata: la precedente resta', keep.supersede.length === 0)
const disabledOld = reconcile('W', [{ ...v1, status: 'disabled' }, v2], [listedT({ status: 'DISABLED' }), listedT({ id: 'm2', name: 'promo_v2' })], NOW, newId)
check('versione disattivata: sostituita ma non eliminata', disabledOld.supersede.length === 1 && !disabledOld.supersede[0].deleteOnMeta, disabledOld.supersede)
const again = reconcile('W', [{ ...v1, status: 'disabled', superseded_at: NOW }, { ...v2, status: 'approved' }], [listedT({ status: 'DISABLED' }), listedT({ id: 'm2', name: 'promo_v2' })], NOW, newId)
check('versione disattivata: nessun nuovo tentativo', again.supersede.length === 0, again.supersede)
const retry = reconcile('W', [{ ...v1, superseded_at: NOW }, { ...v2, status: 'approved' }], [listedT({}), listedT({ id: 'm2', name: 'promo_v2' })], NOW, newId)
check('versione sostituita ancora su Meta: si riprova', retry.supersede.length === 1 && retry.supersede[0].deleteOnMeta && retry.supersede[0].patch.superseded_at === NOW)
check('versione sostituita: nessun avviso di stato', reconcile('W', [{ ...v1, superseded_at: NOW }], [listedT({ status: 'PAUSED' })], NOW, newId).alerts.length === 0)

const recat = reconcile('W', [reg({ status: 'approved', category: 'UTILITY' })], [listedT({ category: 'MARKETING' })], NOW, newId)
check('categoria cambiata: avviso con costo', recat.alerts.some((a) => a.key === 'template:r1:category:MARKETING' && a.message.includes('0,0658')), recat.alerts)
const announce = reconcile('W', [reg({ status: 'approved', category: 'UTILITY' })], [listedT({ category: 'UTILITY', correct_category: 'MARKETING' })], NOW, newId)
check('categoria preannunciata', patchOf(announce, 'r1').correct_category === 'MARKETING' && patchOf(announce, 'r1').category_change_at === '2027-01-01T00:00:00.000Z' && announce.alerts.length === 1, [patchOf(announce, 'r1'), announce.alerts])
const announced = reconcile('W', [reg({ status: 'approved', category: 'UTILITY', correct_category: 'MARKETING' })], [listedT({ category: 'UTILITY', correct_category: 'MARKETING' })], NOW, newId)
check('categoria preannunciata: una volta', announced.alerts.length === 0 && !('category_change_at' in patchOf(announced, 'r1')))
check('categoria uguale: niente preannuncio', patchOf(reconcile('W', [reg({ status: 'approved' })], [listedT({ correct_category: 'MARKETING' })], NOW, newId), 'r1').correct_category === null)
const red = reconcile('W', [reg({ status: 'approved', quality: 'green' })], [listedT({ quality_score: { score: 'RED' } })], NOW, newId)
check('qualità bassa: avviso', red.alerts.length === 1 && red.alerts[0].resolveKey === 'template:r1:quality:green' && patchOf(red, 'r1').quality === 'red', red.alerts)
const paused = reconcile('W', [reg({ status: 'approved' })], [listedT({ status: 'PAUSED' })], NOW, newId)
check('pausa: nota con durata', String(patchOf(paused, 'r1').status_note).includes('3 ore'))
const edited = reconcile('W', [reg({ source: 'external', status: 'approved' })], [listedT({ components: [{ type: 'BODY', text: 'Testo cambiato in WhatsApp Manager per {{nome}} oggi.' }] })], NOW, newId)
check('creato altrove modificato: contenuto aggiornato', (patchOf(edited, 'r1').content as TemplateContent).body.startsWith('Testo cambiato'))
check('creato dalla dashboard: contenuto non toccato', !('content' in patchOf(approved, 'r1')))

// ------------------------------------------------------------------ file dell'intestazione
check('file adatto: immagine JPEG', mediaFits({ type: 'image' }, 'image/jpeg'))
check('file non adatto: JPEG per un video', !mediaFits({ type: 'video' }, 'image/jpeg'))
check('file non adatto: tipo sconosciuto', !mediaFits({ type: 'document' }, null))
check('file non adatto: intestazione di testo', !mediaFits({ type: 'text', text: 'Ciao' }, 'image/png'))

// ------------------------------------------------------------------ lettura a pagine (Meta simulata)
async function pagesCheck() {
  const calls: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    calls.push(url.searchParams.get('after') ?? '-')
    const page = url.searchParams.get('after')
      ? { data: [listedT({ id: 'p2', name: 'due' })], paging: { cursors: { after: 'B' } } }
      : { data: [listedT({ id: 'p1', name: 'uno' })], paging: { cursors: { after: 'A' }, next: 'https://graph.facebook.com/next' } }
    return new Response(JSON.stringify(page), { status: 200 })
  }) as typeof fetch
  const all = await readAll('TOKEN', 'W')
  check('lettura a pagine', all.ok && all.data.map((t) => t.id).join(',') === 'p1,p2' && calls.join(',') === '-,A', [all, calls])
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { code: 190, message: 'expired' } }), { status: 401 })) as typeof fetch
  const failed = await readAll('TOKEN', 'W')
  check('lettura rifiutata', !failed.ok && failed.error.metaCode === 190)
  globalThis.fetch = realFetch
}

pagesCheck().then(() => {
  console.log(failures === 0 ? `Tutte le ${checks} prove superate.` : `${failures} prove fallite su ${checks}.`)
  process.exit(failures === 0 ? 0 : 1)
})
