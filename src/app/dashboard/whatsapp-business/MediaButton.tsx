'use client'

import { useState } from 'react'
import { api, errorText } from './api'
import { MEDIA_STATUS } from './messageLabels'
import type { MediaInfo } from './types'

/** `reason` non si mostra: per i download falliti puo' contenere il testo grezzo di Meta. */
type MediaLink = { url: string | null; status: MediaInfo['status'] }

/** "Apri file" per un media conservato; altrimenti lo stato del file. */
export function MediaButton({ media, accessToken }: { media: MediaInfo; accessToken: string }) {
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (media.status !== 'stored') {
    return <p className="text-xs text-[var(--mute)]">{MEDIA_STATUS[media.status] ?? 'File non disponibile'}</p>
  }

  async function open() {
    // La scheda si apre dentro il click, o il browser la blocca; l'indirizzo arriva dopo.
    const tab = window.open('about:blank', '_blank')
    setBusy(true)
    setNote(null)
    try {
      const link = await api<MediaLink>(accessToken, `/api/whatsapp-business/media/${media.id}`)
      if (link.url && tab) {
        tab.location.href = link.url
      } else {
        tab?.close()
        setNote(MEDIA_STATUS[link.status] ?? 'File non disponibile.')
      }
    } catch (e) {
      tab?.close()
      setNote(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="px-2.5 py-1 rounded-lg text-xs font-medium border border-[var(--line)] text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-50"
      >
        {busy ? 'Apertura…' : 'Apri file'}
      </button>
      {media.file_name && <span className="text-xs text-[var(--mute)] truncate max-w-56">{media.file_name}</span>}
      {note && <span className="text-xs text-red-300">{note}</span>}
    </div>
  )
}
