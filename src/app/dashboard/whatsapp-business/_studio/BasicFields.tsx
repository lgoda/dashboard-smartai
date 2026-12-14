'use client'

import { PRICE_LIST } from '@/app/lib/whatsappCloud/pricing'
import { LANGUAGES, LIMITS, type TemplateCategory, type TemplateContent } from '@/app/lib/whatsappCloud/templateContent'
import { technicalName } from '@/app/lib/whatsappCloud/templateModel'
import { inputClass } from '../ui'
import { FieldShell, type ProblemsOf, type Update } from './fields'
import type { StudioTemplate } from './studioTypes'

/** Titolo, categoria, lingua e piè di pagina. */

export const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 4 })

type Common = { content: TemplateContent; update: Update; disabled: boolean; problems: ProblemsOf }

export function TitleField({ row, title, onChange, disabled, problems }: { row: StudioTemplate; title: string; onChange: (v: string) => void; disabled: boolean; problems: ProblemsOf }) {
  const name = row.name ?? (row.version > 1 ? `il nome della prima versione con _v${row.version}` : technicalName(title))
  return (
    <FieldShell
      label="Titolo"
      htmlFor="template-title"
      count={{ value: title.trim().length, max: LIMITS.title }}
      hint={<>Lo vedi solo tu. Su Meta il template si chiamerà <span className="font-mono">{name}</span>{row.name ? '' : ', se il nome è libero'}.</>}
      problems={problems('title')}
    >
      <input id="template-title" value={title} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={inputClass} placeholder="Es. Promozione di gennaio" />
    </FieldShell>
  )
}

const CATEGORIES: Array<{ value: TemplateCategory; label: string; text: string }> = [
  { value: 'MARKETING', label: 'Marketing', text: 'Promozioni, offerte, novità, inviti a tornare.' },
  { value: 'UTILITY', label: 'Utilità', text: 'Aggiornamenti su un ordine, un appuntamento o un servizio già richiesto dal contatto.' },
]

export function CategoryField({ content, update, disabled, problems }: Common) {
  return (
    <FieldShell label="Categoria" hint="Meta controlla la categoria e può cambiarla: un testo promozionale diventa Marketing." problems={problems('category')}>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Categoria">
        {CATEGORIES.map((c) => {
          const checked = content.category === c.value
          return (
            <label
              key={c.value}
              className={`p-3 rounded-lg border cursor-pointer transition-colors ${checked ? 'border-[var(--amber)] bg-[var(--surface-2)]' : 'border-[var(--line)] hover:bg-[var(--surface-2)]'} ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
            >
              <input type="radio" name="category" className="sr-only" checked={checked} disabled={disabled} onChange={() => update((x) => ({ ...x, category: c.value }))} />
              <span className="block text-sm font-medium text-[var(--text)]">{c.label}</span>
              <span className="block text-xs text-[var(--mute)] mt-0.5">{c.text}</span>
              <span className="block text-xs text-[var(--mute)] mt-1 font-mono">{euro.format(PRICE_LIST.perMessage[c.value])} a messaggio</span>
            </label>
          )
        })}
      </div>
    </FieldShell>
  )
}

export function LanguageField({ content, update, disabled, locked, problems }: Common & { locked: boolean }) {
  return (
    <FieldShell
      label="Lingua"
      htmlFor="template-language"
      hint={locked ? 'Un template rifiutato si corregge nella stessa lingua.' : 'La lingua in cui è scritto il testo: Meta la verifica.'}
      problems={problems('language')}
    >
      <select id="template-language" value={content.language} disabled={disabled || locked} onChange={(e) => update((c) => ({ ...c, language: e.target.value }))} className={inputClass}>
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
    </FieldShell>
  )
}

export function FooterField({ content, update, disabled, problems }: Common) {
  return (
    <FieldShell
      label="Piè di pagina"
      htmlFor="template-footer"
      count={{ value: content.footer.trim().length, max: LIMITS.footer }}
      hint="Facoltativo: una riga in grigio sotto il testo, senza variabili."
      problems={problems('footer')}
    >
      <input id="template-footer" value={content.footer} disabled={disabled} onChange={(e) => update((c) => ({ ...c, footer: e.target.value }))} className={inputClass} placeholder="Es. Messaggio promozionale" />
    </FieldShell>
  )
}
