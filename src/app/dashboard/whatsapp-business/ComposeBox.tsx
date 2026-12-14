'use client'

import { useEffect, useRef, useState } from 'react'
import { api, ApiError, errorText } from './api'
import { contactName, formatDuration } from './format'
import type { ContactRef } from './types'
import { inputClass, primaryButton } from './ui'
import { TemplateSendBox } from './_studio/TemplateSendBox'

/**
 * Messaggio di prova in testo libero. Un tentativo ha la sua chiave di idempotenza, riusata se lo stesso tentativo
 * viene ripetuto (rete caduta, esito incerto): cosi' un doppio clic non manda due messaggi.
 */

type Props = {
  connectionId: string
  accessToken: string
  target: ContactRef | null
  onClearTarget: () => void
  onSent: () => void
}

function WindowNote({ windowMs, error }: { windowMs: number | null; error: string | null }) {
  if (error) return <p className="text-xs text-red-300">{error}</p>
  if (windowMs === null) return <p className="text-xs text-[var(--mute)]">Verifica della finestra di 24 ore…</p>
  if (windowMs === 0) {
    return <p className="text-xs text-red-300">Finestra di 24 ore chiusa: il testo libero non è consentito. Scegli un template approvato qui sotto.</p>
  }
  return <p className="text-xs text-[var(--mute)]">Testo libero consentito ancora per <span className="font-mono">{formatDuration(windowMs)}</span>.</p>
}

export function ComposeBox({ connectionId, accessToken, target, onClearTarget, onSent }: Props) {
  const [phone, setPhone] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [windowMs, setWindowMs] = useState<number | null>(null)
  const [windowError, setWindowError] = useState<string | null>(null)
  const attemptKey = useRef<string | null>(null)

  useEffect(() => {
    attemptKey.current = null
    setWindowMs(null)
    setWindowError(null)
    if (!target) return
    const query = new URLSearchParams({ connectionId, contactId: target.id, window: '1' })
    api<{ windowRemainingMs: number }>(accessToken, `/api/whatsapp-business/messages?${query}`)
      .then((data) => setWindowMs(data.windowRemainingMs))
      .catch((e) => setWindowError(errorText(e)))
  }, [accessToken, connectionId, target])

  function edit(setter: (value: string) => void, value: string) {
    attemptKey.current = null
    setter(value)
  }

  async function send() {
    attemptKey.current ??= crypto.randomUUID()
    setSending(true)
    setResult(null)
    try {
      const recipient = target ? { contactId: target.id } : { phone }
      const data = await api<{ replay: boolean }>(accessToken, '/api/whatsapp-business/messages', {
        method: 'POST',
        body: { connectionId, ...recipient, text, idempotencyKey: attemptKey.current, test: true },
      })
      attemptKey.current = null
      setText('')
      setResult({ ok: true, text: data.replay ? 'Questo invio era già stato registrato: lo stato è nel registro.' : 'Messaggio accettato da Meta: lo stato si aggiorna nel registro.' })
      onSent()
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      if (code === 'meta_rejected') attemptKey.current = null
      if (code === 'meta_rejected' || code === 'uncertain') onSent()
      setResult({ ok: false, text: errorText(e) })
    } finally {
      setSending(false)
    }
  }

  const blocked = !!target && windowMs === 0
  const ready = text.trim() !== '' && (target ? !blocked : phone.trim() !== '')

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
      <div>
        <h2 className="font-display text-base font-semibold text-[var(--text)]">Messaggio di prova</h2>
        <p className="text-xs text-[var(--mute)] mt-0.5">
          Testo libero, consentito solo se il contatto ha scritto nelle ultime 24 ore. Scegliere &quot;Rispondi&quot; su un messaggio ricevuto o indicare un numero.
        </p>
      </div>
      {target ? (
        <div className="space-y-1">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-[var(--mute)]">A</span>
            <span className="text-[var(--text)]">{contactName(target)}</span>
            <button type="button" onClick={onClearTarget} className="text-xs text-[var(--mute)] hover:text-[var(--text)] underline underline-offset-2">Cambia</button>
          </div>
          <WindowNote windowMs={windowMs} error={windowError} />
        </div>
      ) : (
        <input value={phone} onChange={(e) => edit(setPhone, e.target.value)} placeholder="Numero con prefisso internazionale, es. +39 333 123 4567" className={inputClass} />
      )}
      {blocked && target ? (
        <TemplateSendBox connectionId={connectionId} accessToken={accessToken} target={target} onSent={onSent} />
      ) : (
        <>
          <textarea value={text} onChange={(e) => edit(setText, e.target.value)} rows={3} maxLength={4096} placeholder="Testo del messaggio" className={inputClass} />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={send}
              disabled={!ready || sending}
              className={primaryButton}
            >
              {sending ? 'Invio…' : 'Invia messaggio di prova'}
            </button>
            {result && <p className={`text-sm ${result.ok ? 'text-[var(--text)]' : 'text-red-300'}`}>{result.text}</p>}
          </div>
        </>
      )}
    </div>
  )
}
