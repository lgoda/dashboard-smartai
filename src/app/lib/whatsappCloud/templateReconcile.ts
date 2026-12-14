/**
 * Confronto tra il registro dei template di un account WhatsApp e l'elenco letto da Meta: cosa aggiornare, cosa
 * adottare, cosa segnare eliminato, quali versioni sostituire e quali avvisi aprire. Puro: nessun accesso a rete o
 * database, cosi' si prova con una Meta simulata.
 */

import { contentFromMeta, unsupportedReason, type MetaComponent, type MetaTemplate } from './templateModel'
import { CATEGORY_LABELS, type TemplateContent } from './templateContent'
import { pricePerMessage } from './pricing'

export type TemplateStatus =
  | 'draft' | 'pending' | 'approved' | 'rejected' | 'paused' | 'disabled' | 'in_appeal'
  | 'limit_exceeded' | 'pending_deletion' | 'deleted' | 'archived'

export type RegistryRow = {
  id: string
  waba_id: string
  family_id: string
  version: number
  source: 'dashboard' | 'external'
  title: string
  name: string | null
  language: string
  category: string | null
  correct_category: string | null
  status: TemplateStatus
  rejected_reason: string | null
  quality: string | null
  meta_template_id: string | null
  superseded_at: string | null
}

/** Un template come lo elenca `GET /{waba}/message_templates`. */
export type ListedTemplate = MetaTemplate & {
  id: string
  status?: string
  rejected_reason?: string
  quality_score?: { score?: string }
  correct_category?: string
  /** Data della Graph API in ISO 8601, per esempio `2026-12-10T10:00:00+0000`. */
  last_updated_time?: string
}

export const LISTED_FIELDS =
  'id,name,language,status,category,parameter_format,components,rejected_reason,quality_score,correct_category,last_updated_time'

export type RowPatch = Record<string, unknown>
export type NewRow = Record<string, unknown> & { family_id: string; name: string; language: string }
export type TemplateAlert = { rowId: string; key: string; resolveKey: string | null; severity: 'info' | 'warning' | 'critical'; message: string }
export type Supersede = { id: string; name: string; metaId: string; patch: RowPatch; deleteOnMeta: boolean }

export type ReconcilePlan = {
  updates: Array<{ id: string; patch: RowPatch }>
  inserts: NewRow[]
  supersede: Supersede[]
  alerts: TemplateAlert[]
  /** Template presenti su Meta, eliminati esclusi: si confronta con il tetto. */
  count: number
  /** Qualcosa e' in revisione: il prossimo controllo arriva prima. */
  hasPending: boolean
}

const META_STATUSES = new Set<TemplateStatus>([
  'pending', 'approved', 'rejected', 'paused', 'disabled', 'in_appeal', 'limit_exceeded', 'pending_deletion', 'deleted', 'archived',
])
const GONE = new Set<TemplateStatus>(['deleted', 'pending_deletion'])

export function statusFromMeta(status: string | undefined): TemplateStatus {
  const lower = (status ?? '').toLowerCase() as TemplateStatus
  return META_STATUSES.has(lower) ? lower : 'pending'
}

const REJECTED_FOR_CATEGORY = 'Per Meta il testo non corrisponde alla categoria scelta: un testo promozionale va come Marketing.'
const REJECTIONS = new Map([
  ['ABUSIVE_CONTENT', 'Per Meta il testo va contro le sue regole sui contenuti: riscrivilo in modo neutro.'],
  ['SCAM', 'Per Meta il testo può sembrare una truffa: togli promesse eccessive e indirizzi poco chiari.'],
  ['PROMOTIONAL', 'Per Meta il testo contiene una promozione, che un template di Utilità non può avere: togli la promozione o scegli Marketing.'],
  ['INCORRECT_CATEGORY', REJECTED_FOR_CATEGORY],
  ['TAG_CONTENT_MISMATCH', REJECTED_FOR_CATEGORY],
  ['INVALID_FORMAT', 'Per Meta il formato non è valido: controlla variabili, esempi e punteggiatura.'],
  ['CATEGORY_NOT_AVAILABLE', 'La categoria scelta non è disponibile per questo account WhatsApp.'],
])
const REJECTED_WITHOUT_REASON = 'Meta non ha indicato il motivo: rileggi il testo seguendo le indicazioni dello studio e rimandalo.'

/** Il motivo del rifiuto in italiano, mai il codice di Meta. */
export function rejectionText(reason: string | null | undefined): string {
  return REJECTIONS.get(reason ?? '') ?? REJECTED_WITHOUT_REASON
}

