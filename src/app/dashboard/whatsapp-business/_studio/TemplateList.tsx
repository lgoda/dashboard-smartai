import Link from 'next/link'
import { CATEGORY_LABELS, LANGUAGES, QUALITY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { formatDay } from '../format'
import { StatusBadge, Tag } from './StatusBadge'
import { studioPath, type StudioTemplate } from './studioTypes'

/** I template dell'account per stato: prima quelli in uso, poi in revisione, rifiutati, bozze e fermi (AC1). */

const GROUPS: Array<{ title: string; statuses: string[] }> = [
  { title: 'Approvati', statuses: ['approved'] },
  { title: 'In revisione', statuses: ['pending', 'in_appeal'] },
  { title: 'Rifiutati', statuses: ['rejected'] },
  { title: 'Bozze', statuses: ['draft'] },
  { title: 'Fermi', statuses: ['paused', 'disabled', 'limit_exceeded'] },
  { title: 'In eliminazione o archiviati', statuses: ['pending_deletion', 'archived'] },
]

export const languageLabel = (code: string) => LANGUAGES.find((l) => l.code === code)?.label ?? code

function Row({ t, connectionId }: { t: StudioTemplate; connectionId: string }) {
  const category = t.category ?? t.content.category
  const qualityTone = t.quality === 'red' ? 'red' : t.quality === 'yellow' ? 'amber' : 'mute'
  return (
    <li>
      <Link href={studioPath(connectionId, t.id)} className="flex items-start gap-4 px-4 py-3 hover:bg-[var(--surface-2)] transition-colors">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[var(--text)] font-medium break-words">{t.title}</p>
          <p className="text-xs text-[var(--mute)]">
            <span className="font-mono">{t.name ?? 'nome assegnato all\'invio a Meta'}</span>
            {' · '}{languageLabel(t.language)}{' · '}{CATEGORY_LABELS[category] ?? category}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {t.version > 1 && <Tag>Versione {t.version}</Tag>}
            {t.source === 'external' && <Tag>Creato fuori dalla dashboard</Tag>}
            {!t.supported && <Tag tone="red" title={t.unsupported_reason ?? undefined}>Non supportato</Tag>}
            {t.superseded_at && <Tag>Sostituito dalla versione nuova</Tag>}
            {t.status === 'approved' && t.quality && <Tag tone={qualityTone}>Qualità: {QUALITY_LABELS[t.quality] ?? t.quality}</Tag>}
            {t.correct_category && t.correct_category !== category && (
              <Tag tone="amber">
                Diventa {CATEGORY_LABELS[t.correct_category] ?? t.correct_category}
                {t.category_change_at ? ` dal ${formatDay(t.category_change_at)}` : ''}
              </Tag>
            )}
          </div>
          {t.status_note && <p className="text-xs text-[var(--mute)]">{t.status_note}</p>}
        </div>
        <StatusBadge status={t.status} />
      </Link>
    </li>
  )
}

export function TemplateList({ templates, connectionId }: { templates: StudioTemplate[]; connectionId: string }) {
  return (
    <div className="space-y-5">
      {GROUPS.map((group) => {
        const items = templates.filter((t) => group.statuses.includes(t.status))
        if (items.length === 0) return null
        return (
          <section key={group.title} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--mute)]">
              {group.title} <span className="font-mono">({items.length})</span>
            </h3>
            <ul className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line-soft)] overflow-hidden">
              {items.map((t) => <Row key={t.id} t={t} connectionId={connectionId} />)}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
