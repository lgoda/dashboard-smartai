'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { api, errorText } from '../api'
import { formatDateTime } from '../format'
import type { Contact } from '../types'
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../ui'
import type { ContactCampaign } from './inboxTypes'

/**
 * Scheda del contatto accanto alla conversazione: nome e tag modificabili, disiscrizione, campagne ricevute,
 * eliminazione della conversazione dalla dashboard (con conferma).
 */

const parseTags = (value: string) => value.split(',').map((t) => t.trim()).filter(Boolean)

const RECIPIENT_STATUS: Record<string, string> = {
  queued: 'In coda',
  sending: 'In invio',
  sent: 'Inviato',
  delivered: 'Consegnato',
  read: 'Letto',
  failed: 'Non consegnato',
  uncertain: 'Esito incerto',
  excluded: 'Escluso',
  not_sent: 'Non inviato',
}

type Props = {
  contact: Contact
  excluded: boolean
  campaigns: ContactCampaign[]
  accessToken: string
  onContact: (contact: Contact) => void
  onExcluded: () => void
  onDelete: () => Promise<void>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs uppercase tracking-wide text-[var(--mute)]">{title}</h3>
      {children}
    </section>
  )
}

export function ContactPanel({ contact, excluded, campaigns, accessToken, onContact, onExcluded, onDelete }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'exclude' | 'delete'>('view')
  const [name, setName] = useState('')
  const [tags, setTags] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await work()
      setMode('view')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    run(async () => {
      const data = await api<{ contact: Contact }>(accessToken, '/api/whatsapp-business/contacts', {
        method: 'PATCH',
        body: { id: contact.id, displayName: name, tags: parseTags(tags) },
      })
      onContact(data.contact)
    })

  const exclude = () =>
    run(async () => {
      await api(accessToken, '/api/whatsapp-business/exclusions', { method: 'POST', body: { action: 'add', phone: contact.phone_e164 } })
      onExcluded()
    })

  return (
    <div className="p-4 space-y-5 text-sm">
      <Section title="Contatto">
        {mode === 'edit' ? (
          <div className="space-y-2">
            <label className="block">
              <span className="text-xs text-[var(--mute)]">Nome</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={`${inputClass} mt-1`} />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--mute)]">Tag, separati da virgola</span>
              <input value={tags} onChange={(e) => setTags(e.target.value)} className={`${inputClass} mt-1`} />
            </label>
            <div className="flex gap-2">
              <button type="button" className={primaryButton} disabled={busy} onClick={save}>{busy ? 'Salvataggio…' : 'Salva'}</button>
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setMode('view')}>Annulla</button>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-[var(--text)] font-medium">{contact.display_name || contact.profile_name || contact.phone_e164 || 'Contatto'}</p>
            {contact.profile_name && contact.display_name && <p className="text-xs text-[var(--mute)]">Nome su WhatsApp: {contact.profile_name}</p>}
            <p className="font-mono text-xs text-[var(--mute)]">{contact.phone_e164 ?? contact.wa_user_id}</p>
            {contact.phone_changed_to && <p className="text-xs text-yellow-300">Ha cambiato numero: {contact.phone_changed_to}</p>}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {contact.tags.length === 0 ? (
                <span className="text-xs text-[var(--mute)]">Nessun tag</span>
              ) : (
                contact.tags.map((t) => <span key={t} className="px-2 py-0.5 rounded-full text-xs border border-[var(--line)] text-[var(--text)]">{t}</span>)
              )}
            </div>
            <button
              type="button"
              className={`${secondaryButton} mt-2`}
              onClick={() => {
                setName(contact.display_name ?? '')
                setTags(contact.tags.join(', '))
                setError(null)
                setMode('edit')
              }}
            >
              Modifica nome e tag
            </button>
          </div>
        )}
      </Section>

      <Section title="Messaggi promozionali">
        {excluded ? (
          <p className="text-[var(--text)]">
            Disiscritto: non riceve template Marketing.{' '}
            <Link href="/dashboard/whatsapp-business/contatti" className="text-xs underline underline-offset-2 text-[var(--mute)] hover:text-[var(--text)]">
              Per toglierlo, con la conferma del consenso, apri la lista di esclusione
            </Link>
          </p>
        ) : mode === 'exclude' ? (
          <div className="p-3 rounded-lg border border-[var(--amber)]/30 bg-[var(--amber)]/10 space-y-2">
            <p className="text-[var(--text)]">Il contatto entra nella lista di esclusione: niente più template Marketing su tutti i tuoi numeri. Confermi?</p>
            <div className="flex gap-2">
              <button type="button" className={primaryButton} disabled={busy} onClick={exclude}>Conferma</button>
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setMode('view')}>Annulla</button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[var(--mute)]">Iscritto.</p>
            {contact.phone_e164 && <button type="button" className={secondaryButton} onClick={() => setMode('exclude')}>Aggiungi alla lista di esclusione</button>}
          </div>
        )}
      </Section>

      <Section title="Campagne ricevute">
        {campaigns.length === 0 ? (
          <p className="text-[var(--mute)]">Nessuna campagna diretta.</p>
        ) : (
          <ul className="space-y-2">
            {campaigns.map((c) => (
              <li key={c.campaignId}>
                <Link href={`/dashboard/campaigns/diretta/${c.campaignId}`} className="text-[var(--text)] underline underline-offset-2 hover:text-[var(--amber)]">{c.name}</Link>
                <p className="text-xs text-[var(--mute)]">
                  {RECIPIENT_STATUS[c.status] ?? c.status}
                  {c.sentAt && ` il ${formatDateTime(c.sentAt)}`}
                  {c.repliedAt && ' · ha risposto'}
                  {c.optedOutAt && ' · si è disiscritto'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Conversazione">
        {mode === 'delete' ? (
          <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 space-y-2">
            <p className="text-[var(--text)]">Messaggi e file di questa conversazione spariscono dalla dashboard. Su WhatsApp, nel telefono, restano. Non si può annullare.</p>
            <div className="flex gap-2">
              <button type="button" className={dangerButton} disabled={busy} onClick={() => run(onDelete)}>{busy ? 'Eliminazione…' : 'Elimina'}</button>
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setMode('view')}>Annulla</button>
            </div>
          </div>
        ) : (
          <button type="button" className={dangerButton} onClick={() => setMode('delete')}>Elimina la conversazione</button>
        )}
      </Section>

      {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
    </div>
  )
}
