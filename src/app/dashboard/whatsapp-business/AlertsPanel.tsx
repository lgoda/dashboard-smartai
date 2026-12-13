'use client'

import { useCallback, useEffect, useState } from 'react'
import { ALERTS_CHANGED, api, errorText } from './api'
import { formatDateTime } from './format'
import type { AlertSeverity, WaAlert } from './types'

/** Avvisi del cliente sui suoi numeri, con il segno di non letto. */

const SEVERITY: Record<AlertSeverity, { text: string; className: string }> = {
  info: { text: 'Informazione', className: 'text-[var(--mute)] border-[var(--line)]' },
  warning: { text: 'Attenzione', className: 'text-yellow-300 border-yellow-500/30 bg-yellow-500/10' },
  critical: { text: 'Critico', className: 'text-red-300 border-red-500/30 bg-red-500/15' },
}

function AlertRow({ alert }: { alert: WaAlert }) {
  const severity = SEVERITY[alert.severity] ?? SEVERITY.info
  return (
    <li className={`px-4 py-3 flex flex-wrap items-start gap-3 ${alert.read_at ? '' : 'bg-[var(--surface-2)]'}`}>
      <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs border ${severity.className}`}>{severity.text}</span>
      <div className="flex-1 min-w-48">
        <p className={`text-sm ${alert.resolved_at ? 'text-[var(--mute)]' : 'text-[var(--text)]'}`}>{alert.message}</p>
        <p className="text-xs text-[var(--mute)] mt-0.5">
          <span className="font-mono">{formatDateTime(alert.created_at)}</span>
          {' · '}
          {alert.resolved_at ? `Risolto il ${formatDateTime(alert.resolved_at)}` : 'Ancora aperto'}
          {!alert.read_at && ' · Non letto'}
        </p>
      </div>
    </li>
  )
}

export function AlertsPanel({ accessToken }: { accessToken: string }) {
  const [alerts, setAlerts] = useState<WaAlert[]>([])
  const [unread, setUnread] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const data = await api<{ alerts: WaAlert[]; unread: number }>(accessToken, '/api/whatsapp-business/alerts')
      setAlerts(data.alerts)
      setUnread(data.unread)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => { load() }, [load])

  async function markRead() {
    try {
      await api(accessToken, '/api/whatsapp-business/alerts', { method: 'POST', body: { action: 'read' } })
      window.dispatchEvent(new Event(ALERTS_CHANGED))
      await load()
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">
          Avvisi{unread > 0 && <span className="ml-2 font-mono text-sm text-red-300">{unread} non letti</span>}
        </h2>
        {unread > 0 && (
          <button type="button" onClick={markRead} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]">
            Segna come letti
          </button>
        )}
      </div>
      {error && <p className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</p>}
      {loading ? (
        <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : alerts.length === 0 ? (
        !error && <p className="text-sm text-[var(--mute)]">Nessun avviso.</p>
      ) : (
        <ul className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line-soft)] overflow-hidden max-h-96 overflow-y-auto">
          {alerts.map((a) => <AlertRow key={a.id} alert={a} />)}
        </ul>
      )}
    </div>
  )
}
