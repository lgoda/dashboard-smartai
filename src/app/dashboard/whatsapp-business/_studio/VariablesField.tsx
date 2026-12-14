'use client'

import { useState } from 'react'
import type { TemplateContent, TemplateVariable } from '@/app/lib/whatsappCloud/templateContent'
import { dangerButton, inputClass, secondaryButton } from '../ui'
import { FieldShell, Problems, variableName, type ProblemsOf, type Update } from './fields'

/**
 * Le variabili del template: da dove prendono il valore, l'esempio per la revisione di Meta e il valore di riserva
 * usato quando il dato manca.
 */

type Props = { content: TemplateContent; update: Update; disabled: boolean; problems: ProblemsOf }

export function VariablesField({ content, update, disabled, problems }: Props) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const linkVariables = new Set(content.buttons.flatMap((b) => (b.type === 'url' && b.variable ? [b.variable] : [])))

  const change = (name: string, patch: Partial<TemplateVariable>) =>
    update((c) => ({ ...c, variables: c.variables.map((v) => (v.name === name ? { ...v, ...patch } : v)) }))

  function add() {
    const name = variableName(draft)
    if (!name) return setError('Scrivi un nome, per esempio «scadenza».')
    if (content.variables.some((v) => v.name === name)) return setError(`La variabile «${name}» c'è già.`)
    update((c) => ({ ...c, variables: [...c.variables, { name, source: 'custom', example: '', fallback: '' }] }))
    setDraft('')
    setError(null)
  }

  return (
    <FieldShell
      label="Variabili"
      hint="Per ogni variabile: un esempio realistico, che Meta guarda in revisione, e un valore di riserva, usato se il dato del contatto manca."
    >
      {content.variables.length > 0 && (
        <ul className="space-y-2">
          {content.variables.map((v) => (
            <li key={v.name} className="p-3 rounded-lg border border-[var(--line)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm text-[var(--text)]">{`{{${v.name}}}`}</span>
                {linkVariables.has(v.name) ? (
                  <span className="text-xs text-[var(--mute)]">Fine dell&apos;indirizzo di un pulsante</span>
                ) : (
                  <button type="button" className={dangerButton} disabled={disabled} onClick={() => update((c) => ({ ...c, variables: c.variables.filter((x) => x.name !== v.name) }))}>
                    Togli
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs text-[var(--mute)] space-y-1">
                  <span>Valore</span>
                  <select value={v.source} disabled={disabled} onChange={(e) => change(v.name, { source: e.target.value as TemplateVariable['source'] })} className={inputClass}>
                    <option value="contact_name">Nome del contatto</option>
                    <option value="custom">Scelto all&apos;invio</option>
                  </select>
                </label>
                <label className="text-xs text-[var(--mute)] space-y-1">
                  <span>Esempio per Meta</span>
                  <input value={v.example} disabled={disabled} onChange={(e) => change(v.name, { example: e.target.value })} className={inputClass} placeholder="Es. Maria" />
                </label>
                <label className="text-xs text-[var(--mute)] space-y-1">
                  <span>Valore di riserva</span>
                  <input value={v.fallback} disabled={disabled} onChange={(e) => change(v.name, { fallback: e.target.value })} className={inputClass} placeholder="Es. cliente" />
                </label>
              </div>
              <Problems list={problems(`variable:${v.name}`)} />
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="space-y-1">
          <div className="flex gap-2">
            <input
              aria-label="Nome della nuova variabile"
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
              placeholder="Nuova variabile, es. scadenza"
              className={inputClass}
            />
            <button type="button" className={`${secondaryButton} whitespace-nowrap`} onClick={add}>Aggiungi</button>
          </div>
          {error && <p className="text-xs text-red-300">{error}</p>}
        </div>
      )}
    </FieldShell>
  )
}
