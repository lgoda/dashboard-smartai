import { formatDateTime } from '@/app/dashboard/whatsapp-business/format'
import { CAMPAIGN_STATUS_LABELS } from '@/app/lib/whatsappCloud/campaignLabels'
import type { AdminCampaign, JobRow } from './adminTypes'

/** Le campagne dirette di tutti i clienti, con l'ultimo giro del motore (AC42). */

const th = 'px-3 py-2 font-medium text-left whitespace-nowrap'
const td = 'px-3 py-2 align-top'

export function AdminCampaignsTable({ campaigns, engine }: { campaigns: AdminCampaign[]; engine: JobRow | undefined }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-[var(--mute)]">
        Ultimo giro del motore: <span className="font-mono text-[var(--text)]">{formatDateTime(engine?.last_run_at ?? null)}</span>
        {' · '}ultimo riuscito: <span className="font-mono text-[var(--text)]">{formatDateTime(engine?.last_success_at ?? null)}</span>
        {engine?.last_note && <span className="block text-xs">{engine.last_note}</span>}
      </p>
      {campaigns.length === 0 ? (
        <p className="text-sm text-[var(--mute)]">Nessuna campagna diretta.</p>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-[var(--mute)] border-b border-[var(--line)]">
              <tr>
                <th className={th}>Cliente</th><th className={th}>Campagna</th><th className={th}>Numero</th><th className={th}>Stato</th>
                <th className={th}>Ultimo invio</th><th className={`${th} text-right`}>Errori 24 h</th><th className={th}>Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)] text-[var(--text)]">
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td className={td}>
                    {c.owner?.full_name || 'Senza nome'}
                    {c.owner?.company && <span className="block text-xs text-[var(--mute)]">{c.owner.company}</span>}
                  </td>
                  <td className={td}>{c.name}</td>
                  <td className={`${td} font-mono`}>{c.number}</td>
                  <td className={td}>
                    <span className={c.status === 'auto_paused' ? 'text-red-300' : ''}>{CAMPAIGN_STATUS_LABELS[c.status] ?? c.status}</span>
                    {c.paused_until && <span className="block text-xs text-[var(--mute)]">fino a <span className="font-mono">{formatDateTime(c.paused_until)}</span></span>}
                  </td>
                  <td className={`${td} font-mono text-xs`}>{formatDateTime(c.last_attempt_at)}</td>
                  <td className={`${td} font-mono text-right ${c.failed24h > 0 ? 'text-red-300' : ''}`}>{c.failed24h}</td>
                  <td className={`${td} text-xs`}>
                    {c.pause_reason && <span className="block">{c.pause_reason}</span>}
                    {c.topFailure && <span className="block text-[var(--mute)]">Errore più frequente: {c.topFailure}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
