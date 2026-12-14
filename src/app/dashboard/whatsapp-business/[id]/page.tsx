'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { api, errorText } from '../api'
import { ComposeBox } from '../ComposeBox'
import { MessageRow } from '../MessageRow'
import type { ContactRef, LogMessage, MessagesPage } from '../types'

/** Registro attivita' di un numero: messaggi dal piu' recente, aggiornati ogni 10 secondi, e messaggio di prova. */

const POLL_MS = 10_000

/** La prima pagina appena letta sostituisce la testa; restano le pagine piu' vecchie gia' caricate. */
function mergeFirstPage(fresh: LogMessage[], current: LogMessage[]) {
  const ids = new Set(fresh.map((m) => m.id))
  const oldest = fresh.length ? Date.parse(fresh[fresh.length - 1].occurred_at) : Infinity
  return [...fresh, ...current.filter((m) => !ids.has(m.id) && Date.parse(m.occurred_at) < oldest)]
}

export default function ActivityLogPage() {
  const { id } = useParams<{ id: string }>()
  const { accessToken } = useAuth()
  const [connection, setConnection] = useState<ConnectionView | null>(null)
  const [messages, setMessages] = useState<LogMessage[]>([])
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<ContactRef | null>(null)
  const olderLoaded = useRef(false)

  useEffect(() => {
    if (!accessToken) return
    api<{ connections: ConnectionView[] }>(accessToken, '/api/whatsapp-business')
      .then((data) => setConnection(data.connections.find((c) => c.id === id) ?? null))
      .catch(() => setConnection(null))
  }, [accessToken, id])

  const refresh = useCallback(async () => {
    if (!accessToken) return
    try {
      const page = await api<MessagesPage>(accessToken, `/api/whatsapp-business/messages?connectionId=${encodeURIComponent(id)}`)
      setMessages((current) => mergeFirstPage(page.messages, current))
      if (!olderLoaded.current) setNextBefore(page.nextBefore)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }, [accessToken, id])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  function reply(contact: ContactRef) {
    setTarget(contact)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function loadMore() {
    if (!accessToken || !nextBefore) return
    setLoadingMore(true)
    try {
      const query = new URLSearchParams({ connectionId: id, before: nextBefore })
      const page = await api<MessagesPage>(accessToken, `/api/whatsapp-business/messages?${query}`)
      olderLoaded.current = true
      setMessages((current) => [...current, ...page.messages.filter((m) => !current.some((c) => c.id === m.id))])
      setNextBefore(page.nextBefore)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/dashboard/whatsapp-business" className="text-sm text-[var(--mute)] hover:text-[var(--text)]">Torna a WhatsApp Business</Link>
          <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-2">Registro attività</h1>
          {connection && (
            <p className="text-sm text-[var(--mute)] mt-1">
              {connection.verifiedName || connection.label || 'Numero WhatsApp'}
              <span className="font-mono ml-2">{connection.displayPhoneNumber || connection.phoneNumberId}</span>
            </p>
          )}
        </div>
        <Link
          href={`/dashboard/whatsapp-business/${id}/template`}
          className="px-3 py-1.5 rounded-lg text-sm font-medium border border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors"
        >
          Template
        </Link>
      </div>

      {accessToken && (
        <ComposeBox connectionId={id} accessToken={accessToken} target={target} onClearTarget={() => setTarget(null)} onSent={refresh} />
      )}

      {error && <p className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</p>}
      {loading ? (
        <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : messages.length === 0 ? (
        !error && <p className="text-sm text-[var(--mute)]">Nessun messaggio per questo numero.</p>
      ) : (
        <ul className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line-soft)]">
          {messages.map((m) => (
            <MessageRow key={m.id} m={m} accessToken={accessToken ?? ''} onReply={reply} />
          ))}
        </ul>
      )}
      {nextBefore && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="px-4 py-2 rounded-lg text-sm font-medium border border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-50"
        >
          {loadingMore ? 'Caricamento…' : 'Carica altri'}
        </button>
      )}
    </div>
  )
}
