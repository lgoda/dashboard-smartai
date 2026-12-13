'use client'

import { useState } from 'react'
import { api, errorText } from './api'
import { formatDateTime } from './format'
import type { Exclusion, ExclusionSource } from './types'
import { dangerButton, inputClass, secondaryButton } from './ui'

/** Un numero escluso; la rimozione chiede di confermare un nuovo consenso e resta registrata. */

const SOURCE: Record<ExclusionSource, string> = {
  keyword: 'Parola chiave',
  button: 'Pulsante',
  meta: 'Meta',
  manual: 'Manuale',
  import: 'Importazione',
  ai: 'IA',
}

type Props = { exclusion: Exclusion; accessToken: string; currentUserId: string | null; onChanged: () => void }

function RemovePanel({ exclusion, accessToken, onDone, onCancel }: { exclusion: Exclusion; accessToken: string; onDone: () => void; onCancel: () => void }) {
  const [consent, setConsent] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await api(accessToken, '/api/whatsapp-business/exclusions', { method: 'DELETE', body: { id: exclusion.id, consentConfirmed: true, note: note.trim() || undefined } })
      onDone()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 p-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] space-y-2">
      <label className="flex items-start gap-2 text-sm text-[var(--text)]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        Confermo di avere un nuovo consenso del contatto
      </label>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Nota facoltativa, es. come è stato raccolto il consenso" className={inputClass} />
      <div className="flex gap-2">
        <button type="button" className={dangerButton} disabled={!consent || busy} onClick={remove}>{busy ? 'Rimozione…' : 'Togli dalla lista'}</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={onCancel}>Annulla</button>
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
    </div>
  )
}

export function ExclusionRow({ exclusion, accessToken, currentUserId, onChanged }: Props) {
  const [removing, setRemoving] = useState(false)
  const removedBy = exclusion.removed_by === currentUserId ? 'da questo account' : 'da un altro account'
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className={`font-mono text-sm ${exclusion.removed_at ? 'text-[var(--mute)] line-through' : 'text-[var(--text)]'}`}>
            {exclusion.phone_e164 || exclusion.wa_user_id || '—'}
          </p>
          <p className="text-xs text-[var(--mute)]">
            {SOURCE[exclusion.source] ?? exclusion.source} · aggiunto il <span className="font-mono">{formatDateTime(exclusion.created_at)}</span>
          </p>
          {exclusion.removed_at && (
            <p className="text-xs text-[var(--mute)]">
              Tolto il <span className="font-mono">{formatDateTime(exclusion.removed_at)}</span> {removedBy}
              {exclusion.removal_note && `: ${exclusion.removal_note}`}
            </p>
          )}
        </div>
        {!exclusion.removed_at && !removing && (
          <button type="button" className={secondaryButton} onClick={() => setRemoving(true)}>Togli dalla lista</button>
        )}
      </div>
      {removing && !exclusion.removed_at && <RemovePanel exclusion={exclusion} accessToken={accessToken} onDone={onChanged} onCancel={() => setRemoving(false)} />}
    </li>
  )
}
