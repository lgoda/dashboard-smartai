import Link from 'next/link'
import { CATEGORY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { label, n, Section, type Detail } from './shared'

/** Esiti della campagna: conteggi, motivi dei fallimenti e delle esclusioni, messaggi a pagamento (AC29-AC34). */

function Metric({ text, value, tone }: { text: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] p-3 min-w-0">
      <p className="font-mono text-[10.5px] text-[var(--mute)] uppercase tracking-[.12em] truncate">{text}</p>
      <p className={`font-mono text-xl font-semibold tabular-nums mt-1 ${tone ?? 'text-[var(--text)]'}`}>{n(value)}</p>
    </div>
  )
}

function Reasons({ title, rows }: { title: string; rows: Array<{ reason: string; count: number; code?: number | null }> }) {
  if (rows.length === 0) return null
  return (
    <div className="space-y-1">
      <p className={label}>{title}</p>
      <ul className="divide-y divide-[var(--line-soft)] text-sm">
        {rows.map((r) => (
          <li key={`${r.reason}:${r.code ?? ''}`} className="py-1.5 flex justify-between gap-4">
            <span className="text-[var(--text)] break-words min-w-0">{r.reason}{r.code ? <span className="text-[var(--mute)]"> (codice {r.code})</span> : null}</span>
            <span className="font-mono tabular-nums text-[var(--mute)]">{n(r.count)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ResultsSection({ detail }: { detail: Detail }) {
  const s = detail.stats
  const by = (status: string) => s.by_status[status] ?? 0
  const read = by('read')
  const delivered = by('delivered') + read
  const sent = by('sent') + delivered
  const done = sent + by('failed') + by('uncertain') + by('excluded') + by('not_sent')
  const progress = s.total ? Math.round((done / s.total) * 100) : 0
  const billable = Object.entries(s.billable ?? {}).filter(([, count]) => count > 0)
  const c = detail.campaign
  const inbox = `/dashboard/whatsapp-business/conversazioni?n=${c.connection_id}&campagna=${c.id}`

  return (
    <Section title="Andamento" hint={`Aggiornato dagli eventi di Meta. Inviati oggi: ${n(s.attempted_today)}.`}>
      <div>
        <div className="flex justify-between text-xs text-[var(--mute)] mb-1">
          <span>Contatti lavorati</span>
          <span className="font-mono">{n(done)} / {n(s.total)} · {progress}%</span>
        </div>
        <div className="h-2 rounded-full bg-[var(--ink)] overflow-hidden" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-[var(--amber)]" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Metric text="In coda" value={by('queued') + by('sending')} tone="text-[var(--amber)]" />
        <Metric text="Inviati" value={sent} />
        <Metric text="Consegnati" value={delivered} tone="text-[#86EFAC]" />
        <Metric text="Letti" value={read} tone="text-[#86EFAC]" />
        <Metric text="Risposte" value={s.replied} tone="text-[var(--amber)]" />
        <Metric text="Disiscritti" value={s.opted_out} />
        <Metric text="Falliti" value={by('failed')} tone={by('failed') ? 'text-red-300' : undefined} />
        <Metric text="Esito incerto" value={by('uncertain')} />
        <Metric text="Esclusi" value={by('excluded')} />
        <Metric text="Non inviati" value={by('not_sent')} />
      </div>
      {sent > 0 && (
        <p className="text-sm">
          {s.replied > 0 ? (
            <Link href={`${inbox}&risposte=1`} className="text-[var(--amber)] underline underline-offset-2">Vedi le risposte nelle conversazioni</Link>
          ) : (
            <Link href={inbox} className="text-[var(--mute)] hover:text-[var(--text)] underline underline-offset-2">Apri le conversazioni della campagna</Link>
          )}
        </p>
      )}
      <Reasons title="Perché sono falliti" rows={s.failed_by_reason} />
      <Reasons title="Perché sono stati esclusi" rows={s.excluded_by_reason} />
      {billable.length > 0 && (
        <p className="text-sm text-[var(--mute)]">
          Messaggi a pagamento conteggiati da Meta:{' '}
          {billable.map(([category, count]) => `${CATEGORY_LABELS[category] ?? category} ${n(count)}`).join(' · ')}
        </p>
      )}
    </Section>
  )
}
