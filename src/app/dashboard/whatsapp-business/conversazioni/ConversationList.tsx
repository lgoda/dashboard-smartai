'use client'

import { useEffect, useRef, useState } from 'react'
import { splitMatch } from '@/app/lib/whatsappCloud/conversationRules'
import { windowRemainingMs } from '@/app/lib/whatsappCloud/window'
import { contactLabel, listTime, previewText } from './chatLabels'
import type { ConversationFilter, ConversationItem } from './inboxTypes'

/** Elenco delle conversazioni: ricerca, filtri, righe con non letti, pagine successive scorrendo. */

const FILTERS: Array<{ value: ConversationFilter | null; label: string }> = [
  { value: null, label: 'Tutte' },
  { value: 'unread', label: 'Non lette' },
  { value: 'open', label: 'Finestra aperta' },
  { value: 'optout', label: 'Disiscritti' },
]

function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitMatch(text, query).map((part, i) =>
        part.hit ? <mark key={i} className="bg-[var(--amber)]/30 text-[var(--text)] rounded px-0.5">{part.text}</mark> : <span key={i}>{part.text}</span>,
      )}
    </>
  )
}

function Row({ item, active, query, onOpen }: { item: ConversationItem; active: boolean; query: string; onOpen: () => void }) {
  const name = contactLabel(item)
  const open = windowRemainingMs(item.last_inbound_at) > 0
  const snippet = query.trim() && item.match_body ? item.match_body : previewText(item)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={`w-full text-left px-4 py-3 flex gap-3 items-start border-b border-[var(--line)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--amber)] ${
          active ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]/60'
        }`}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <p className={`truncate text-sm ${item.unread_count > 0 ? 'font-semibold text-[var(--text)]' : 'text-[var(--text)]'}`}>
              <Highlight text={name} query={query} />
            </p>
            <span className={`shrink-0 font-mono text-xs ${item.unread_count > 0 ? 'text-[var(--amber)]' : 'text-[var(--mute)]'}`}>{listTime(item.last_message_at)}</span>
          </div>
          {name !== item.phone_e164 && item.phone_e164 && <p className="font-mono text-xs text-[var(--mute)] truncate">{item.phone_e164}</p>}
          <div className="flex items-center justify-between gap-2 mt-0.5">
            <p className="text-xs text-[var(--mute)] truncate">
              <Highlight text={snippet} query={query} />
            </p>
            {item.unread_count > 0 && (
              <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-[var(--amber)] text-[#1e293b] text-xs font-semibold inline-flex items-center justify-center" aria-label={item.unread_count === 1 ? '1 messaggio non letto' : `${item.unread_count} messaggi non letti`}>
                {item.unread_count}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <span className={`px-1.5 py-0.5 rounded text-[11px] border ${open ? 'border-emerald-500/30 text-emerald-300' : 'border-[var(--line)] text-[var(--mute)]'}`}>
              {open ? 'Finestra aperta' : 'Finestra chiusa'}
            </span>
            {item.campaign_name && <span className="px-1.5 py-0.5 rounded text-[11px] border border-[var(--line)] text-[var(--mute)] truncate max-w-40">{item.campaign_name}</span>}
            {item.excluded && <span className="px-1.5 py-0.5 rounded text-[11px] border border-red-500/30 text-red-300">Disiscritto</span>}
          </div>
        </div>
      </button>
    </li>
  )
}

type Props = {
  items: ConversationItem[]
  loading: boolean
  error: string | null
  hasMore: boolean
  activeContact: string | null
  filter: ConversationFilter | null
  query: string
  onFilter: (filter: ConversationFilter | null) => void
  onQuery: (query: string) => void
  onOpen: (contactId: string) => void
  onMore: () => Promise<void>
}

export function ConversationList({ items, loading, error, hasMore, activeContact, filter, query, onFilter, onQuery, onOpen, onMore }: Props) {
  const [draft, setDraft] = useState(query)
  const sentinel = useRef<HTMLLIElement>(null)
  const loadingMore = useRef(false)

  useEffect(() => setDraft(query), [query])

  // Pagina successiva quando l'ultima riga entra in vista.
  useEffect(() => {
    const node = sentinel.current
    if (!node || !hasMore) return
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || loadingMore.current) return
      loadingMore.current = true
      await onMore()
      loadingMore.current = false
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, onMore, items.length])

  return (
    <div className="flex flex-col min-h-0 h-full">
      <form
        role="search"
        className="p-3 border-b border-[var(--line)] space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          onQuery(draft)
        }}
      >
        <label htmlFor="inbox-search" className="sr-only">Cerca per nome, numero o testo</label>
        <div className="flex gap-2">
          <input
            id="inbox-search"
            type="search"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (e.target.value === '' && query) onQuery('')
            }}
            placeholder="Cerca nome, numero o testo"
            className="w-full px-3 py-2 bg-[var(--ink)] border border-[var(--line)] rounded-lg text-sm text-[var(--text)] placeholder-[var(--mute-2)] focus:outline-none focus:border-[var(--amber)]"
          />
          <button type="submit" className="px-3 py-2 rounded-lg text-sm font-medium border border-[var(--line)] text-[var(--text)] hover:bg-[var(--surface-2)]">Cerca</button>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtri">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => onFilter(f.value)}
              className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                filter === f.value ? 'border-[var(--amber)] text-[var(--amber)] bg-[var(--amber)]/10' : 'border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </form>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {error && <p className="m-3 p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</p>}
        {loading ? (
          <p className="p-4 text-sm text-[var(--mute)]">Caricamento…</p>
        ) : items.length === 0 ? (
          <p className="p-4 text-sm text-[var(--mute)]">
            {query.trim() ? 'Nessuna conversazione contiene questo testo.' : filter ? 'Nessuna conversazione con questo filtro.' : 'Ancora nessuna conversazione: compaiono quando un contatto scrive o ricevi una risposta.'}
          </p>
        ) : (
          <ul>
            {items.map((item) => (
              <Row key={item.id} item={item} active={item.contact_id === activeContact} query={query} onOpen={() => onOpen(item.contact_id)} />
            ))}
            {hasMore && (
              <li ref={sentinel} className="p-4 text-center text-xs text-[var(--mute)]">
                Caricamento di altre conversazioni…
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
