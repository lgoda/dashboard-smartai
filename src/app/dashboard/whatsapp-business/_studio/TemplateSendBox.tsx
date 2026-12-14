'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { estimateCost, PRICE_LIST } from '@/app/lib/whatsappCloud/pricing'
import { CATEGORY_LABELS, isMediaHeader, mediaFits } from '@/app/lib/whatsappCloud/templateContent'
import { sendSlots, type SendSlot } from '@/app/lib/whatsappCloud/templateModel'
import { api, ApiError, errorText } from '../api'
import { contactName, formatDay } from '../format'
import { STATUS } from '../messageLabels'
import type { ContactRef, LogMessage, MessagesPage } from '../types'
import { inputClass, primaryButton, secondaryButton } from '../ui'
import { euro } from './BasicFields'
import { TemplatePreview } from './TemplatePreview'
import { isSendable, studioPath, templatesApi, type StudioList, type StudioTemplate } from './studioTypes'

/**
 * Invio di un template approvato: prova verso un numero (studio) o messaggio a un contatto con la finestra chiusa
 * (registro). Mostra anteprima con i valori, costo stimato ed esito fino a consegna o lettura (AC29, AC32). Ogni
 * tentativo ha la sua chiave di idempotenza: un doppio clic o una rete caduta non mandano due messaggi.
 */

type Props = {
  connectionId: string
  accessToken: string
  /** Contatto del registro; senza, e' una prova verso un numero scritto a mano. */
  target?: ContactRef | null
  /** Template gia' letti dalla pagina; senza, il riquadro li legge da se'. */
  templates?: StudioTemplate[]
  onSent?: () => void
}

const POLL_MS = 4000
const POLL_TIMES = 30
const FINAL = new Set(['delivered', 'read', 'played', 'failed'])

/** Il nome del contatto se ne ha uno vero, non il solo numero. */
const realName = (c: ContactRef | null | undefined) => c?.display_name || c?.profile_name || ''

function effectiveValue(slot: SendSlot, value: string, target: ContactRef | null | undefined) {
  return value.trim() || (slot.source === 'contact_name' ? realName(target) : '') || slot.fallback.trim()
}

/** Valori di partenza: il nome del contatto dove serve, il resto vuoto (vale la riserva). */
function startValues(template: StudioTemplate | null | undefined, target: ContactRef | null | undefined) {
  if (!template) return {}
  return Object.fromEntries(sendSlots(template.content).map((s) => [s.name, s.source === 'contact_name' ? realName(target) : '']))
}

/** Con un solo template da inviare, e' gia' scelto. */
const onlyOne = (templates: StudioTemplate[] | undefined) => {
  const sendable = (templates ?? []).filter(isSendable)
  return sendable.length === 1 ? sendable[0] : null
}

