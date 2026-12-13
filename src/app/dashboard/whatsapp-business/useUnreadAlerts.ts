'use client'

import { useEffect, useState } from 'react'
import { ALERTS_CHANGED, api } from './api'

const REFRESH_MS = 60_000

/** Avvisi WhatsApp non letti, ricaricati ogni minuto e quando la pagina li segna letti. Un errore lascia 0. */
export function useUnreadAlerts(accessToken: string | null, enabled: boolean) {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!enabled || !accessToken) {
      setUnread(0)
      return
    }
    const load = () => {
      api<{ unread: number }>(accessToken, '/api/whatsapp-business/alerts?countOnly=1')
        .then((data) => setUnread(data.unread))
        .catch(() => setUnread(0))
    }
    load()
    const timer = window.setInterval(load, REFRESH_MS)
    window.addEventListener(ALERTS_CHANGED, load)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(ALERTS_CHANGED, load)
    }
  }, [accessToken, enabled])

  return unread
}
