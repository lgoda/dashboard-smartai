/**
 * Il registro dei template e le operazioni dello studio: bozze, salvataggio con controllo della versione della riga,
 * nuove versioni, duplicati, file d'esempio, invio a Meta ed eliminazione. Ogni funzione riceve una riga gia'
 * verificata come appartenente all'account WhatsApp della connessione del cliente (le rotte lo controllano).
 */

import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { campaignUsingTemplate } from './campaignUsage'
import { describeGraphError, graphFetch, isDefinitive, type GraphError } from './graph'
import { connectionToken, markReauth, type ServerConnection } from './serverConnection'
import { mediaFits, type MediaKind, type TemplateContent } from './templateContent'
import { signedUpload, templateFolder, uploadExample, verifyUpload } from './templateMedia'
import { createRequest, metaComponents, nextFreeName, technicalName, versionName, type MetaComponent } from './templateModel'
import { LISTED_FIELDS, statusFromMeta, statusNote, type ListedTemplate, type RegistryRow, type TemplateStatus } from './templateReconcile'
import { checkTemplate, editBlock, LOCKS, type TemplateProblem } from './templateRules'
import { deleteOnMeta, syncSoon } from './templateSync'

const TABLE = 'whatsapp_cloud_templates'
export const TEMPLATE_COLUMNS =
  'id, waba_id, family_id, version, source, created_by, title, name, language, category, requested_category, correct_category, ' +
  'category_change_at, status, rejected_reason, status_note, quality, meta_template_id, content, parameter_format, supported, ' +
  'unsupported_reason, media_path, media_mime, media_name, submitted_at, approved_at, superseded_at, meta_updated_at, synced_at, ' +
  'created_at, updated_at'

export type TemplateRow = RegistryRow & {
  created_by: string | null
  requested_category: string | null
  category_change_at: string | null
  status_note: string | null
  content: TemplateContent
  parameter_format: string | null
  supported: boolean
  unsupported_reason: string | null
  media_path: string | null
  media_mime: string | null
  media_name: string | null
  submitted_at: string | null
  approved_at: string | null
  meta_updated_at: string | null
  synced_at: string | null
  created_at: string
  updated_at: string
}

export type Failure = { ok: false; status: number; error: string; code?: string; problems?: TemplateProblem[] }
export type Outcome = { ok: true; template: TemplateRow } | Failure

/** Meta: un template con lo stesso nome e la stessa lingua esiste gia'. */
const NAME_TAKEN_SUBCODE = 2388024
const NAME_ATTEMPTS = 3

const NOT_ACTIVE = 'Il numero non è collegato e attivo: lo studio è in sola lettura finché non lo ricolleghi.'
const STALE = 'Il template è stato cambiato in un\'altra scheda: ricaricalo prima di salvare.'
const META_BUSY = 'Meta non risponde in questo momento: riprova tra poco.'
const TOO_MANY = 'Troppe richieste a Meta: riprova tra qualche minuto.'
const NOT_ACCEPTED = 'Meta non ha accettato il template: controlla il testo e riprova.'

const SUBCODES: Record<number, string> = {
  2388019: "L'account WhatsApp ha raggiunto il numero massimo di template: elimina quelli che non usi.",
  2388039: "Meta non accetta modifiche a questo template adesso: attendi l'esito della revisione o duplicalo.",
  2388040: 'Un campo supera la lunghezza consentita da Meta.',
  2388047: "Meta non accetta il formato dell'intestazione: niente a capo, emoji o formattazione.",
  2388072: 'Meta non accetta il formato del corpo: controlla variabili e punteggiatura.',
  2388073: 'Meta non accetta il formato del piè di pagina: una sola riga, senza variabili.',
  2388293: 'Troppe variabili per la lunghezza del testo: aggiungi testo fisso o togli una variabile.',
  2388299: 'Il testo non può iniziare o finire con una variabile.',
}

const fail = (status: number, error: string, code?: string): Failure => ({ ok: false, status, error, ...(code ? { code } : {}) })

/** Il motivo che il cliente legge, mai il testo di Meta (AC20); quello resta nel log. */
export function templateErrorText(error: GraphError): string {
  if (error.metaSubcode !== null && SUBCODES[error.metaSubcode]) return SUBCODES[error.metaSubcode]
  if (error.metaCode === 190) return "L'accesso a WhatsApp non è più valido: ricollega il numero."
  if (error.metaCode === 4 || error.metaCode === 80007 || error.metaCode === 80008) return TOO_MANY
  if (!isDefinitive(error)) return META_BUSY
  return NOT_ACCEPTED
}

