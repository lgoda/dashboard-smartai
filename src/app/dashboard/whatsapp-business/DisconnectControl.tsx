'use client'

import { useState } from 'react'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { api, errorText } from './api'
import { dangerButton, secondaryButton } from './ui'

/** "Scollega" con la conferma che spiega cosa succede; il numero resta sull'app del telefono. */
export function DisconnectControl({ c, accessToken, onDone }: { c: ConnectionView; accessToken: string; onDone: () => void }) {
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (c.status === 'disconnected') {
    return <p className="text-xs text-[var(--mute)]">Per usarlo di nuovo ricollegalo con «Collega WhatsApp Business» qui sopra: messaggi, contatti e template sono ancora qui.</p>
  }

  const disconnect = async () => {
    setWorking(true)
    setError(null)
    try {
      await api(accessToken, '/api/whatsapp-business', { method: 'POST', body: { action: 'disconnect', connectionId: c.id } })
      setAsking(false)
      onDone()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setWorking(false)
    }
  }

  if (!asking) {
    return (
      <div className="flex justify-end">
        <button type="button" className={secondaryButton} onClick={() => setAsking(true)}>Scollega</button>
      </div>
    )
  }

  return (
    <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 space-y-3" role="alertdialog" aria-label="Conferma lo scollegamento">
      <p className="text-sm text-[var(--text)]">Scollegare {c.displayPhoneNumber || 'questo numero'} dalla dashboard?</p>
      <ul className="text-xs text-[var(--mute)] list-disc pl-5 space-y-1">
        <li>La dashboard smette di ricevere e mandare messaggi da questo numero e cancella l&apos;accesso a Meta.</li>
        <li>Il numero resta sull&apos;app WhatsApp Business del telefono e continua a funzionare lì.</li>
        <li>Messaggi, contatti e template restano consultabili; puoi ricollegarlo quando vuoi.</li>
      </ul>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={dangerButton} disabled={working} onClick={disconnect}>
          {working ? 'Scollegamento…' : 'Scollega'}
        </button>
        <button type="button" className={secondaryButton} disabled={working} onClick={() => setAsking(false)}>Annulla</button>
      </div>
    </div>
  )
}
