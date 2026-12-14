'use client'

import { useRef } from 'react'
import { CONTACT_NAME_VARIABLE, LIMITS, type TemplateContent } from '@/app/lib/whatsappCloud/templateContent'
import { inputClass, secondaryButton } from '../ui'
import { FieldShell, type ProblemsOf, type Update } from './fields'

/** Corpo del messaggio con la formattazione di WhatsApp e l'inserimento delle variabili dove si trova il cursore. */

const FORMATS = [
  { label: 'Grassetto', marker: '*', className: 'font-bold' },
  { label: 'Corsivo', marker: '_', className: 'italic' },
  { label: 'Barrato', marker: '~', className: 'line-through' },
  { label: 'Monospazio', marker: '```', className: 'font-mono' },
]

type Props = { content: TemplateContent; update: Update; disabled: boolean; problems: ProblemsOf }

export function BodyField({ content, update, disabled, problems }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)

  /** Sostituisce la selezione con `before + selezione + after` e rimette il cursore dentro. */
  function around(before: string, after: string, replace?: string) {
    const el = ref.current
    if (!el) return
    const { selectionStart: start, selectionEnd: end, value } = el
    const middle = replace ?? value.slice(start, end)
    const next = value.slice(0, start) + before + middle + after + value.slice(end)
    update((c) => ({ ...c, body: next }))
    requestAnimationFrame(() => {
      el.focus()
      const caret = start + before.length + middle.length + (replace === undefined ? 0 : after.length)
      el.setSelectionRange(replace === undefined ? start + before.length : caret, caret)
    })
  }

  function insertVariable(name: string) {
    if (!name) return
    if (name === CONTACT_NAME_VARIABLE && !content.variables.some((v) => v.name === name)) {
      update((c) => ({ ...c, variables: [...c.variables, { name, source: 'contact_name', example: 'Maria', fallback: 'cliente' }] }))
    }
    around('', '', `{{${name}}}`)
  }

  const names = content.variables.map((v) => v.name)
  const catalog = names.includes(CONTACT_NAME_VARIABLE) ? names : [CONTACT_NAME_VARIABLE, ...names]

  return (
    <FieldShell
      label="Testo del messaggio"
      htmlFor="template-body"
      count={{ value: content.body.trim().length, max: LIMITS.body }}
      hint="Le variabili si scrivono tra doppie graffe, per esempio {{nome}}: inseriscile dal menu. Per le emoji: Win + . su Windows, Ctrl + Cmd + Spazio su Mac."
      problems={problems('body')}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {FORMATS.map((f) => (
          <button key={f.label} type="button" className={secondaryButton} disabled={disabled} onClick={() => around(f.marker, f.marker)} title={`${f.label}: racchiude il testo selezionato tra ${f.marker}`}>
            <span className={f.className}>{f.label}</span>
          </button>
        ))}
        <select
          aria-label="Inserisci una variabile"
          className={`${secondaryButton} bg-transparent`}
          disabled={disabled}
          value=""
          onChange={(e) => insertVariable(e.target.value)}
        >
          <option value="">Inserisci variabile</option>
          {catalog.map((name) => (
            <option key={name} value={name}>{name === CONTACT_NAME_VARIABLE ? 'Nome del contatto' : name}</option>
          ))}
        </select>
      </div>
      <textarea
        id="template-body"
        ref={ref}
        value={content.body}
        onChange={(e) => update((c) => ({ ...c, body: e.target.value }))}
        rows={7}
        disabled={disabled}
        className={inputClass}
        placeholder="Ciao {{nome}}, ..."
      />
    </FieldShell>
  )
}
