'use client'

import { useState } from 'react'
import { api, errorText } from './api'
import { contactNumber } from './format'
import type { Contact } from './types'
import { dangerButton, inputClass, primaryButton, secondaryButton } from './ui'

/** Un contatto: nome, numero, tag, disiscrizione; modifica in linea e cancellazione dei dati con conferma. */

type Props = { contact: Contact; excluded: boolean; accessToken: string; onChanged: () => void }

const parseTags = (value: string) => value.split(',').map((t) => t.trim()).filter(Boolean)

function EraseConfirm({ excluded, busy, onConfirm, onCancel }: { excluded: boolean; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="mt-3 p-3 rounded-lg border border-red-500/30 bg-red-500/10 space-y-2">
      <p className="text-sm text-[var(--text)]">
        Verranno eliminati in modo definitivo i messaggi, i file e l&apos;anagrafica di questo contatto. L&apos;operazione non si può annullare.
      </p>
      <p className="text-xs text-[var(--mute)]">
        {excluded
          ? "Il contatto è nella lista di esclusione: l'esclusione resta, con il solo dato necessario per continuare a rispettarla."
          : "Se il numero è nella lista di esclusione, l'esclusione resta."}
      </p>
      <div className="flex gap-2">
        <button type="button" className={dangerButton} disabled={busy} onClick={onConfirm}>{busy ? 'Cancellazione…' : 'Conferma cancellazione'}</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={onCancel}>Annulla</button>
      </div>
    </div>
  )
}

export function ContactRow({ contact, excluded, accessToken, onChanged }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'erase'>('view')
  const [name, setName] = useState('')
  const [tags, setTags] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function startEdit() {
    setName(contact.display_name ?? '')
    setTags(contact.tags.join(', '))
    setError(null)
    setMode('edit')
  }

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await work()
      setMode('view')
      onChanged()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const save = () => run(() => api(accessToken, '/api/whatsapp-business/contacts', { method: 'PATCH', body: { id: contact.id, displayName: name, tags: parseTags(tags) } }))
  const erase = () => run(() => api(accessToken, `/api/whatsapp-business/contacts?id=${encodeURIComponent(contact.id)}`, { method: 'DELETE' }))

  return (
    <li className="px-4 py-3">
      {mode === 'edit' ? (
        <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto] items-center">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={contact.profile_name || 'Nome'} className={inputClass} />
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tag separati da virgola" className={inputClass} />
          <div className="flex gap-2">
            <button type="button" className={primaryButton} disabled={busy} onClick={save}>{busy ? 'Salvataggio…' : 'Salva'}</button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setMode('view')}>Annulla</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-sm text-[var(--text)]">
              {contact.display_name || contact.profile_name || 'Senza nome'}
              {excluded && <span className="ml-2 px-2 py-0.5 rounded-full text-xs border border-red-500/30 bg-red-500/15 text-red-300">Disiscritto</span>}
            </p>
            <p className="font-mono text-xs text-[var(--mute)]">{contactNumber(contact)}</p>
            {contact.display_name && contact.profile_name && contact.display_name !== contact.profile_name && (
              <p className="text-xs text-[var(--mute)]">Profilo WhatsApp: {contact.profile_name}</p>
            )}
            {contact.phone_changed_to && <p className="text-xs text-[var(--mute)]">Ha comunicato il nuovo numero <span className="font-mono">{contact.phone_changed_to}</span></p>}
            {contact.tags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {contact.tags.map((t) => <span key={t} className="px-2 py-0.5 rounded-full text-xs border border-[var(--line)] text-[var(--mute)]">{t}</span>)}
              </div>
            )}
          </div>
          {mode === 'view' && (
            <div className="flex gap-2">
              <button type="button" className={secondaryButton} onClick={startEdit}>Modifica</button>
              <button type="button" className={secondaryButton} onClick={() => { setError(null); setMode('erase') }}>Cancella dati</button>
            </div>
          )}
        </div>
      )}
      {mode === 'erase' && <EraseConfirm excluded={excluded} busy={busy} onConfirm={erase} onCancel={() => setMode('view')} />}
      {error && <p className="text-xs text-red-300 mt-2">{error}</p>}
    </li>
  )
}