async function graphFailure(admin: SupabaseClient, connection: ServerConnection, step: string, error: GraphError): Promise<Failure> {
  console.warn(`[whatsapp-templates] ${step} non riuscita (account ${connection.waba_id}): ${describeGraphError(error)} ${error.metaSubcode ?? ''}`)
  if (error.metaCode === 190) await markReauth(admin, connection)
  return fail(isDefinitive(error) ? 422 : 502, templateErrorText(error))
}

// ---------------------------------------------------------------- lettura

export async function loadTemplate(admin: SupabaseClient, wabaId: string, id: string): Promise<TemplateRow | null> {
  const { data, error } = await admin.from(TABLE).select(TEMPLATE_COLUMNS).eq('id', id).eq('waba_id', wabaId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp template: ${error.message}`)
  return data as TemplateRow | null
}

/** I template dell'account, eliminati esclusi, e lo stato dell'allineamento. */
export async function listTemplates(admin: SupabaseClient, wabaId: string) {
  const [templates, account] = await Promise.all([
    admin.from(TABLE).select(TEMPLATE_COLUMNS).eq('waba_id', wabaId).neq('status', 'deleted').order('updated_at', { ascending: false }),
    admin.from('whatsapp_cloud_template_accounts').select('last_attempt_at, last_success_at, template_count, template_cap').eq('waba_id', wabaId).maybeSingle(),
  ])
  if (templates.error) throw new Error(`Cannot list WhatsApp templates: ${templates.error.message}`)
  if (account.error) throw new Error(`Cannot load WhatsApp template account: ${account.error.message}`)
  return { templates: (templates.data ?? []) as unknown as TemplateRow[], account: account.data }
}

// ---------------------------------------------------------------- bozze

async function insertRow(admin: SupabaseClient, row: Record<string, unknown>): Promise<TemplateRow> {
  const { data, error } = await admin.from(TABLE).insert(row).select(TEMPLATE_COLUMNS).single()
  if (error) throw new Error(`Cannot create WhatsApp template: ${error.message}`)
  return data as unknown as TemplateRow
}

const media = (row: TemplateRow) => ({ media_path: row.media_path, media_mime: row.media_mime, media_name: row.media_name })

export async function createDraft(admin: SupabaseClient, wabaId: string, userId: string, title: string, content: TemplateContent): Promise<TemplateRow> {
  return insertRow(admin, {
    waba_id: wabaId,
    family_id: randomUUID(),
    version: 1,
    source: 'dashboard',
    created_by: userId,
    title: title.trim().slice(0, 100) || 'Nuovo template',
    language: content.language,
    category: content.category,
    content,
    status: 'draft',
  })
}

/** Salva la bozza solo se nessun'altra scheda l'ha cambiata nel frattempo (AC15). Nessuna chiamata a Meta (AC14). */
export async function saveDraft(admin: SupabaseClient, row: TemplateRow, input: { title: string; content: TemplateContent; updatedAt: string }): Promise<Outcome> {
  const block = editBlock(row)
  if (block) return fail(409, block.error, block.code)
  // Meta corregge un rifiutato con lo stesso nome e la stessa lingua.
  const content = row.status === 'rejected' ? { ...input.content, language: row.language } : input.content
  const { data, error } = await admin
    .from(TABLE)
    .update({ title: input.title.trim().slice(0, 100) || row.title, content, language: content.language, category: row.meta_template_id ? row.category : content.category })
    .eq('id', row.id)
    .eq('updated_at', input.updatedAt)
    .select(TEMPLATE_COLUMNS)
  if (error) throw new Error(`Cannot save WhatsApp template: ${error.message}`)
  const saved = (data ?? [])[0] as unknown as TemplateRow | undefined
  return saved ? { ok: true, template: saved } : fail(409, STALE, 'stale')
}

/** Una nuova versione di un template approvato, in pausa o disattivato (TD3). Se ce n'e' gia' una aperta, quella. */
export async function newVersion(admin: SupabaseClient, row: TemplateRow, userId: string): Promise<Outcome> {
  if (row.source !== 'dashboard') return fail(409, LOCKS.read_only, 'read_only')
  if (!['approved', 'paused', 'disabled'].includes(row.status)) return fail(409, 'Solo un template già approvato da Meta ha bisogno di una nuova versione.')
  const { data, error } = await admin.from(TABLE).select(TEMPLATE_COLUMNS).eq('family_id', row.family_id).order('version', { ascending: false })
  if (error) throw new Error(`Cannot load WhatsApp template versions: ${error.message}`)
  const versions = (data ?? []) as unknown as TemplateRow[]
  const open = versions.find((v) => v.version > row.version && ['draft', 'pending', 'rejected', 'in_appeal'].includes(v.status))
  if (open) return { ok: true, template: open }
  const template = await insertRow(admin, {
    waba_id: row.waba_id,
    family_id: row.family_id,
    version: (versions[0]?.version ?? row.version) + 1,
    source: 'dashboard',
    created_by: userId,
    title: row.title,
    language: row.language,
    category: row.content.category,
    content: row.content,
    status: 'draft',
    ...media(row),
  })
  return { ok: true, template }
}

/** Una bozza nuova con lo stesso contenuto, anche da un template creato altrove (AC27). */
export async function duplicateTemplate(admin: SupabaseClient, row: TemplateRow, userId: string): Promise<TemplateRow> {
  return insertRow(admin, {
    waba_id: row.waba_id,
    family_id: randomUUID(),
    version: 1,
    source: 'dashboard',
    created_by: userId,
    title: `${row.title} (copia)`.slice(0, 100),
    language: row.language,
    category: row.content.category,
    content: row.content,
    status: 'draft',
    ...media(row),
  })
}

// ---------------------------------------------------------------- file d'esempio

/** Il file si cambia nelle bozze e nei rifiutati; a un template creato altrove si lega per poterlo inviare. */
const mediaBlock = (row: TemplateRow) => (row.source === 'external' ? null : editBlock(row))

export async function mediaUploadUrl(admin: SupabaseClient, row: TemplateRow, kind: MediaKind, file: { mime: string; size: number }) {
  const block = mediaBlock(row)
  if (block) return { ok: false as const, error: block.error }
  const signed = await signedUpload(admin, templateFolder(row.waba_id, row.id), kind, file)
  return signed.ok ? signed : { ok: false as const, error: signed.reason }
}

/** Lega al template il file caricato dal browser, dopo averne riletto tipo e dimensione (AC11). */
export async function attachMedia(admin: SupabaseClient, row: TemplateRow, input: { path: string; name: string; kind: MediaKind }): Promise<Outcome> {
  const block = mediaBlock(row)
  if (block) return fail(409, block.error, block.code)
  if (!input.path.startsWith(templateFolder(row.waba_id, row.id)) || input.path.includes('..')) return fail(400, 'File non valido.')
  const verified = await verifyUpload(admin, input.path, input.kind)
  if (!verified.ok) return { ok: false, status: 422, error: verified.reason, problems: [{ field: 'media', message: verified.reason }] }
  const { data, error } = await admin
    .from(TABLE)
    .update({ media_path: input.path, media_mime: verified.mime, media_name: input.name.replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 100) || 'file' })
    .eq('id', row.id)
    .select(TEMPLATE_COLUMNS)
    .single()
  if (error) throw new Error(`Cannot attach WhatsApp template media: ${error.message}`)
  return { ok: true, template: data as unknown as TemplateRow }
}

// ---------------------------------------------------------------- invio a Meta

/** Testi e struttura dei componenti, senza esempi: due template sono uguali se coincidono qui. */
function signature(components: MetaComponent[]): string {
  return JSON.stringify(
    components.map((c) => ({
      type: c.type,
      format: c.format ?? null,
      text: c.text ?? null,
      buttons: (c.buttons ?? []).map((b) => [b.type, b.text, b.url ?? null, b.phone_number ?? null]),
    }))
  )
}

const sameBody = (a: TemplateContent, b: TemplateContent) => a.body.trim() === b.body.trim() && a.footer.trim() === b.footer.trim()

/** Un altro template dell'account, nella stessa lingua, con lo stesso corpo e piè di pagina: Meta lo rifiuterebbe. */
async function duplicateOf(admin: SupabaseClient, row: TemplateRow): Promise<string | null> {
  const { data, error } = await admin
    .from(TABLE)
    .select('id, family_id, title, content, status')
    .eq('waba_id', row.waba_id)
    .eq('language', row.language)
    .not('status', 'in', '(draft,deleted,pending_deletion)')
  if (error) throw new Error(`Cannot load WhatsApp templates: ${error.message}`)
  const twin = (data ?? []).find((other) => other.family_id !== row.family_id && sameBody(other.content as TemplateContent, row.content))
  return twin ? (twin.title as string) : null
}

async function capReached(admin: SupabaseClient, wabaId: string): Promise<boolean> {
  const { data, error } = await admin.from('whatsapp_cloud_template_accounts').select('template_count, template_cap').eq('waba_id', wabaId).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp template account: ${error.message}`)
  return !!data && data.template_count >= data.template_cap
}

