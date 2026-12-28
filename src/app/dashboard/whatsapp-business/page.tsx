'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/app/lib/supabaseClient'
import { useAuth } from '@/app/components/AuthProvider'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { AlertsPanel } from './AlertsPanel'
import { api, errorText } from './api'
import { ConnectButton } from './ConnectButton'
import { ConnectionStatus } from './ConnectionStatus'
import { DisconnectControl } from './DisconnectControl'

const STATUS_LABEL: Record<ConnectionView['status'], { text: string; className: string }> = {
  active: { text: 'Collegato', className: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/30' },
  disconnected: { text: 'Scollegato', className: 'bg-[#8A8F98]/15 text-[#8A8F98] border-[#8A8F98]/30' },
  error: { text: 'Da ricollegare', className: 'bg-red-500/15 text-red-300 border-red-500/30' },
}

const secondaryLink = 'px-3 py-1.5 rounded-lg text-sm font-medium border border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors'

export default function WhatsAppBusinessPage() {
  const { user, accessToken } = useAuth()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [connections, setConnections] = useState<ConnectionView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.id) return
    supabase
      .from('user_services')
      .select('has_whatsapp_business')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => setEnabled(!!data?.has_whatsapp_business), () => setEnabled(false))
  }, [user?.id])

  const load = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    try {
      const data = await api<{ connections: ConnectionView[] }>(accessToken, '/api/whatsapp-business')
      setConnections(data.connections)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    if (enabled && accessToken) load()
  }, [enabled, accessToken, load])

  if (enabled === null) return null
  if (!enabled) {
    return <p className="text-[#8A8F98]">WhatsApp Business non è attivo per il tuo account. Contatta l&apos;assistenza per attivarlo.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F4F5F6]">WhatsApp Business</h1>
          <p className="text-sm text-[#8A8F98] mt-1">
            Collega il numero dell&apos;app WhatsApp Business: continuerai a usarlo dal telefono e l&apos;assistente risponderà dallo stesso numero.
            Ogni azienda ha il suo numero: ripeti il collegamento per ciascuna.
          </p>
        </div>
        <Link href="/dashboard/whatsapp-business/contatti" className={secondaryLink}>Contatti ed esclusioni</Link>
      </div>

      <div className="bg-[#1C1E22] border border-[#34373E] rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#F4F5F6]">Collega un numero</h2>
        <ul className="text-sm text-[#C9CCD1] list-disc pl-5 space-y-1">
          <li>Il numero deve essere già attivo sull&apos;app WhatsApp Business del telefono.</li>
          <li>Nella finestra di Meta crea o scegli l&apos;account business dell&apos;azienda e seleziona quel numero.</li>
          <li>Tieni il telefono a portata di mano: Meta chiede una conferma dall&apos;app.</li>
        </ul>
        {accessToken && <ConnectButton accessToken={accessToken} onConnected={() => load()} />}
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F4F5F6]">Numeri collegati</h2>
        {error && <p className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</p>}
        {loading ? (
          <p className="text-sm text-[#8A8F98]">Caricamento…</p>
        ) : connections.length === 0 ? (
          <p className="text-sm text-[#8A8F98]">Nessun numero collegato.</p>
        ) : (
          connections.map((c) => (
            <div key={c.id} className="bg-[#1C1E22] border border-[#34373E] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[#F4F5F6] font-medium">{c.verifiedName || c.label || 'Numero WhatsApp'}</p>
                  <p className="font-mono text-sm text-[#8A8F98]">{c.displayPhoneNumber || c.phoneNumberId}</p>
                  {c.lastError && <p className="text-xs text-red-300 mt-1">{c.lastError}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_LABEL[c.status].className}`}>
                    {STATUS_LABEL[c.status].text}
                  </span>
                  <Link href={`/dashboard/whatsapp-business/conversazioni?n=${c.id}`} className={secondaryLink}>Conversazioni</Link>
                  <Link href={`/dashboard/whatsapp-business/${c.id}/template`} className={secondaryLink}>Template</Link>
                  <Link href={`/dashboard/whatsapp-business/${c.id}`} className={secondaryLink}>Registro attività</Link>
                </div>
              </div>
              {c.status !== 'disconnected' && <ConnectionStatus c={c} />}
              {accessToken && <DisconnectControl c={c} accessToken={accessToken} onDone={() => load()} />}
            </div>
          ))
        )}
      </div>

      {accessToken && <AlertsPanel accessToken={accessToken} />}
    </div>
  )
}
