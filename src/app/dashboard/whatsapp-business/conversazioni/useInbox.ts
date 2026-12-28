'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { mergeById } from '@/app/lib/whatsappCloud/conversationRules'
import { api, errorText } from '../api'
import { byLastMessage, byTime } from './chatLabels'
import {
  CONVERSATIONS_CHANGED,
  type ChatMessage,
  type ConversationFilter,
  type ConversationItem,
  type ConversationPage,
  type ListPage,
  type SyncPage,
} from './inboxTypes'

/**
 * Stato della casella: elenco a pagine, conversazione aperta, aggiornamento ogni 3 secondi a pagina visibile
 * (sospeso a scheda nascosta, riallineato al ritorno). Ogni risposta si fonde per id: niente doppioni, niente
 * perdite (il server rilegge gli ultimi 10 secondi prima del cursore).
 */

const SYNC_MS = 3000
/** Dopo tanti errori di fila la casella segnala l'interruzione; al primo giro riuscito si riallinea. */
const FAILURES_BEFORE_NOTICE = 2

export type ListQuery = { filter: ConversationFilter | null; query: string; campaignId: string | null; repliedOnly: boolean }

export type OpenChat = Required<Pick<ConversationPage, 'contact' | 'conversation' | 'excluded' | 'campaigns'>> & {
  contactId: string
  messages: ChatMessage[]
  nextBefore: string | null
}

const BASE = '/api/whatsapp-business/conversations'
const enc = encodeURIComponent

function listUrl(connectionId: string, q: ListQuery, before: string | null) {
  const params = new URLSearchParams({ connectionId })
  if (q.filter) params.set('filter', q.filter)
  if (q.query.trim()) params.set('q', q.query.trim())
  if (q.campaignId) params.set('campaignId', q.campaignId)
  if (q.repliedOnly) params.set('replied', '1')
  if (before) params.set('before', before)
  return `${BASE}?${params}`
}

/** Avvisa il menu: con il conteggio dei non letti se lo si conosce, altrimenti il menu lo rilegge. */
const announce = (unread?: number) => window.dispatchEvent(new CustomEvent(CONVERSATIONS_CHANGED, { detail: unread }))

/** Una conversazione cambiata entra nell'elenco se c'era gia' o se rispetta il filtro senza ricerca. */
function admits(q: ListQuery, row: ConversationItem) {
  if (q.query.trim() || q.campaignId) return false
  if (q.filter === 'unread') return row.unread_count > 0
  return q.filter === null
}