async function takenNames(admin: SupabaseClient, wabaId: string): Promise<Set<string>> {
  const { data, error } = await admin.from(TABLE).select('name').eq('waba_id', wabaId).not('name', 'is', null)
  if (error) throw new Error(`Cannot load WhatsApp template names: ${error.message}`)
  return new Set((data ?? []).map((r) => r.name as string))
}

/** Il nome base: dal titolo per la prima versione, `<nome>_v<n>` per le successive. */
async function baseName(admin: SupabaseClient, row: TemplateRow): Promise<string> {
  if (row.version <= 1) return technicalName(row.title)
  const { data, error } = await admin.from(TABLE).select('name').eq('family_id', row.family_id).eq('version', 1).maybeSingle()
  if (error) throw new Error(`Cannot load WhatsApp template family: ${error.message}`)
  return versionName((data?.name as string | null) ?? technicalName(row.title), row.version)
}

/** Riserva il nome sulla riga: l'indice unico impedisce che due invii prendano lo stesso. */
async function reserveName(admin: SupabaseClient, rowId: string, name: string): Promise<boolean> {
  const { error } = await admin.from(TABLE).update({ name }).eq('id', rowId)
  if (error?.code === '23505') return false
  if (error) throw new Error(`Cannot reserve WhatsApp template name: ${error.message}`)
  return true
}

