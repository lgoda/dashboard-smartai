import type { ReactNode } from 'react'
import { formatDateTime, formatDay, formatSince } from '@/app/dashboard/whatsapp-business/format'
import type { AdminView, JobRow } from './adminTypes'

/** Battito dell'orologio, indirizzo di ricezione, avvisi di piattaforma, lavori ed eventi ignorati. */

const JOB_NAMES: Record<string, string> = {
  tick: "Giro dell'orologio",
  events: 'Elaborazione eventi',
  campaigns: 'Invio delle campagne',
  media: 'Scaricamento file',
  stale_sends: 'Invii senza esito',
  health: 'Controllo dei numeri',
  templates: 'Allineamento dei template',
  cleanup: 'Pulizia giornaliera',
}

const SEVERITY: Record<string, string> = { info: 'Informazione', warning: 'Attenzione', critical: 'Critico' }

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
      <h2 className="font-display text-base font-semibold text-[var(--text)]">{title}</h2>
      {children}
    </div>
  )
}

function Clock({ clock }: { clock: AdminView['clock'] }) {
  if (!clock.stopped) {
    return (
      <p className="inline-flex items-center gap-2 text-sm text-[var(--text)]">
        <span className="live-dot" />Attivo · ultimo giro alle <span className="font-mono">{formatSince(clock.lastSuccessAt!)}</span>
      </p>
    )
  }
  return (
    <p className="text-sm text-red-300">
      {clock.lastSuccessAt ? `Controlli fermi dalle ${formatSince(clock.lastSuccessAt)}` : "Controlli mai partiti: l'orologio di sistema non chiama la dashboard."}
    </p>
  )
}

const lastRunFailed = (j: JobRow) => !!j.last_run_at && j.last_run_at !== j.last_success_at

function Jobs({ jobs }: { jobs: JobRow[] }) {
  if (jobs.length === 0) return <p className="text-sm text-[var(--mute)]">Nessun lavoro registrato.</p>
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-[var(--mute)] text-left">
        <tr><th className="py-1 pr-4 font-medium">Lavoro</th><th className="py-1 pr-4 font-medium">Ultimo giro</th><th className="py-1 pr-4 font-medium">Ultimo riuscito</th><th className="py-1 font-medium">Nota</th></tr>
      </thead>
      <tbody className="divide-y divide-[var(--line-soft)]">
        {jobs.map((j) => (
          <tr key={j.name} className={lastRunFailed(j) ? 'text-red-300' : 'text-[var(--text)]'}>
            <td className="py-1.5 pr-4">{JOB_NAMES[j.name] ?? j.name}</td>
            <td className="py-1.5 pr-4 font-mono text-xs">{formatDateTime(j.last_run_at)}</td>
            <td className="py-1.5 pr-4 font-mono text-xs">{formatDateTime(j.last_success_at)}</td>
            <td className="py-1.5 text-xs text-[var(--mute)]">{j.last_note ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Ignored({ rows }: { rows: AdminView['ignored'] }) {
  if (rows.length === 0) return <p className="text-sm text-[var(--mute)]">Nessun evento ignorato negli ultimi 7 giorni.</p>
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-[var(--mute)] text-left">
        <tr><th className="py-1 pr-4 font-medium">Giorno</th><th className="py-1 pr-4 font-medium">Destinatario sconosciuto</th><th className="py-1 pr-4 font-medium text-right">Eventi</th><th className="py-1 font-medium">Ultimo</th></tr>
      </thead>
      <tbody className="divide-y divide-[var(--line-soft)] text-[var(--text)]">
        {rows.map((r) => (
          <tr key={`${r.day}:${r.target}`}>
            <td className="py-1.5 pr-4 font-mono text-xs">{formatDay(r.day)}</td>
            <td className="py-1.5 pr-4 font-mono text-xs">{r.target}</td>
            <td className="py-1.5 pr-4 font-mono text-xs text-right">{r.count}</td>
            <td className="py-1.5 font-mono text-xs">{formatDateTime(r.last_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AdminHealth({ view }: { view: AdminView }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Orologio di sistema">
        <Clock clock={view.clock} />
        {!view.webhookConfigured && (
          <p className="text-sm text-red-300">
            L&apos;indirizzo di ricezione (WHATSAPP_WEBHOOK_URL) non è configurato sul server: la ricezione non si può attivare.
          </p>
        )}
      </Card>
      <Card title="Avvisi di piattaforma">
        {view.platformAlerts.length === 0 ? (
          <p className="text-sm text-[var(--mute)]">Nessun avviso aperto.</p>
        ) : (
          <ul className="space-y-2">
            {view.platformAlerts.map((a) => (
              <li key={a.id} className={`text-sm ${a.severity === 'critical' ? 'text-red-300' : 'text-[var(--text)]'}`}>
                <span className="text-xs text-[var(--mute)] mr-2">{SEVERITY[a.severity] ?? a.severity} · <span className="font-mono">{formatDateTime(a.created_at)}</span></span>
                {a.message}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Lavori periodici"><Jobs jobs={view.jobs} /></Card>
      <Card title="Eventi ignorati (ultimi 7 giorni)"><Ignored rows={view.ignored} /></Card>
    </div>
  )
}
