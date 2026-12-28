'use client'

import { Suspense } from 'react'
import { Inbox } from './Inbox'

/** Conversazioni WhatsApp Business: lo stato vive nell'indirizzo, letto dentro un confine di Suspense. */
export default function ConversationsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-[var(--mute)]">Caricamento…</p>}>
      <Inbox />
    </Suspense>
  )
}
