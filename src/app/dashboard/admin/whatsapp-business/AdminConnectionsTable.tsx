import { formatDateTime, formatSince } from '@/app/dashboard/whatsapp-business/format'
import { secondaryButton } from '@/app/dashboard/whatsapp-business/ui'
import { STATUS_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import type { AdminAction, AdminConnection } from './adminTypes'

/** Tutte le connessioni WhatsApp Business, con le azioni dell'amministratore. */

const STATUS: Record<AdminConnection['status'], string> = { active: 'Collegato', disconnected: 'Scollegato', error: 'Da ricollegare' }
const CAN_SEND: Record<string, string> = { AVAILABLE: 'Attivi', LIMITED: 'Limitati da Meta', BLOCKED: 'Bloccati da Meta' }

type Props = { connections: AdminConnection[]; busy: string | null; onAction: (c: AdminConnection, action: AdminAction) => void }

function Receiving({ c }: { c: AdminConnection }) {
  if (c.receiving === 'active') return <span className="inline-flex items-center gap-2"><span className="live-dot" />Attiva</span>
  if (c.receiving === 'off') return <span className="text-[var(--mute)]">Spenta</span>
  return (
    <span className="text-red-300">
      Non attiva{c.receiving_since ? ` dalle ${formatSince(c.receiving_since)}` : ''}
      {c.receiving_error && <span className="block text-xs">{c.receiving_error}</span>}
    </span>
  )
}

function Actions({ c, busy, onAction }: { c: AdminConnection; busy: string | null; onAction: Props['onAction'] }) {
  const button = (action: AdminAction, label: string) => (
    <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => onAction(c, action)}>
      {busy === `${c.id}:${action}` ? 'Attendere…' : label}
    </button>
  )
  return (
    <div className="flex flex-wrap gap-1.5">
      {c.sending_disabled_at ? button('enable_sending', 'Riattiva invii') : button('disable_sending', 'Disattiva invii')}
      {c.status === 'active' && button('check_now', 'Ricontrolla ora')}
      {c.status === 'active' && button('activate_receiving', 'Attiva ricezione')}
      {c.eventsToReprocess > 0 && button('reprocess', 'Rielabora')}
    </div>
  )
}

/** Template dell'account: totale sul tetto, stati, rifiuti recenti e ultimo allineamento (AC42). */
function Templates({ c }: { c: AdminConnection }) {
  const t = c.templates
  if (!t) return <span className="text-[var(--mute)]">Mai allineati</span>
  const states = Object.entries(t.byStatus).sort((a, b) => b[1] - a[1])
  return (
    <div className="space-y-0.5 text-xs">
      <span className={`font-mono text-sm ${t.count >= t.cap * 0.9 ? 'text-red-300' : ''}`}>{t.count} / {t.cap}</span>
      {states.length > 0 && (
        <span className="block text-[var(--mute)]">{states.map(([status, n]) => `${STATUS_LABELS[status] ?? status} ${n}`).join(' · ')}</span>
      )}
      {t.rejected30d > 0 && <span className="block text-red-300">Rifiutati negli ultimi 30 giorni: {t.rejected30d}</span>}
      <span className="block text-[var(--mute)]">Allineati: <span className="font-mono">{formatDateTime(t.lastSyncAt)}</span></span>
    </div>
  )
}

const th = 'px-3 py-2 font-medium text-left whitespace-nowrap'
const td = 'px-3 py-2 align-top'

export function AdminConnectionsTable({ connections, busy, onAction }: Props) {
  if (connections.length === 0) return <p className="text-sm text-[var(--mute)]">Nessuna connessione.</p>
  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-[var(--mute)] border-b border-[var(--line)]">
          <tr>
            <th className={th}>Cliente</th><th className={th}>Numero</th><th className={th}>Stato</th><th className={th}>Ricezione</th>
            <th className={th}>Ultimo evento</th><th className={th}>Ultimo controllo</th><th className={`${th} text-right`}>Errori 24 h</th>
            <th className={`${th} text-right`}>Eventi da rielaborare / in attesa</th><th className={th}>Invii</th><th className={th}>Template</th><th className={th}>Azioni</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--line-soft)] text-[var(--text)]">
          {connections.map((c) => (
            <tr key={c.id}>
              <td className={td}>
                {c.owner?.full_name || 'Senza nome'}
                {c.owner?.company && <span className="block text-xs text-[var(--mute)]">{c.owner.company}</span>}
              </td>
              <td className={td}>
                <span className="font-mono">{c.display_phone_number || '—'}</span>
                {c.verified_name && <span className="block text-xs text-[var(--mute)]">{c.verified_name}</span>}
              </td>
              <td className={td}>
                <span className={c.status === 'active' ? '' : 'text-red-300'}>{STATUS[c.status] ?? c.status}</span>
                {c.last_error && <span className="block text-xs text-[var(--mute)]">{c.last_error}</span>}
              </td>
              <td className={td}><Receiving c={c} /></td>
              <td className={`${td} font-mono text-xs`}>{formatDateTime(c.last_event_at)}</td>
              <td className={`${td} font-mono text-xs`}>{formatDateTime(c.health_checked_at)}</td>
              <td className={`${td} font-mono text-right ${c.failed24h > 0 ? 'text-red-300' : ''}`}>{c.failed24h}</td>
              <td className={`${td} font-mono text-right`}>
                <span className={c.eventsToReprocess > 0 ? 'text-red-300' : ''}>{c.eventsToReprocess}</span> / {c.eventsPending}
              </td>
              <td className={td}>
                {c.sending_disabled_at
                  ? <span className="text-red-300">Disattivati il <span className="font-mono">{formatDateTime(c.sending_disabled_at)}</span></span>
                  : <span className={c.can_send && c.can_send !== 'AVAILABLE' ? 'text-red-300' : ''}>{c.can_send ? CAN_SEND[c.can_send] ?? c.can_send : 'Non verificati'}</span>}
              </td>
              <td className={td}><Templates c={c} /></td>
              <td className={td}><Actions c={c} busy={busy} onAction={onAction} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