async function findOnMeta(token: string, wabaId: string, name: string, language: string) {
  const found = await graphFetch<{ data?: ListedTemplate[] }>(`/${wabaId}/message_templates`, { token, query: { name, fields: LISTED_FIELDS } })
  // `name` filtra per somiglianza: conta solo il nome esatto nella lingua giusta.
  return found.ok ? found.data.data?.find((t) => t.name === name && t.language === language) ?? null : null
}

async function markSubmitted(admin: SupabaseClient, row: TemplateRow, meta: { id: string; status?: string; category?: string }, name: string, components: MetaComponent[]): Promise<TemplateRow> {
  const status = statusFromMeta(meta.status)
  const now = new Date().toISOString()
  const { data, error } = await admin
    .from(TABLE)
    .update({
      name,
      meta_template_id: meta.id,
      status,
      status_note: statusNote(status, null),
      rejected_reason: null,
      category: meta.category ?? row.content.category,
      requested_category: row.content.category,
      meta_components: components,
      parameter_format: 'NAMED',
      submitted_at: now,
      ...(status === 'approved' ? { approved_at: now } : {}),
    })
    .eq('id', row.id)
    .select(TEMPLATE_COLUMNS)
    .single()
  if (error) throw new Error(`Cannot record WhatsApp template submission: ${error.message}`)
  return data as unknown as TemplateRow
}

async function createOnMeta(admin: SupabaseClient, row: TemplateRow, connection: ServerConnection, token: string, handle: string | null): Promise<Outcome> {
  const taken = await takenNames(admin, row.waba_id)
  const base = await baseName(admin, row)
  let name = row.name ?? nextFreeName(base, taken)
  for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt++) {
    if (name !== row.name && !(await reserveName(admin, row.id, name))) {
      taken.add(name)
      name = nextFreeName(base, taken)
      continue
    }
    const request = createRequest(row.content, name, handle)
    const result = await graphFetch<{ id?: string; status?: string; category?: string }>(`/${row.waba_id}/message_templates`, {
      method: 'POST',
      token,
      body: request,
    })
    if (result.ok && result.data.id) return { ok: true, template: await markSubmitted(admin, row, { ...result.data, id: result.data.id }, name, request.components) }
    if (!result.ok && result.error.metaSubcode === NAME_TAKEN_SUBCODE) {
      // Stesso nome su Meta: se e' lo stesso contenuto e' la creazione di un tentativo precedente (AC21).
      const existing = await findOnMeta(token, row.waba_id, name, row.language)
      if (existing && signature(existing.components ?? []) === signature(request.components)) {
        return { ok: true, template: await markSubmitted(admin, row, existing, name, existing.components ?? []) }
      }
      taken.add(name)
      name = nextFreeName(base, taken)
      row = { ...row, name: null }
      continue
    }
    if (!result.ok) return graphFailure(admin, connection, `creazione di ${name}`, result.error)
    return fail(502, META_BUSY)
  }
  return fail(409, 'Non è stato possibile trovare un nome libero per il template: cambia il titolo e riprova.')
}