/** La nota in italiano che lo studio mostra accanto allo stato. */
export function statusNote(status: TemplateStatus, rejectedReason: string | null): string | null {
  switch (status) {
    case 'pending': return 'In revisione da Meta: di solito bastano pochi minuti, al massimo 24 ore.'
    case 'rejected': return rejectionText(rejectedReason)
    case 'paused': return 'Messo in pausa da Meta per la qualità: la prima pausa dura 3 ore, la seconda 6, poi il template viene disattivato. Prima di riprendere cambia testo o destinatari.'
    case 'disabled': return 'Disattivato da Meta per la qualità: non si può più inviare. Crea una nuova versione o duplicalo.'
    case 'in_appeal': return 'Ricorso in esame da Meta.'
    case 'limit_exceeded': return "Meta non lo accetta: l'account ha raggiunto il numero massimo di template."
    case 'pending_deletion': return 'In eliminazione: Meta lo toglie dopo aver consegnato i messaggi già inviati.'
    case 'deleted': return 'Eliminato su Meta.'
    case 'archived': return 'Archiviato da Meta perché non usato da 12 mesi: non si può inviare e Meta lo elimina dopo 28 giorni.'
    default: return null
  }
}

const label = (row: Pick<RegistryRow, 'title' | 'language'>) => `Il template «${row.title}» (${row.language})`
const categoryLabel = (category: string) => CATEGORY_LABELS[category] ?? category
const price = (category: string) => {
  const value = pricePerMessage(category)
  return value === null ? '' : ` Ogni invio costa circa ${value.toLocaleString('it-IT', { maximumFractionDigits: 4 })} €.`
}

/** L'ora dell'ultima modifica su Meta, o null se manca o non e' una data leggibile: serve solo a mostrarla. */
export function metaUpdatedAt(value: string | undefined): string | null {
  const ms = value ? Date.parse(value) : NaN
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}

/** Il primo giorno del mese successivo: Meta applica le categorie corrette allora. */
export function nextMonthStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
}

function statusAlert(row: RegistryRow, status: TemplateStatus, rejectedReason: string | null): TemplateAlert | null {
  const base = { rowId: row.id, key: `template:${row.id}:${status}`, resolveKey: `template:${row.id}:${row.status}` }
  switch (status) {
    case 'approved': {
      const replaces = row.version > 1 ? ' Da ora parte questa versione e la precedente viene tolta da Meta.' : ''
      return { ...base, severity: 'info', message: `${label(row)} è stato approvato da Meta.${replaces}` }
    }
    case 'rejected':
      return { ...base, severity: 'warning', message: `${label(row)} è stato rifiutato da Meta. ${rejectionText(rejectedReason)}` }
    case 'paused':
      return { ...base, severity: 'warning', message: `${label(row)} è stato messo in pausa da Meta per la qualità.` }
    case 'disabled':
      return { ...base, severity: 'critical', message: `${label(row)} è stato disattivato da Meta e non si può più inviare.` }
    case 'archived':
      return { ...base, severity: 'warning', message: `${label(row)} è stato archiviato da Meta perché non usato da 12 mesi: verrà eliminato dopo 28 giorni.` }
    default:
      return null
  }
}

function contentChange(row: RegistryRow, listed: ListedTemplate): RowPatch {
  if (row.source !== 'external') return {}
  const reason = unsupportedReason(listed)
  return { content: contentFromMeta(listed) as TemplateContent, supported: reason === null, unsupported_reason: reason }
}

/** Gli avvisi di categoria e qualita' per un template gia' noto. */
function changeAlerts(row: RegistryRow, category: string | null, correct: string | null, quality: string | null): TemplateAlert[] {
  const alerts: TemplateAlert[] = []
  if (row.category && category && category !== row.category) {
    alerts.push({
      rowId: row.id, key: `template:${row.id}:category:${category}`, resolveKey: null, severity: 'warning',
      message: `Meta ha cambiato la categoria del template «${row.title}» da ${categoryLabel(row.category)} a ${categoryLabel(category)}.${price(category)}`,
    })
  }
  if (correct && correct !== row.correct_category) {
    alerts.push({
      rowId: row.id, key: `template:${row.id}:correct:${correct}`, resolveKey: null, severity: 'warning',
      message: `Meta cambierà la categoria del template «${row.title}» in ${categoryLabel(correct)} dal primo giorno del mese prossimo.${price(correct)} Per contestare, usa WhatsApp Manager.`,
    })
  }
  if (quality && quality !== row.quality && (quality === 'red' || quality === 'yellow')) {
    alerts.push({
      rowId: row.id, key: `template:${row.id}:quality:${quality}`, resolveKey: row.quality ? `template:${row.id}:quality:${row.quality}` : null,
      severity: 'warning',
      message: quality === 'red'
        ? `Qualità bassa per il template «${row.title}»: molti destinatari lo bloccano o lo segnalano e Meta può metterlo in pausa.`
        : `Qualità in calo per il template «${row.title}»: alcuni destinatari lo bloccano o lo segnalano.`,
    })
  }
  return alerts
}

function newRow(wabaId: string, listed: ListedTemplate, familyId: string, now: string, status: TemplateStatus, quality: string | null, correct: string | null): NewRow {
  const reason = unsupportedReason(listed)
  return {
    waba_id: wabaId,
    family_id: familyId,
    version: 1,
    source: 'external',
    title: listed.name,
    name: listed.name,
    language: listed.language,
    category: listed.category ?? null,
    correct_category: correct,
    category_change_at: correct ? nextMonthStart(new Date(now)) : null,
    status,
    rejected_reason: listed.rejected_reason ?? null,
    status_note: statusNote(status, listed.rejected_reason ?? null),
    quality,
    meta_template_id: listed.id,
    content: contentFromMeta(listed),
    meta_components: (listed.components ?? []) as MetaComponent[],
    parameter_format: listed.parameter_format ?? null,
    supported: reason === null,
    unsupported_reason: reason,
    approved_at: status === 'approved' ? now : null,
    meta_updated_at: metaUpdatedAt(listed.last_updated_time),
    synced_at: now,
  }
}

