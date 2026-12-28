'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { checkOutgoingFile, FREE_FORM_PRICE_EUR, MAX_CAPTION, OUTGOING_ACCEPT } from '@/app/lib/whatsappCloud/conversationRules'
import { windowRemainingMs } from '@/app/lib/whatsappCloud/window'
import { supabase } from '@/app/lib/supabaseClient'
import { api, ApiError, errorText } from '../api'
import { formatDuration } from '../format'
import { TemplateSendBox } from '../_studio/TemplateSendBox'
import type { ContactRef } from '../types'
import { primaryButton, secondaryButton } from '../ui'
import type { ChatMessage } from './inboxTypes'

/**
 * Risposta nella conversazione. Testo libero e file solo a finestra aperta, col tempo che resta sempre in vista;
 * a finestra chiusa (o scaduta mentre si scrive) la proposta di un template, e il testo scritto resta. Ogni tentativo
 * ha la sua chiave di idempotenza: un doppio clic o una rete caduta non mandano due messaggi.
 */

const MAX_TEXT = 4096
const TICK_MS = 15_000
const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 4 })
const count = new Intl.NumberFormat('it-IT', { useGrouping: true })

/** Perche' il numero non puo' inviare, o null. */
function sendBlock(c: ConnectionView): string | null {
  if (c.status === 'error') return "L'accesso a WhatsApp del numero non è più valido: ricollegalo da WhatsApp Business per rispondere."
  if (c.status !== 'active') return 'Il numero non è collegato: ricollegalo da WhatsApp Business per rispondere.'
  if (c.sendingDisabledAt) return "Gli invii di questo numero sono stati disattivati dall'amministratore."
  if (c.canSend === 'BLOCKED') return 'Meta ha bloccato gli invii di questo numero: vedi lo stato del numero.'
  return null
}

type Props = {
  connection: ConnectionView
  accessToken: string
  contact: ContactRef
  lastInboundAt: string | null
  freeForm: { sent: number; free: number } | null
  onSent: (message: ChatMessage) => void
  onPending: (text: string | null) => void
}