/** Corregge su Meta un template rifiutato, con lo stesso nome (AC25). */
async function editOnMeta(admin: SupabaseClient, row: TemplateRow, connection: ServerConnection, token: string, handle: string | null): Promise<Outcome> {
  const components = metaComponents(row.content, handle)
  const result = await graphFetch<{ success?: boolean }>(`/${row.meta_template_id}`, {
    method: 'POST',
    token,
    body: { category: row.content.category, components },
  })
  if (!result.ok) return graphFailure(admin, connection, `modifica di ${row.name}`, result.error)
  return { ok: true, template: await markSubmitted(admin, row, { id: row.meta_template_id as string, status: 'PENDING' }, row.name as string, components) }
}

/**
 * "Manda a Meta": ricontrolla tutto sul server, verifica tetto e doppioni, carica il file d'esempio, poi crea il
 * template o corregge il rifiutato. Il prossimo allineamento arriva entro 2 minuti per vedere l'esito.
 */
export async function submitTemplate(admin: SupabaseClient, row: TemplateRow, connection: ServerConnection, options: { confirmed: boolean }): Promise<Outcome> {
  const block = editBlock(row)
  if (block) return fail(409, block.error, block.code)
  if (connection.status !== 'active') return fail(409, NOT_ACTIVE, 'not_active')

  const check = checkTemplate({ title: row.title, content: row.content, hasMedia: mediaFits(row.content.header, row.media_mime) })
  if (check.problems.length) return { ok: false, status: 422, error: 'Il template ha dei problemi da correggere.', problems: check.problems }
  if (!options.confirmed && check.warnings.some((w) => w.code === 'marketing_without_optout')) {
    return fail(409, 'Un template Marketing senza pulsante di disiscrizione: confermi di mandarlo così?', 'confirm_optout')
  }
  const twin = await duplicateOf(admin, row)
  if (twin) return fail(409, `Il template «${twin}» ha già lo stesso testo: Meta rifiuta i doppioni. Cambia il corpo o il piè di pagina.`)
  const editing = row.status === 'rejected' && !!row.meta_template_id
  if (!editing && (await capReached(admin, row.waba_id))) {
    return fail(409, "L'account WhatsApp ha raggiunto il numero massimo di template di Meta: elimina quelli che non usi e riprova.", 'cap')
  }

  const token = connectionToken(connection)
  let handle: string | null = null
  if (row.media_path && mediaFits(row.content.header, row.media_mime)) {
    const upload = await uploadExample(admin, token, row.media_path, row.media_mime ?? '', row.media_name ?? 'esempio')
    if (!upload.ok) return { ok: false, status: 502, error: upload.reason, problems: [{ field: 'media', message: upload.reason }] }
    handle = upload.handle
  }

  const outcome = editing ? await editOnMeta(admin, row, connection, token, handle) : await createOnMeta(admin, row, connection, token, handle)
  if (outcome.ok) await syncSoon(admin, row.waba_id)
  return outcome
}

// ---------------------------------------------------------------- eliminazione

const GONE: TemplateStatus[] = ['deleted', 'pending_deletion']

/** Elimina una bozza, o una lingua del template su Meta (AC28). Meta non elimina i disattivati. */
export async function removeTemplate(admin: SupabaseClient, row: TemplateRow, connection: ServerConnection): Promise<{ ok: true } | Failure> {
  if (!row.meta_template_id) {
    if (row.status !== 'draft') return { ok: false, status: 409, error: LOCKS.not_editable }
    const { error } = await admin.from(TABLE).delete().eq('id', row.id)
    if (error) throw new Error(`Cannot delete WhatsApp template: ${error.message}`)
    return { ok: true }
  }
  if (row.status === 'disabled') return { ok: false, status: 409, error: 'Meta non consente di eliminare un template disattivato: resta nell\'elenco senza poter essere inviato.' }
  const campaign = await campaignUsingTemplate(admin, row.id)
  if (campaign) return { ok: false, status: 409, error: `Il template è usato dalla campagna «${campaign}»: eliminala o cambia template prima di eliminarlo.` }
  if (GONE.includes(row.status)) return { ok: false, status: 409, error: 'Il template è già in eliminazione.' }
  if (connection.status !== 'active') return { ok: false, status: 409, error: NOT_ACTIVE }
  const result = await deleteOnMeta(connectionToken(connection), row.waba_id, row.meta_template_id, row.name as string)
  if (!result.ok) return graphFailure(admin, connection, `eliminazione di ${row.name}`, result.error)
  const { error } = await admin.from(TABLE).update({ status: 'deleted', status_note: 'Eliminato dalla dashboard.' }).eq('id', row.id)
  if (error) throw new Error(`Cannot mark WhatsApp template deleted: ${error.message}`)
  return { ok: true }
}
