'use client'

import { useState } from 'react'
import Link from 'next/link'
import { TemplatePreview } from '@/app/dashboard/whatsapp-business/_studio/TemplatePreview'
import { ErrorBox, inputClass, primaryButton } from '@/app/dashboard/whatsapp-business/ui'
import { campaignValues, mappingProblems, SOURCE_LABELS, type VariableMap, type VariableMapping, type VariableSource } from '@/app/lib/whatsappCloud/campaignValues'
import { CATEGORY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { label, MESSAGE_EDITABLE, Notice, Section, type Detail, type Patch, type TemplateOption } from './shared'

/** Template approvato, collegamento delle variabili ai dati dei contatti e anteprima su contatti veri (AC1, AC4, AC5). */

const SOURCES = Object.keys(SOURCE_LABELS) as VariableSource[]

/** Alla scelta di un template: il nome del contatto si collega da solo, il resto lo sceglie il cliente. */
function initialMap(t: TemplateOption | undefined): VariableMap {
  const map: VariableMap = {}
  for (const slot of t?.slots ?? []) {
    if (slot.source === 'contact_name') map[slot.name] = { source: 'first_name', fallback: slot.fallback || 'cliente' }
  }
  return map
}

function MappingRow({ slotLabel, value, columns, disabled, onChange }: {
  slotLabel: string
  value: VariableMapping | undefined
  columns: string[]
  disabled: boolean
  onChange: (m: VariableMapping | undefined) => void
}) {
  const m = value
  return (
    <div className="rounded-lg border border-[var(--line)] p-3 space-y-2">
      <p className="text-sm font-medium text-[var(--text)]">{slotLabel}</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <select className={inputClass} disabled={disabled} aria-label={`Fonte di ${slotLabel}`} value={m?.source ?? ''}
          onChange={(e) => onChange(e.target.value ? { source: e.target.value as VariableSource, column: null, value: null, fallback: m?.fallback ?? '' } : undefined)}>
          <option value="">Scegli il dato…</option>
          {SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
        </select>
        {m?.source === 'column' && (
          <select className={inputClass} disabled={disabled} aria-label={`Colonna di ${slotLabel}`} value={m.column ?? ''} onChange={(e) => onChange({ ...m, column: e.target.value })}>
            <option value="">{columns.length ? 'Scegli la colonna…' : 'Importa prima un file'}</option>
            {columns.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        {m?.source === 'fixed' && (
          <input className={inputClass} disabled={disabled} aria-label={`Testo fisso di ${slotLabel}`} placeholder="Testo uguale per tutti" value={m.value ?? ''} onChange={(e) => onChange({ ...m, value: e.target.value })} />
        )}
        {m && m.source !== 'fixed' && (
          <input className={inputClass} disabled={disabled} aria-label={`Valore di riserva di ${slotLabel}`} placeholder="Se il dato manca, usa…" value={m.fallback ?? ''} onChange={(e) => onChange({ ...m, fallback: e.target.value })} />
        )}
      </div>
    </div>
  )
}

export function MessageSection({ detail, onSave }: { detail: Detail; onSave: Patch }) {
  const c = detail.campaign
  const editable = MESSAGE_EDITABLE.includes(c.status)
  const [templateId, setTemplateId] = useState(c.template_id ?? '')
  const [map, setMap] = useState<VariableMap>(c.variable_map ?? {})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const options = detail.template && !detail.templates.some((t) => t.id === detail.template?.id) ? [detail.template, ...detail.templates] : detail.templates
  const template = options.find((t) => t.id === templateId)
  const slots = template?.slots ?? []
  const problems = template ? mappingProblems(map, slots) : []
  const samples = detail.samples.slice(0, 3)
  const changed = templateId !== (c.template_id ?? '') || JSON.stringify(map) !== JSON.stringify(c.variable_map ?? {})

  function choose(id: string) {
    setTemplateId(id)
    setMap(id === c.template_id ? c.variable_map ?? {} : initialMap(options.find((t) => t.id === id)))
  }

  async function save() {
    setBusy(true)
    setError(await onSave({ templateId: templateId || null, variableMap: map }))
    setBusy(false)
  }

  return (
    <Section title="Messaggio" hint="Il template approvato da Meta e da dove prendere ogni variabile.">
      {!editable && <Notice tone="info">Per cambiare il messaggio metti prima in pausa la campagna.</Notice>}
      {detail.template && detail.template.status !== 'approved' && (
        <Notice tone="bad">Il template scelto non è più approvato da Meta: scegline un altro prima di riprendere.</Notice>
      )}
      {options.length === 0 ? (
        <Notice tone="warn">
          Nessun template approvato per questo numero.{' '}
          <Link className="underline" href={`/dashboard/whatsapp-business/${c.connection_id}/template`}>Apri lo studio dei template</Link> per crearne uno.
        </Notice>
      ) : (
        <div>
          <label className={label} htmlFor="campaign-template">Template</label>
          <select id="campaign-template" className={inputClass} disabled={!editable} value={templateId} onChange={(e) => choose(e.target.value)}>
            <option value="">Scegli un template…</option>
            {options.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · {CATEGORY_LABELS[t.category ?? ''] ?? t.category ?? 'Categoria non indicata'} · {t.language}
              </option>
            ))}
          </select>
          {template && !template.mediaReady && <p className="text-sm text-red-300 mt-1">Il file dell&apos;intestazione manca: caricalo nello studio dei template.</p>}
        </div>
      )}

      {template && slots.length > 0 && (
        <div className="space-y-2">
          <p className={label}>Variabili</p>
          {slots.map((slot) => (
            <MappingRow key={slot.name} slotLabel={slot.label} value={map[slot.name]} columns={detail.columns} disabled={!editable}
              onChange={(m) => setMap((prev) => {
                const next = { ...prev }
                if (m) next[slot.name] = m
                else delete next[slot.name]
                return next
              })} />
          ))}
          {problems.length > 0 && <ul className="text-sm text-yellow-200 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        </div>
      )}

      {template && (
        <div className="space-y-2">
          <p className={label}>{samples.length ? 'Anteprima sui primi contatti della lista' : "Anteprima con i valori d'esempio"}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {(samples.length ? samples : [null]).map((r, i) => {
              const result = r ? campaignValues(map, slots, r) : null
              return (
                <div key={r?.id ?? i} className="space-y-1 min-w-0">
                  {r && <p className="text-xs text-[var(--mute)] font-mono truncate">{r.full_name || [r.first_name, r.last_name].filter(Boolean).join(' ') || r.phone_e164}</p>}
                  <TemplatePreview content={template.content} values={result?.values} />
                  {result && result.missing.length > 0 && <p className="text-xs text-red-300">Senza valore: {result.missing.join(', ')}. Questo contatto non riceverebbe il messaggio.</p>}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <ErrorBox text={error} />
      {editable && (
        <button type="button" className={primaryButton} disabled={busy || !changed} onClick={save}>
          {busy ? 'Salvataggio…' : 'Salva il messaggio'}
        </button>
      )}
    </Section>
  )
}
