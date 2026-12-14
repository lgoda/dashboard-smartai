import { CATEGORY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { TEMPLATE_STARTERS } from '@/app/lib/whatsappCloud/templateStarters'
import { secondaryButton } from '../ui'

/** Scelta del punto di partenza: un modello curato o un template vuoto. Diventa una bozza, niente parte verso Meta. */

type Props = { busy: boolean; onCreate: (starter: string | null) => void; onClose: () => void }

const card = 'text-left p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--amber)] hover:bg-[var(--surface-2)] disabled:opacity-40 transition-colors cursor-pointer'

export function NewTemplatePanel({ busy, onCreate, onClose }: Props) {
  return (
    <section className="space-y-3" aria-label="Nuovo template">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">Da dove parti?</h2>
        <button type="button" className={secondaryButton} onClick={onClose}>Chiudi</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button type="button" className={card} disabled={busy} onClick={() => onCreate(null)}>
          <p className="text-[var(--text)] font-medium">Template vuoto</p>
          <p className="text-sm text-[var(--mute)] mt-1">Scrivi tutto da zero.</p>
        </button>
        {TEMPLATE_STARTERS.map((starter) => (
          <button key={starter.key} type="button" className={card} disabled={busy} onClick={() => onCreate(starter.key)}>
            <p className="text-[var(--text)] font-medium">{starter.title}</p>
            <p className="text-sm text-[var(--mute)] mt-1">{starter.description}</p>
            <p className="text-xs text-[var(--mute-2)] mt-2">{CATEGORY_LABELS[starter.content.category]}</p>
          </button>
        ))}
      </div>
    </section>
  )
}