/** Le versioni piu' vecchie di una famiglia con una versione approvata piu' recente: sostituite e, se si puo', tolte da Meta. */
function supersededVersions(rows: RegistryRow[], listedIds: Set<string>, now: string): Supersede[] {
  const newestApproved = new Map<string, number>()
  for (const row of rows) {
    if (row.status === 'approved' && row.version > (newestApproved.get(row.family_id) ?? 0)) newestApproved.set(row.family_id, row.version)
  }
  const result: Supersede[] = []
  for (const row of rows) {
    const newest = newestApproved.get(row.family_id)
    if (!newest || row.version >= newest || !row.meta_template_id || !row.name || GONE.has(row.status) || row.status === 'draft') continue
    const deleteOnMeta = row.status !== 'disabled' && listedIds.has(row.meta_template_id)
    if (row.superseded_at && !deleteOnMeta) continue
    result.push({
      id: row.id,
      name: row.name,
      metaId: row.meta_template_id,
      deleteOnMeta,
      patch: { superseded_at: row.superseded_at ?? now, status_note: `Sostituito dalla versione ${newest}.` },
    })
  }
  return result
}

/**
 * Il piano di allineamento. `listed` e' l'elenco completo di Meta: un template assente e' stato eliminato.
 * `newId` da' l'identificativo di famiglia dei template adottati.
 */
export function reconcile(wabaId: string, rows: RegistryRow[], listed: ListedTemplate[], now: string, newId: () => string): ReconcilePlan {
  const plan: ReconcilePlan = { updates: [], inserts: [], supersede: [], alerts: [], count: 0, hasPending: false }
  const byMetaId = new Map(rows.filter((r) => r.meta_template_id).map((r) => [r.meta_template_id as string, r]))
  const byName = new Map(rows.filter((r) => r.name && !r.meta_template_id && !GONE.has(r.status)).map((r) => [`${r.name}|${r.language}`, r]))
  const after = new Map(rows.map((r) => [r.id, { ...r }]))

  for (const item of listed) {
    const status = statusFromMeta(item.status)
    const quality = item.quality_score?.score ? item.quality_score.score.toLowerCase() : null
    const correct = item.correct_category && item.correct_category !== item.category ? item.correct_category : null
    if (!GONE.has(status)) plan.count++
    if (status === 'pending' || status === 'in_appeal') plan.hasPending = true

    const row = byMetaId.get(item.id) ?? byName.get(`${item.name}|${item.language}`)
    if (!row) {
      plan.inserts.push(newRow(wabaId, item, newId(), now, status, quality, correct))
      continue
    }
    const rejectedReason = status === 'rejected' ? item.rejected_reason ?? null : null
    const categoryChangeAt = correct === null ? null : correct === row.correct_category ? undefined : nextMonthStart(new Date(now))
    const patch: RowPatch = {
      meta_template_id: item.id,
      status,
      category: item.category ?? row.category,
      correct_category: correct,
      ...(categoryChangeAt !== undefined ? { category_change_at: categoryChangeAt } : {}),
      rejected_reason: rejectedReason,
      quality,
      meta_components: item.components ?? [],
      parameter_format: item.parameter_format ?? null,
      meta_updated_at: metaUpdatedAt(item.last_updated_time),
      synced_at: now,
      ...contentChange(row, item),
    }
    if (status !== row.status) {
      patch.status_note = statusNote(status, rejectedReason)
      if (status === 'approved') patch.approved_at = now
      const alert = row.superseded_at ? null : statusAlert(row, status, rejectedReason)
      if (alert) plan.alerts.push(alert)
    }
    plan.alerts.push(...changeAlerts(row, item.category ?? null, correct, quality))
    plan.updates.push({ id: row.id, patch })
    Object.assign(after.get(row.id) as RegistryRow, { status, meta_template_id: item.id })
  }

  const listedIds = new Set(listed.map((item) => item.id))
  for (const row of rows) {
    if (!row.meta_template_id || listedIds.has(row.meta_template_id) || row.status === 'deleted') continue
    plan.updates.push({ id: row.id, patch: { status: 'deleted', status_note: statusNote('deleted', null), synced_at: now } })
    ;(after.get(row.id) as RegistryRow).status = 'deleted'
    if (row.status === 'approved' && !row.superseded_at) {
      plan.alerts.push({
        rowId: row.id, key: `template:${row.id}:deleted`, resolveKey: `template:${row.id}:${row.status}`, severity: 'warning',
        message: `${label(row)} non è più su Meta: è stato eliminato fuori dalla dashboard e non si può più inviare.`,
      })
    }
  }

  plan.supersede = supersededVersions([...after.values()], listedIds, now)
  return plan
}
