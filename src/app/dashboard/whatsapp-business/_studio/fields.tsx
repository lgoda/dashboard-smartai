import type { TemplateContent } from '@/app/lib/whatsappCloud/templateContent'

/** Pezzi comuni ai campi dell'editor: etichetta, aiuto, contatore e problemi accanto al campo. */

export type Update = (change: (content: TemplateContent) => TemplateContent) => void
export type ProblemsOf = (field: string) => string[]

export function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null
  return (
    <ul className="space-y-0.5">
      {list.map((text, index) => <li key={index} className="text-xs text-red-300">{text}</li>)}
    </ul>
  )
}

type ShellProps = { label: string; htmlFor?: string; hint?: React.ReactNode; count?: { value: number; max: number }; problems?: string[]; children: React.ReactNode }

export function FieldShell({ label, htmlFor, hint, count, problems = [], children }: ShellProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium text-[var(--text)]">{label}</label>
        {count && (
          <span className={`font-mono text-xs ${count.value > count.max ? 'text-red-300' : 'text-[var(--mute-2)]'}`}>{count.value} / {count.max}</span>
        )}
      </div>
      {hint && <p className="text-xs text-[var(--mute)]">{hint}</p>}
      {children}
      <Problems list={problems} />
    </div>
  )
}

/** Nome di variabile valido per lo studio: minuscole senza accenti e trattini bassi. */
export function variableName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30)
}
