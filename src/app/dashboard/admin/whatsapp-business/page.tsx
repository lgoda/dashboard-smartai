'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import { api, errorText } from '@/app/dashboard/whatsapp-business/api'
import { ErrorBox, secondaryButton } from '@/app/dashboard/whatsapp-business/ui'
import { AdminCampaignsTable } from './AdminCampaignsTable'
import { AdminConnectionsTable } from './AdminConnectionsTable'
import { AdminHealth } from './AdminHealth'
import type { AdminAction, AdminConnection, AdminView } from './adminTypes'

/** Vista dell'amministratore su tutte le connessioni WhatsApp Business: battito, lavori, connessioni e azioni. */

type ActionResult = { ok?: boolean; receiving?: string; result?: { processed: number; failed: number } }

function describe(action: AdminAction, data: ActionResult) {
  switch (action) {
    case 'disable_sending': return 'Invii disattivati: la ricezione continua.'
    case 'enable_sending': return 'Invii riattivati.'
    case 'check_now': return 'Controllo eseguito: lo stato è aggiornato.'
    case 'activate_receiving': return data.ok ? 'Ricezione attiva.' : "Ricezione non attivata: vedere l'errore sulla connessione."
    case 'reprocess': return `Rielaborazione: elaborati ${data.result?.processed ?? 0}, falliti ${data.result?.failed ?? 0}.`
  }
}

export default function AdminWhatsAppPage() {
  const { profile, accessToken, loading: authLoading } = useAuth()
  const router = useRouter()
  const [view, setView] = useState<AdminView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (profile && profile.role !== 'admin') router.push('/dashboard')
  }, [profile, router])

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      setView(await api<AdminView>(accessToken, '/api/admin/whatsapp-business'))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken])

  useEffect(() => { load() }, [load])

  async function act(c: AdminConnection, action: AdminAction) {
    if (!accessToken) return
    if (action === 'disable_sending' && !window.confirm(`Disattivare gli invii di ${c.display_phone_number || 'questo numero'}? La ricezione continua.`)) return
    setBusy(`${c.id}:${action}`)
    setNotice(null)
    try {
      const data = await api<ActionResult>(accessToken, '/api/admin/whatsapp-business', { method: 'POST', body: { action, connectionId: c.id } })
      setNotice({ ok: data.ok !== false, text: describe(action, data) })
      await load()
    } catch (e) {
      setNotice({ ok: false, text: errorText(e) })
    } finally {
      setBusy(null)
    }
  }

  if (authLoading) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/dashboard/admin" className="text-sm text-[var(--mute)] hover:text-[var(--text)]">Torna ad Admin</Link>
          <h1 className="font-display text-3xl font-bold text-[var(--text)] mt-2">WhatsApp Business</h1>
          <p className="text-[var(--mute)]">Stato di tutte le connessioni dei clienti</p>
        </div>
        <button type="button" className={secondaryButton} onClick={load}>Aggiorna</button>
      </div>
      <ErrorBox text={error} />
      {notice && <p className={`text-sm ${notice.ok ? 'text-[var(--text)]' : 'text-red-300'}`}>{notice.text}</p>}
      {!view ? (
        !error && <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : (
        <>
          <AdminHealth view={view} />
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[var(--text)]">Connessioni (<span className="font-mono">{view.connections.length}</span>)</h2>
            <AdminConnectionsTable connections={view.connections} busy={busy} onAction={act} />
          </div>
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[var(--text)]">Campagne dirette (<span className="font-mono">{view.campaigns.length}</span>)</h2>
            <AdminCampaignsTable campaigns={view.campaigns} engine={view.jobs.find((j) => j.name === 'campaigns')} />
          </div>
        </>
      )}
    </div>
  )
}
