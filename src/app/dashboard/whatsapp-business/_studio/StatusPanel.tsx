import { CATEGORY_LABELS, QUALITY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { formatDateTime, formatDay } from '../format'
import { StatusBadge, Tag } from './StatusBadge'
import type { StudioTemplate } from './studioTypes'
import { languageLabel } from './TemplateList'

/** Stato del template su Meta: nome tecnico, categoria decisa da Meta, qualita', motivo di un rifiuto, date. */

export function StatusPanel({ t }: { t: StudioTemplate }) {
  const category = t.category ?? t.content.category
  const changedByMeta = t.requested_category && t.category && t.requested_category !== t.category
  return (
    <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-2" aria-label="Stato su Meta">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={t.status} />
        {t.version > 1 && <Tag>Versione {t.version}</Tag>}
        {t.source === 'external' && <Tag>Creato fuori dalla dashboard</Tag>}
        {!t.supported && <Tag tone="red">Non supportato</Tag>}
        {t.status === 'approved' && t.quality && (
          <Tag tone={t.quality === 'red' ? 'red' : t.quality === 'yellow' ? 'amber' : 'mute'}>Qualità: {QUALITY_LABELS[t.quality] ?? t.quality}</Tag>
        )}
      </div>
      <p className="text-sm text-[var(--mute)]">
        Nome su Meta: <span className="font-mono text-[var(--text)]">{t.name ?? 'assegnato al primo invio'}</span>
        {' · '}{languageLabel(t.language)}{' · '}{CATEGORY_LABELS[category] ?? category}
      </p>
      {t.status_note && <p className={`text-sm ${t.status === 'rejected' ? 'text-red-300' : 'text-[var(--text)]'}`}>{t.status_note}</p>}
      {!t.supported && t.unsupported_reason && <p className="text-sm text-red-300">{t.unsupported_reason} Si può vedere ma non inviare dalla dashboard.</p>}
      {changedByMeta && (
        <p className="text-sm text-[var(--amber)]">
          Chiesto come {CATEGORY_LABELS[t.requested_category as string]}, Meta lo ha classificato {CATEGORY_LABELS[t.category as string]}: il costo per messaggio è quello di questa categoria.
        </p>
      )}
      {t.correct_category && t.correct_category !== category && (
        <p className="text-sm text-[var(--amber)]">
          Meta lo considera {CATEGORY_LABELS[t.correct_category] ?? t.correct_category}
          {t.category_change_at ? `: la categoria cambierà dal ${formatDay(t.category_change_at)}` : ''}. Il costo per messaggio cambierà di conseguenza.
        </p>
      )}
      {t.superseded_at && <p className="text-sm text-[var(--mute)]">Sostituito da una versione più recente: non si usa più per i nuovi invii.</p>}
      <p className="text-xs text-[var(--mute)]">
        {t.submitted_at && <>Mandato a Meta: <span className="font-mono">{formatDateTime(t.submitted_at)}</span>. </>}
        {t.approved_at && <>Approvato: <span className="font-mono">{formatDateTime(t.approved_at)}</span>. </>}
        Ultimo controllo: <span className="font-mono">{formatDateTime(t.synced_at)}</span>.
      </p>
    </section>
  )
}
