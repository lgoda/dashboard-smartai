'use client'

import { useState } from 'react'
import { api } from '../api'
import { MediaButton } from '../MediaButton'
import { MEDIA_STATUS } from '../messageLabels'
import type { ChatMedia } from './inboxTypes'

/**
 * File di un messaggio dentro la conversazione: immagini e adesivi in linea, audio e video con il lettore,
 * documenti con "Apri file". Il collegamento firmato dura 10 minuti: scaduto, se ne chiede uno nuovo una volta.
 */

type Kind = 'image' | 'sticker' | 'audio' | 'video' | 'document'

function useFreshUrl(media: ChatMedia, accessToken: string) {
  const [url, setUrl] = useState(media.url)
  const [retried, setRetried] = useState(false)
  const [failed, setFailed] = useState(false)
  async function refresh() {
    if (retried) return setFailed(true)
    setRetried(true)
    const link = await api<{ url: string | null }>(accessToken, `/api/whatsapp-business/media/${media.id}`).catch(() => null)
    if (link?.url) setUrl(link.url)
    else setFailed(true)
  }
  return { url, failed, refresh }
}

export function MediaView({ media, kind, accessToken }: { media: ChatMedia; kind: Kind; accessToken: string }) {
  const { url, failed, refresh } = useFreshUrl(media, accessToken)
  if (media.status !== 'stored') return <p className="text-xs text-[var(--mute)] italic">{MEDIA_STATUS[media.status] ?? 'File non disponibile'}</p>
  if (failed || !url || kind === 'document') return <MediaButton media={media} accessToken={accessToken} />
  if (kind === 'image' || kind === 'sticker') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- file privato con collegamento firmato, non ottimizzabile da next/image
      <img
        src={url}
        alt={media.file_name ? `Immagine ${media.file_name}` : 'Immagine ricevuta'}
        loading="lazy"
        onError={refresh}
        className={kind === 'sticker' ? 'w-32 h-32 object-contain' : 'max-w-full max-h-80 rounded-lg object-contain bg-black/20'}
      />
    )
  }
  if (kind === 'audio') return <audio controls preload="none" src={url} onError={refresh} className="w-64 max-w-full" />
  return <video controls preload="metadata" src={url} onError={refresh} className="max-w-full max-h-80 rounded-lg" />
}
