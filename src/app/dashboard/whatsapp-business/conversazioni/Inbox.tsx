'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { api, errorText } from '../api'
import type { Contact } from '../types'
import { ErrorBox, inputClass, primaryButton, secondaryButton } from '../ui'
import { ConversationList } from './ConversationList'
import { ConversationView } from './ConversationView'
import type { ConversationFilter } from './inboxTypes'
import { useInbox } from './useInbox'

/**
 * Casella delle conversazioni WhatsApp Business. Nell'indirizzo: `n` numero, `c` contatto aperto, `campagna` e
 * `risposte` per le conversazioni di una campagna. Su schermi piccoli mostra l'elenco o la conversazione.
 */

const BASE = '/api/whatsapp-business/conversations'

function NewConversation({ accessToken, connectionId, onStarted }: { accessToken: string; connectionId: string; onStarted: (contactId: string) => void }) {
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>Nuova conversazione</button>

  async function start() {
    setBusy(true)
    setError(null)
    try {
      const data = await api<{ contact: Contact }>(accessToken, BASE, { method: 'POST', body: { action: 'start', connectionId, phone } })
      setOpen(false)
      setPhone('')
      onStarted(data.contact.id)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void start()
      }}
    >
      <label htmlFor="new-conversation-phone" className="sr-only">Numero del contatto</label>
      <input
        id="new-conversation-phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="+39 333 123 4567"
        inputMode="tel"
        autoComplete="tel"
        className={`${inputClass} w-48`}
      />
      <button type="submit" className={primaryButton} disabled={busy || !phone.trim()}>{busy ? 'Apertura…' : 'Apri'}</button>
      <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>Annulla</button>
      {error && <p className="w-full text-xs text-red-300" role="alert">{error}</p>}
    </form>
  )
}

export function Inbox() {
  const { accessToken } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [connections, setConnections] = useState<ConnectionView[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<ConversationFilter | null>(null)
  const [query, setQuery] = useState('')

  const requested = params.get('n')
  const contactId = params.get('c')
  const campaignId = params.get('campagna')
  const repliedOnly = params.get('risposte') === '1'

  useEffect(() => {
    if (!accessToken) return
    api<{ connections: ConnectionView[] }>(accessToken, '/api/whatsapp-business')
      .then((data) => setConnections(data.connections))
      .catch((e) => setLoadError(errorText(e)))
  }, [accessToken])

  const connection =
    connections?.find((c) => c.id === requested) ?? connections?.find((c) => c.status === 'active') ?? connections?.[0] ?? null

  const navigate = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString())
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      router.replace(`${pathname}?${next}`, { scroll: false })
    },
    [params, pathname, router],
  )

  const inbox = useInbox(accessToken, connection?.id ?? null, { filter, query, campaignId, repliedOnly }, contactId)

  if (loadError) return <ErrorBox text={loadError} />
  if (!connections || !accessToken) return <p className="text-sm text-[var(--mute)]">Caricamento…</p>
  if (!connection) {
    return (
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-bold text-[var(--text)]">Conversazioni WhatsApp</h1>
        <p className="text-sm text-[var(--mute)]">
          Nessun numero collegato. <Link href="/dashboard/whatsapp-business" className="underline underline-offset-2 hover:text-[var(--text)]">Collega il numero WhatsApp Business</Link> per leggere e rispondere ai messaggi da qui.
        </p>
      </div>
    )
  }

  const chat = inbox.chat && inbox.chat.contactId === contactId ? inbox.chat : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-[var(--text)]">Conversazioni WhatsApp</h1>
          <p className="text-sm text-[var(--mute)]">Messaggi del numero {connection.displayPhoneNumber ?? connection.phoneNumberId}, anche quelli scritti dal telefono.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {connections.length > 1 && (
            <label className="text-sm">
              <span className="sr-only">Numero</span>
              <select
                value={connection.id}
                onChange={(e) => navigate({ n: e.target.value, c: null, campagna: null, risposte: null })}
                className={`${inputClass} w-auto`}
              >
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>{c.verifiedName ? `${c.verifiedName} · ` : ''}{c.displayPhoneNumber ?? c.phoneNumberId}</option>
                ))}
              </select>
            </label>
          )}
          <NewConversation accessToken={accessToken} connectionId={connection.id} onStarted={(id) => navigate({ n: connection.id, c: id })} />
        </div>
      </div>

      {inbox.interrupted && (
        <p className="p-2 rounded-lg text-sm bg-yellow-500/10 border border-yellow-500/30 text-yellow-300" role="status">
          Aggiornamento interrotto: la casella si riallinea da sola appena torna la connessione.
        </p>
      )}
      {campaignId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="px-2.5 py-1 rounded-full border border-[var(--amber)] text-[var(--amber)] bg-[var(--amber)]/10">
            {repliedOnly ? 'Risposte alla campagna' : 'Campagna'} «{inbox.campaign?.name ?? '…'}»
          </span>
          <button type="button" className={secondaryButton} onClick={() => navigate({ campagna: null, risposte: null })}>Togli il filtro</button>
        </div>
      )}

      <div className="grid lg:grid-cols-[360px_1fr] h-[calc(100dvh-14rem)] min-h-[480px] bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden">
        <div className={`${contactId ? 'hidden lg:flex' : 'flex'} flex-col min-h-0 lg:border-r border-[var(--line)]`}>
          <ConversationList
            items={inbox.items}
            loading={inbox.listLoading}
            error={inbox.listError}
            hasMore={!!inbox.nextBefore}
            activeContact={contactId}
            filter={filter}
            query={query}
            onFilter={setFilter}
            onQuery={setQuery}
            onOpen={(id) => navigate({ n: connection.id, c: id })}
            onMore={inbox.loadMore}
          />
        </div>
        <div className={`${contactId ? 'flex' : 'hidden lg:flex'} flex-col min-h-0 min-w-0`}>
          {!contactId ? (
            <p className="m-auto p-6 text-sm text-[var(--mute)] text-center">Scegli una conversazione dall&apos;elenco.</p>
          ) : inbox.chatError ? (
            <div className="p-4"><ErrorBox text={inbox.chatError} /></div>
          ) : !chat ? (
            <p className="m-auto text-sm text-[var(--mute)]">Caricamento…</p>
          ) : (
            <ConversationView
              connection={connection}
              accessToken={accessToken}
              chat={chat}
              freeForm={inbox.freeForm}
              onBack={() => navigate({ c: null })}
              onLoadOlder={inbox.loadOlder}
              onSent={inbox.addMessage}
              onMarkUnread={async () => {
                await inbox.markUnread(chat.contactId)
                navigate({ c: null })
              }}
              onContact={(contact) => inbox.updateChat({ contact })}
              onExcluded={() => inbox.updateChat({ excluded: true })}
              onDelete={async () => {
                await api(accessToken, BASE, { method: 'POST', body: { action: 'delete', connectionId: connection.id, contactId: chat.contactId } })
                inbox.removeConversation(chat.contactId)
                navigate({ c: null })
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