export function Composer({ connection, accessToken, contact, lastInboundAt, freeForm, onSent, onPending }: Props) {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [closedByServer, setClosedByServer] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const attempt = useRef<{ key: string; path: string | null } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // Un messaggio nuovo del contatto riapre la finestra anche dopo un rifiuto del server.
  useEffect(() => setClosedByServer(false), [lastInboundAt])

  const block = sendBlock(connection)
  if (block) {
    return (
      <div className="p-3 border-t border-[var(--line)] text-sm text-[var(--mute)]">
        {block} <Link href="/dashboard/whatsapp-business" className="underline underline-offset-2 hover:text-[var(--text)]">Vai a WhatsApp Business</Link>
      </div>
    )
  }

  const remaining = closedByServer ? 0 : windowRemainingMs(lastInboundAt, now)
  if (remaining === 0) {
    return (
      <div className="p-3 border-t border-[var(--line)] space-y-3 max-h-[60vh] overflow-y-auto">
        <p className="text-sm text-[var(--text)]">
          {lastInboundAt ? "Sono passate più di 24 ore dall'ultimo messaggio del contatto" : 'Il contatto non ha ancora scritto'}: si può scrivere solo con un template approvato.
        </p>
        {text.trim() && <p className="text-xs text-[var(--mute)]">Il testo che avevi scritto resta qui e torna nel campo quando il contatto risponde.</p>}
        <TemplateSendBox connectionId={connection.id} accessToken={accessToken} target={contact} />
      </div>
    )
  }

  function edit(apply: () => void) {
    attempt.current = null
    setError(null)
    apply()
  }

  function pickFile(next: File | null) {
    if (next) {
      const problem = checkOutgoingFile(next.type, next.size)
      if (problem) {
        setError(problem)
        if (fileInput.current) fileInput.current.value = ''
        return
      }
    }
    edit(() => setFile(next))
  }

  /** Il file nel bucket con un indirizzo firmato: il percorso resta per ripetere lo stesso tentativo. */
  async function upload(current: File): Promise<string> {
    if (attempt.current?.path) return attempt.current.path
    const slot = await api<{ path: string; token: string }>(accessToken, '/api/whatsapp-business/conversations', {
      method: 'POST',
      body: { action: 'upload', connectionId: connection.id, mimeType: current.type, size: current.size },
    })
    const { error: uploadError } = await supabase.storage.from('whatsapp-media').uploadToSignedUrl(slot.path, slot.token, current, { contentType: current.type })
    if (uploadError) throw new Error('Caricamento del file non riuscito: riprova.')
    attempt.current = { key: attempt.current?.key ?? crypto.randomUUID(), path: slot.path }
    return slot.path
  }

  async function send() {
    attempt.current ??= { key: crypto.randomUUID(), path: null }
    setSending(true)
    setError(null)
    onPending(file ? `${file.name}${text.trim() ? ` · ${text.trim()}` : ''}` : text.trim())
    try {
      const media = file ? { path: await upload(file), caption: text, fileName: file.name } : null
      const data = await api<{ message: ChatMessage }>(accessToken, '/api/whatsapp-business/messages', {
        method: 'POST',
        body: { connectionId: connection.id, contactId: contact.id, ...(media ? { media } : { text }), idempotencyKey: attempt.current?.key },
      })
      attempt.current = null
      setText('')
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
      onSent(data.message)
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      if (code === 'window_closed') setClosedByServer(true)
      if (code === 'meta_rejected' || code === 'invalid_file') attempt.current = null
      setError(errorText(e))
    } finally {
      setSending(false)
      onPending(null)
    }
  }

  const limit = file ? MAX_CAPTION : MAX_TEXT
  const tooLong = text.length > limit
  const ready = !sending && !tooLong && (file !== null || text.trim() !== '')
  const overFree = freeForm ? freeForm.sent >= freeForm.free : false

  return (
    <div className="p-3 border-t border-[var(--line)] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className={remaining < 60 * 60 * 1000 ? 'text-yellow-300' : 'text-[var(--mute)]'} aria-live="polite">
          Puoi rispondere ancora per <span className="font-mono">{formatDuration(remaining)}</span>
        </p>
        {freeForm && (
          <p className={overFree ? 'text-yellow-300' : 'text-[var(--mute)]'}>
            {overFree
              ? `Oltre i ${count.format(freeForm.free)} messaggi liberi gratuiti del mese: circa ${euro.format(FREE_FORM_PRICE_EUR)} l'uno, addebitati da Meta.`
              : `Messaggi liberi del mese: ${count.format(freeForm.sent)} di ${count.format(freeForm.free)} gratuiti`}
          </p>
        )}
      </div>
      {file && (
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2 py-1 rounded-lg border border-[var(--line)] text-[var(--text)] truncate max-w-64">{file.name}</span>
          <button type="button" className={secondaryButton} onClick={() => pickFile(null)} disabled={sending}>Togli</button>
        </div>
      )}
      <label htmlFor="composer-text" className="sr-only">{file ? 'Didascalia facoltativa' : 'Messaggio'}</label>
      <textarea
        id="composer-text"
        value={text}
        onChange={(e) => edit(() => setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ready) void send()
        }}
        rows={3}
        placeholder={file ? 'Didascalia facoltativa' : 'Scrivi un messaggio (Ctrl+Invio per inviare)'}
        className="w-full px-3 py-2 bg-[var(--ink)] border border-[var(--line)] rounded-lg text-sm text-[var(--text)] placeholder-[var(--mute-2)] focus:outline-none focus:border-[var(--amber)] resize-y"
      />
      {/* pr-16: il pulsante fisso dell'assistente copre l'angolo in basso a destra */}
      <div className="flex flex-wrap items-center gap-2 pr-16">
        <button type="button" onClick={send} disabled={!ready} className={primaryButton}>
          {sending ? 'Invio…' : 'Invia'}
        </button>
        <label className={`${secondaryButton} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--amber)]`}>
          <input ref={fileInput} type="file" accept={OUTGOING_ACCEPT} className="sr-only" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
          Allega immagine o PDF
        </label>
        <span className={`ml-auto font-mono text-xs ${tooLong ? 'text-red-300' : 'text-[var(--mute)]'}`}>{text.length}/{limit}</span>
      </div>
      {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
    </div>
  )
}
