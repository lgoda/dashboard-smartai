'use client'

/** Sposta i contatti in coda di una campagna GHL in pausa in una nuova campagna WhatsApp diretta (AC28). */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CONSENT_TEXT } from '@/app/lib/whatsappCloud/campaignLabels'
import { n } from './shared'

type Connection = { id: string; label: string; name: string | null }

type Props = { ghlCampaignId: string; ghlName: string; queued: number; accessToken: string }

const field = 'w-full px-3 py-2 bg-[#141517] border border-[var(--line)] rounded-lg text-white text-sm focus:ring-2 focus:ring-[#F59E0B] focus:border-[#F59E0B]'

export function MoveToDirect({ ghlCampaignId, ghlName, queued, accessToken }: Props) {
  const router = useRouter()
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [name, setName] = useState(`${ghlName} (WhatsApp diretto)`)
  const [connectionId, setConnectionId] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = async () => {
    const res = await fetch('/api/whatsapp-business/campaigns', { headers: { Authorization: `Bearer ${accessToken}` } })
    const json = await res.json()
    if (!res.ok) { setError(json.error); setConnections([]); return }
    setConnections(json.connections)
    setConnectionId(json.connections[0]?.id ?? '')
  }

  const move = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/whatsapp-business/campaigns/move', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ghlCampaignId, name, connectionId, consent }),
      })
      const json = await res.json()
      if (!res.ok) { setError(json.error); return }
      router.push(`/dashboard/campaigns/diretta/${json.campaign.id}`)
    } finally { setBusy(false) }
  }

  if (!connections) {
    return (
      <button onClick={open} disabled={queued === 0}
        title={queued === 0 ? 'Nessun contatto in coda da spostare' : undefined}
        className="px-4 py-2 bg-[#25D366]/10 text-[#25D366] border border-[#25D366]/30 rounded-lg font-medium disabled:opacity-40 hover:bg-[#25D366]/20 transition-colors">
        Sposta in una campagna diretta
      </button>
    )
  }

  return (
    <div className="w-full p-4 rounded-lg border border-[#25D366]/30 bg-[#25D366]/5 space-y-3">
      <div>
        <p className="font-semibold text-white">Sposta in una campagna WhatsApp diretta</p>
        <p className="text-sm text-gray-400 mt-0.5">
          I {n(queued)} contatti in coda passano a una nuova campagna in bozza, inviata dalla dashboard con un template approvato.
          Qui restano come &quot;spostati&quot; e il CRM non li riceve più.
        </p>
      </div>
      {error && <div role="alert" className="p-3 bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg text-sm">{error}</div>}
      {connections.length === 0 ? (
        <p className="text-sm text-yellow-200">
          Nessun numero WhatsApp Business attivo. <Link href="/dashboard/whatsapp-business" className="underline">Collega un numero</Link> e poi torna qui.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="move-name" className="block text-xs font-medium text-gray-300 mb-1">Nome della nuova campagna</label>
              <input id="move-name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="move-number" className="block text-xs font-medium text-gray-300 mb-1">Numero WhatsApp Business</label>
              <select id="move-number" value={connectionId} onChange={(e) => setConnectionId(e.target.value)} className={field}>
                {connections.map((x) => <option key={x.id} value={x.id}>{x.label}{x.name ? ` · ${x.name}` : ''}</option>)}
              </select>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-[#25D366]" />
            <span>{CONSENT_TEXT}</span>
          </label>
        </>
      )}
      <div className="flex gap-2 flex-wrap">
        {connections.length > 0 && (
          <button onClick={move} disabled={busy || !consent || !name.trim()}
            className="px-4 py-2 bg-[#25D366] text-[#0b2e17] rounded-lg font-semibold disabled:opacity-40 hover:bg-[#1fb457] transition-colors">
            {busy ? 'Spostamento...' : `Sposta ${n(queued)} contatti`}
          </button>
        )}
        <button onClick={() => { setConnections(null); setError(null); setConsent(false) }}
          className="px-4 py-2 bg-[#141517] text-gray-300 rounded-lg font-medium hover:text-white transition-colors">
          Annulla
        </button>
      </div>
    </div>
  )
}
