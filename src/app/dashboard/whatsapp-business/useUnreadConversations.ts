'use client'

import { useEffect, useState } from 'react'
import { api } from './api'
import { CONVERSATIONS_CHANGED } from './conversazioni/inboxTypes'

const REFRESH_MS = 60_000

/** Messaggi WhatsApp non letti di tutte le conversazioni, ricaricati ogni minuto e quando la casella li cambia. */
export function useUnreadConversations(accessToken: string | null, enabled: boolean) {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!enabled || !accessToken) {
      setUnread(0)
      return
    }
    const load = () => {
      api<{ unread: number }>(accessToken, '/api/whatsapp-business/conversations?countOnly=1')
        .then((data) => setUnread(data.unread))
        .catch(() => setUnread(0))
    }
    // La casella manda il conteggio appena letto; senza conteggio (una lettura appena fatta) si rilegge.
    const onChange = (event: Event) => {
      const count = (event as CustomEvent<unknown>).detail
      if (typeof count === 'number') setUnread(count)
      else load()
    }
    load()
    const timer = window.setInterval(load, REFRESH_MS)
    window.addEventListener(CONVERSATIONS_CHANGED, onChange)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(CONVERSATIONS_CHANGED, onChange)
    }
  }, [accessToken, enabled])

  return unread
}
