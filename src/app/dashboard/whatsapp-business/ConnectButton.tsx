'use client'

import { useEffect, useRef, useState } from 'react'
import Script from 'next/script'
import { describeSignupMessage, readSignupMessage, type SignupFinish, type SignupMessage } from '@/app/lib/whatsappCloud/embeddedSignup'
import { EMBEDDED_SIGNUP_VERSION, GRAPH_VERSION } from '@/app/lib/whatsappCloud/graph'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'

/**
 * Apre l'Embedded Signup di Meta. Il codice arriva dalla risposta di FB.login,
 * il numero dal `message` della finestra, in qualunque ordine: appena ci sono
 * tutti e due partono al server, perche' il codice scade in 30 secondi.
 */

type LoginResponse = { authResponse?: { code?: string } | null }
type FacebookSdk = {
  init: (params: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void
  login: (callback: (response: LoginResponse) => void, options: Record<string, unknown>) => void
}
type Attempt = { id: number; code: string | null; finish: SignupFinish | null; sent: boolean }

const APP_ID = process.env.NEXT_PUBLIC_META_APP_ID ?? ''
const CONFIG_ID = process.env.NEXT_PUBLIC_META_ES_CONFIG_ID ?? ''
/** Se dopo il codice il numero non arriva entro questo tempo, la finestra non l'ha dato. */
const FINISH_WAIT_MS = 5_000

const SDK_FAILED = 'Non riesco a caricare la finestra di Meta: disattiva il blocco dei contenuti per questa pagina o prova un altro browser.'
const CANCELLED = 'Collegamento annullato: nulla è cambiato.'
const NO_NUMBER = "Meta non ha indicato quale numero collegare: riprova e scegli il numero dell'app WhatsApp Business."

const facebookSdk = () => (window as Window & { FB?: FacebookSdk }).FB

export function ConnectButton({
  accessToken,
  onConnected,
}: {
  accessToken: string
  onConnected: (connection: ConnectionView) => void
}) {
  const [sdkReady, setSdkReady] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'popup' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const attempt = useRef<Attempt | null>(null)
  const counter = useRef(0)
  const lastEvent = useRef<string | null>(null)

  function stop(message: string | null) {
    attempt.current = null
    setPhase('idle')
    setError(message)
  }

  async function send(current: Attempt) {
    current.sent = true
    setPhase('saving')
    try {
      const res = await fetch('/api/whatsapp-business', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete', signup: { code: current.code, ...current.finish } }),
      })
      const data = await res.json()
      if (!res.ok) return stop(data?.error || 'Collegamento non riuscito: riprova.')
      stop(null)
      onConnected(data.connection as ConnectionView)
    } catch {
      stop('Collegamento non riuscito: riprova.')
    }
  }

  function sendWhenReady() {
    const current = attempt.current
    if (current && current.code && current.finish && !current.sent) void send(current)
  }

  // Il listener legge sempre l'attempt corrente dal ref: nessuna dipendenza da stato stantio.
  const onMessage = useRef<(m: SignupMessage) => void>(() => {})
  onMessage.current = (message) => {
    if (!attempt.current) return
    if (message.kind === 'cancel') return stop(CANCELLED)
    if (message.kind === 'error') {
      console.error('[whatsapp-business] Embedded Signup:', message.message)
      return stop('La finestra di Meta ha segnalato un errore: nulla è cambiato, riprova.')
    }
    attempt.current.finish = { phoneNumberId: message.phoneNumberId, wabaId: message.wabaId, businessId: message.businessId }
    sendWhenReady()
  }

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      lastEvent.current = describeSignupMessage(event.origin, event.data) ?? lastEvent.current
      const message = readSignupMessage(event.origin, event.data)
      if (message) onMessage.current(message)
    }
    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [])

  function initSdk() {
    const sdk = facebookSdk()
    if (!sdk) return setError(SDK_FAILED)
    sdk.init({ appId: APP_ID, autoLogAppEvents: true, xfbml: true, version: GRAPH_VERSION })
    setSdkReady(true)
  }

  /** FB.login va chiamato dentro il click, o il browser blocca la finestra. */
  function open() {
    const sdk = facebookSdk()
    if (!sdk) return setError(SDK_FAILED)
    const id = ++counter.current
    attempt.current = { id, code: null, finish: null, sent: false }
    lastEvent.current = null
    setError(null)
    setPhase('popup')
    sdk.login(
      (response) => {
        if (attempt.current?.id !== id) return
        const code = response.authResponse?.code ?? null
        if (!code) return stop(CANCELLED)
        attempt.current.code = code
        sendWhenReady()
        window.setTimeout(() => {
          if (attempt.current?.id === id && !attempt.current.sent) {
            stop(`${NO_NUMBER} (Meta: ${lastEvent.current ?? 'nessun messaggio ricevuto'})`)
          }
        }, FINISH_WAIT_MS)
      },
      {
        config_id: CONFIG_ID,
        response_type: 'code',
        override_default_response_type: true,
        extras: { version: EMBEDDED_SIGNUP_VERSION },
      }
    )
  }

  return (
    <div className="space-y-3">
      <Script src="https://connect.facebook.net/it_IT/sdk.js" crossOrigin="anonymous" onReady={initSdk} onError={() => setError(SDK_FAILED)} />
      <button
        type="button"
        disabled={!sdkReady || phase !== 'idle'}
        onClick={open}
        className="bg-[#F59E0B] text-[#1e293b] px-6 py-2.5 rounded-lg font-medium disabled:opacity-50 hover:bg-[#D97706] transition-colors"
      >
        {phase === 'popup' ? 'Completa il collegamento nella finestra di Meta…' : phase === 'saving' ? 'Collego il numero…' : 'Collega WhatsApp Business'}
      </button>
      {error && <p className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</p>}
    </div>
  )
}