export function useInbox(accessToken: string | null, connectionId: string | null, q: ListQuery, contactId: string | null) {
  const [items, setItems] = useState<ConversationItem[]>([])
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [campaign, setCampaign] = useState<ListPage['campaign']>(null)
  const [freeForm, setFreeForm] = useState<ListPage['freeForm'] | null>(null)
  const [chat, setChat] = useState<OpenChat | null>(null)
  const [chatLoading, setChatLoading] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [interrupted, setInterrupted] = useState(false)

  const cursor = useRef<string | null>(null)
  const messagesCursor = useRef<string | null>(null)
  const openContact = useRef<string | null>(contactId)
  /** Conversazione segnata da leggere mentre si chiude: la sincronizzazione non la deve rileggere. */
  const leaving = useRef<string | null>(null)
  const query = useRef(q)
  query.current = q
  openContact.current = contactId

  const markRead = useCallback(
    async (id: string) => {
      if (!accessToken || !connectionId) return
      setItems((rows) => rows.map((r) => (r.contact_id === id ? { ...r, unread_count: 0 } : r)))
      setChat((c) => (c && c.contactId === id && c.conversation ? { ...c, conversation: { ...c.conversation, unread_count: 0 } } : c))
      await api(accessToken, BASE, { method: 'POST', body: { action: 'read', connectionId, contactId: id } }).catch(() => null)
      announce()
    },
    [accessToken, connectionId],
  )

  // Elenco: prima pagina a ogni cambio di numero, filtro o ricerca.
  const { filter, query: text, campaignId, repliedOnly } = q
  useEffect(() => {
    if (!accessToken || !connectionId) return
    let stale = false
    setListLoading(true)
    setListError(null)
    api<ListPage>(accessToken, listUrl(connectionId, { filter, query: text, campaignId, repliedOnly }, null))
      .then((page) => {
        if (stale) return
        setItems(page.conversations)
        setNextBefore(page.nextBefore)
        setCampaign(page.campaign)
        setFreeForm(page.freeForm)
        cursor.current = page.cursor
      })
      .catch((e) => !stale && setListError(errorText(e)))
      .finally(() => !stale && setListLoading(false))
    return () => {
      stale = true
    }
  }, [accessToken, connectionId, filter, text, campaignId, repliedOnly])

  const loadMore = useCallback(async () => {
    if (!accessToken || !connectionId || !nextBefore) return
    const page = await api<ListPage>(accessToken, listUrl(connectionId, query.current, nextBefore)).catch((e) => {
      setListError(errorText(e))
      return null
    })
    if (!page) return
    setItems((rows) => mergeById(rows, page.conversations).sort(byLastMessage))
    setNextBefore(page.nextBefore)
  }, [accessToken, connectionId, nextBefore])

  // Conversazione aperta: prima pagina, poi lettura se ci sono non letti.
  useEffect(() => {
    leaving.current = null
    setChat(null)
    setChatError(null)
    messagesCursor.current = null
    if (!accessToken || !connectionId || !contactId) return
    let stale = false
    setChatLoading(true)
    api<ConversationPage>(accessToken, `${BASE}/messages?connectionId=${enc(connectionId)}&contactId=${enc(contactId)}`)
      .then((page) => {
        if (stale) return
        messagesCursor.current = page.cursor
        setChat({
          contactId,
          messages: [...page.messages].sort(byTime),
          nextBefore: page.nextBefore,
          contact: page.contact!,
          conversation: page.conversation ?? null,
          excluded: page.excluded ?? false,
          campaigns: page.campaigns ?? [],
        })
        if ((page.conversation?.unread_count ?? 0) > 0) void markRead(contactId)
      })
      .catch((e) => !stale && setChatError(errorText(e)))
      .finally(() => !stale && setChatLoading(false))
    return () => {
      stale = true
    }
  }, [accessToken, connectionId, contactId, markRead])

  const loadOlder = useCallback(async () => {
    if (!accessToken || !connectionId || !chat?.nextBefore) return
    const id = chat.contactId
    const page = await api<ConversationPage>(
      accessToken,
      `${BASE}/messages?connectionId=${enc(connectionId)}&contactId=${enc(id)}&before=${enc(chat.nextBefore)}`,
    ).catch((e) => {
      setChatError(errorText(e))
      return null
    })
    if (!page) return
    setChat((c) => (c && c.contactId === id ? { ...c, messages: mergeById(c.messages, page.messages).sort(byTime), nextBefore: page.nextBefore } : c))
  }, [accessToken, connectionId, chat?.contactId, chat?.nextBefore])

  /** Un messaggio appena inviato compare subito, prima del giro successivo. */
  const addMessage = useCallback((message: ChatMessage) => {
    setChat((c) => (c && c.contactId === message.contact_id ? { ...c, messages: mergeById(c.messages, [message]).sort(byTime) } : c))
    if (message.type !== 'template') setFreeForm((f) => (f ? { ...f, sent: f.sent + 1 } : f))
  }, [])

  /** Segna da leggere la conversazione aperta, prima che la pagina la chiuda. */
  const markUnread = useCallback(
    async (id: string) => {
      if (!accessToken || !connectionId) return
      leaving.current = id
      setItems((rows) => rows.map((r) => (r.contact_id === id ? { ...r, unread_count: Math.max(1, r.unread_count) } : r)))
      await api(accessToken, BASE, { method: 'POST', body: { action: 'unread', connectionId, contactId: id } }).catch(() => null)
      announce()
    },
    [accessToken, connectionId],
  )

  const removeConversation = useCallback((id: string) => {
    setItems((rows) => rows.filter((r) => r.contact_id !== id))
  }, [])

  const updateChat = useCallback((patch: Partial<OpenChat>) => setChat((c) => (c ? { ...c, ...patch } : c)), [])

  // Aggiornamento ogni 3 secondi.
  useEffect(() => {
    if (!accessToken || !connectionId) return
    let busy = false
    let failures = 0
    const tick = async () => {
      if (busy || document.hidden || !cursor.current) return
      busy = true
      const open = openContact.current
      const params = new URLSearchParams({ connectionId, since: cursor.current })
      if (open && messagesCursor.current) {
        params.set('contactId', open)
        params.set('messagesSince', messagesCursor.current)
      }
      try {
        const sync = await api<SyncPage>(accessToken, `${BASE}/sync?${params}`)
        failures = 0
        setInterrupted(false)
        cursor.current = sync.cursor
        if (sync.conversations.length > 0) {
          setItems((rows) => {
            // La sincronizzazione non conosce la ricerca: il testo trovato resta quello della riga gia' in elenco.
            const present = new Map(rows.map((r) => [r.id, r]))
            const fresh = sync.conversations
              .filter((r) => present.has(r.id) || admits(query.current, r))
              .map((r) => ({ ...r, match_body: present.get(r.id)?.match_body ?? r.match_body }))
            return mergeById(rows, fresh).sort(byLastMessage)
          })
          const mine = open ? sync.conversations.find((r) => r.contact_id === open) : undefined
          if (mine) {
            setChat((c) =>
              c && c.contactId === open
                ? { ...c, conversation: { id: mine.id, last_inbound_at: mine.last_inbound_at, unread_count: mine.unread_count, campaign_id: mine.campaign_id } }
                : c,
            )
            if (mine.unread_count > 0 && leaving.current !== mine.contact_id) void markRead(mine.contact_id)
          }
          announce(sync.unread)
        }
        if (open && open === openContact.current && sync.messagesCursor) {
          messagesCursor.current = sync.messagesCursor
          if (sync.messages.length > 0) {
            setChat((c) => (c && c.contactId === open ? { ...c, messages: mergeById(c.messages, sync.messages).sort(byTime) } : c))
          }
        }
      } catch {
        failures++
        if (failures >= FAILURES_BEFORE_NOTICE) setInterrupted(true)
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(tick, SYNC_MS)
    const onVisible = () => {
      if (!document.hidden) void tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [accessToken, connectionId, markRead])

  return {
    items,
    nextBefore,
    listLoading,
    listError,
    campaign,
    freeForm,
    loadMore,
    chat,
    chatLoading,
    chatError,
    loadOlder,
    addMessage,
    updateChat,
    markRead,
    markUnread,
    removeConversation,
    interrupted,
  }
}