function Outcome({ message }: { message: LogMessage }) {
  const status = STATUS[message.status] ?? STATUS.sending
  return (
    <div className="text-sm space-y-1" aria-live="polite">
      <p className="text-[var(--text)]">
        Stato: <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${status.className}`}>{status.text}</span>
      </p>
      {message.error_reason && <p className="text-xs text-red-300">{message.error_reason}</p>}
      {!FINAL.has(message.status) && <p className="text-xs text-[var(--mute)]">Lo stato si aggiorna da solo: consegnato, letto o non consegnato.</p>}
    </div>
  )
}

export function TemplateSendBox({ connectionId, accessToken, target, templates: given, onSent }: Props) {
  const [loaded, setLoaded] = useState<StudioTemplate[] | null>(null)
  const [templateId, setTemplateId] = useState(() => onlyOne(given)?.id ?? '')
  const [values, setValues] = useState<Record<string, string>>(() => startValues(onlyOne(given), target))
  const [phone, setPhone] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmExcluded, setConfirmExcluded] = useState(false)
  const [sent, setSent] = useState<LogMessage | null>(null)
  const attemptKey = useRef<string | null>(null)

  useEffect(() => {
    if (given) return
    api<StudioList>(accessToken, `${templatesApi()}?connectionId=${encodeURIComponent(connectionId)}`)
      .then((data) => setLoaded(data.templates))
      .catch((e) => setError(errorText(e)))
  }, [accessToken, connectionId, given])

  const sendable = useMemo(() => (given ?? loaded ?? []).filter(isSendable), [given, loaded])
  const template = sendable.find((t) => t.id === templateId) ?? null
  const slots = useMemo(() => (template ? sendSlots(template.content) : []), [template])

  // Stato del messaggio inviato, finche' non e' consegnato, letto o fallito.
  const sentId = sent?.id ?? null
  const sentFinal = sent ? FINAL.has(sent.status) : true
  useEffect(() => {
    if (!sentId || sentFinal) return
    let times = 0
    const timer = window.setInterval(async () => {
      times++
      if (times > POLL_TIMES) return window.clearInterval(timer)
      const page = await api<MessagesPage>(accessToken, `/api/whatsapp-business/messages?connectionId=${encodeURIComponent(connectionId)}`).catch(() => null)
      const fresh = page?.messages.find((m) => m.id === sentId)
      if (fresh) setSent(fresh)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [accessToken, connectionId, sentId, sentFinal])

  function choose(id: string) {
    const next = sendable.find((t) => t.id === id)
    attemptKey.current = null
    setTemplateId(id)
    setError(null)
    setConfirmExcluded(false)
    setValues(startValues(next, target))
  }

  function edit(apply: () => void) {
    attemptKey.current = null
    setConfirmExcluded(false)
    apply()
  }

  const shown = Object.fromEntries(slots.map((s) => [s.name, effectiveValue(s, values[s.name] ?? '', target)]))
  const missing = slots.filter((s) => !shown[s.name])
  const mediaMissing = !!template && isMediaHeader(template.content.header) && !mediaFits(template.content.header, template.media_mime)
  const cost = template ? estimateCost(template.category, 1) : null
  const ready = !!template && missing.length === 0 && !mediaMissing && (target ? true : phone.trim() !== '')

  async function send(confirmed = false) {
    if (!template) return
    attemptKey.current ??= crypto.randomUUID()
    setSending(true)
    setError(null)
    try {
      const recipient = target ? { contactId: target.id } : { phone }
      const data = await api<{ message: LogMessage; replay: boolean }>(accessToken, '/api/whatsapp-business/messages', {
        method: 'POST',
        body: {
          connectionId,
          ...recipient,
          template: { id: template.id, variables: shown },
          idempotencyKey: attemptKey.current,
          test: !target,
          confirmExcluded: confirmed,
        },
      })
      attemptKey.current = null
      setConfirmExcluded(false)
      setSent(data.message)
      onSent?.()
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      if (code === 'confirm_excluded') {
        setConfirmExcluded(true)
        return
      }
      if (code === 'meta_rejected') attemptKey.current = null
      if (code === 'meta_rejected' || code === 'uncertain') onSent?.()
      setError(errorText(e))
    } finally {
      setSending(false)
    }
  }

  if (sendable.length === 0) {
    return (
      <p className="text-sm text-[var(--mute)]">
        {error ?? (given || loaded ? 'Nessun template approvato da inviare: creane uno nello studio e attendi l\'approvazione di Meta.' : 'Caricamento dei template…')}
        {' '}<Link href={studioPath(connectionId)} className="underline underline-offset-2 hover:text-[var(--text)]">Apri lo studio dei template</Link>
      </p>
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        <label className="block text-sm">
          <span className="text-[var(--mute)]">Template approvato</span>
          <select value={templateId} onChange={(e) => choose(e.target.value)} className={`${inputClass} mt-1`}>
            <option value="">Scegli un template</option>
            {sendable.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · {CATEGORY_LABELS[t.category ?? ''] ?? t.category} · {t.language}
              </option>
            ))}
          </select>
        </label>

        {!target && (
          <label className="block text-sm">
            <span className="text-[var(--mute)]">Numero che riceve la prova</span>
            <input
              value={phone}
              onChange={(e) => edit(() => setPhone(e.target.value))}
              placeholder="Con prefisso internazionale, es. +39 333 123 4567"
              inputMode="tel"
              autoComplete="tel"
              className={`${inputClass} mt-1`}
            />
          </label>
        )}

        {slots.map((slot) => (
          <label key={slot.name} className="block text-sm">
            <span className="text-[var(--mute)]">{slot.label}</span>
            <input
              value={values[slot.name] ?? ''}
              onChange={(e) => edit(() => setValues((v) => ({ ...v, [slot.name]: e.target.value })))}
              placeholder={slot.fallback ? `Se vuoto: ${slot.fallback}` : slot.example ? `Es. ${slot.example}` : 'Valore obbligatorio'}
              className={`${inputClass} mt-1`}
            />
            {!shown[slot.name] && <span className="block text-xs text-red-300 mt-1">Serve un valore: questo template non ha un valore di riserva.</span>}
          </label>
        ))}

        {mediaMissing && template && (
          <p className="text-sm text-red-300">
            Il template ha un file nell&apos;intestazione: caricalo nello studio prima di inviare.{' '}
            <Link href={studioPath(connectionId, template.id)} className="underline underline-offset-2">Apri il template</Link>
          </p>
        )}

        {template && (
          <p className="text-xs text-[var(--mute)]">
            {cost === null
              ? 'Categoria fuori listino: il costo lo indica Meta.'
              : <>Costo stimato: <span className="font-mono">{euro.format(cost)}</span> per un messaggio {CATEGORY_LABELS[template.category ?? '']} (listino di Meta per l&apos;Italia dal {formatDay(PRICE_LIST.validFrom)}). Lo addebita Meta sull&apos;account WhatsApp.</>}
          </p>
        )}

        {confirmExcluded ? (
          <div className="p-3 rounded-lg border border-[var(--amber)]/30 bg-[var(--amber)]/10 space-y-2" role="alert">
            <p className="text-sm text-[var(--text)]">
              {contactName(target ?? null)} è nella lista di esclusione. Si può scrivere solo per un messaggio di Utilità, per esempio su un servizio già richiesto. Confermi?
            </p>
            <div className="flex gap-2">
              <button type="button" className={primaryButton} disabled={sending} onClick={() => send(true)}>Conferma e invia</button>
              <button type="button" className={secondaryButton} onClick={() => setConfirmExcluded(false)}>Annulla</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => send()} disabled={!ready || sending} className={primaryButton}>
              {sending ? 'Invio…' : target ? 'Invia il template' : 'Invia la prova'}
            </button>
            {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
          </div>
        )}
        {sent && <Outcome message={sent} />}
      </div>

      {template && <TemplatePreview content={template.content} values={shown} fileName={template.media_name} />}
    </div>
  )
}
