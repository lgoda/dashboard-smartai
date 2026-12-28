'use client'

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { attachReactions } from '@/app/lib/whatsappCloud/conversationRules'
import type { Contact } from '../types'
import { secondaryButton } from '../ui'
import { contactLabel, dayLabel, romeDay } from './chatLabels'
import { Composer } from './Composer'
import { ContactPanel } from './ContactPanel'
import type { ChatMessage } from './inboxTypes'
import { MessageBubble } from './MessageBubble'
import type { OpenChat } from './useInbox'

/** Una conversazione: intestazione, messaggi in ordine di tempo con i giorni, risposta, scheda del contatto. */

type Props = {
  connection: ConnectionView
  accessToken: string
  chat: OpenChat
  freeForm: { sent: number; free: number } | null
  onBack: () => void
  onLoadOlder: () => Promise<void>
  onSent: (message: ChatMessage) => void
  onMarkUnread: () => void
  onContact: (contact: Contact) => void
  onExcluded: () => void
  onDelete: () => Promise<void>
}

/** Vicino al fondo: un messaggio nuovo porta giu' la vista; se si stanno leggendo i vecchi, la vista resta ferma. */
const NEAR_BOTTOM_PX = 120

export function ConversationView({ connection, accessToken, chat, freeForm, onBack, onLoadOlder, onSent, onMarkUnread, onContact, onExcluded, onDelete }: Props) {
  const [showContact, setShowContact] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const keepFrom = useRef<number | null>(null)

  const { shown, reactions } = useMemo(() => attachReactions(chat.messages), [chat.messages])
  const byWamid = useMemo(() => new Map(chat.messages.filter((m) => m.wamid).map((m) => [m.wamid as string, m])), [chat.messages])

  // Apertura di un'altra conversazione: in fondo.
  useEffect(() => {
    nearBottom.current = true
    setShowContact(false)
  }, [chat.contactId])

  useLayoutEffect(() => {
    const node = scroller.current
    if (!node) return
    if (keepFrom.current !== null) {
      node.scrollTop = node.scrollHeight - keepFrom.current
      keepFrom.current = null
    } else if (nearBottom.current) {
      node.scrollTop = node.scrollHeight
    }
  }, [shown.length, pending, chat.contactId])

  async function older() {
    const node = scroller.current
    if (node) keepFrom.current = node.scrollHeight - node.scrollTop
    setLoadingOlder(true)
    await onLoadOlder()
    setLoadingOlder(false)
  }

  const name = contactLabel(chat.contact)
  const receivingOff = connection.receiving !== 'active'

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="px-4 py-3 border-b border-[var(--line)] flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={onBack} className={`${secondaryButton} lg:hidden whitespace-nowrap`} aria-label="Torna all'elenco">Elenco</button>
        <div className="flex-1 min-w-40">
          <h2 className="font-display text-base font-semibold text-[var(--text)] truncate">{name}</h2>
          <p className="font-mono text-xs text-[var(--mute)] truncate">
            {chat.contact.phone_e164 ?? chat.contact.wa_user_id}
            {chat.excluded && <span className="ml-2 font-sans text-red-300">Disiscritto</span>}
          </p>
        </div>
        <div className="flex gap-2 max-sm:basis-full max-sm:justify-end">
          <button type="button" onClick={onMarkUnread} className={`${secondaryButton} whitespace-nowrap`}>Segna non letta</button>
          <button type="button" onClick={() => setShowContact((v) => !v)} aria-expanded={showContact} className={`${secondaryButton} whitespace-nowrap`}>
            {showContact ? 'Chiudi scheda' : 'Scheda contatto'}
          </button>
        </div>
      </header>

      {receivingOff && (
        <p className="px-4 py-2 text-xs bg-yellow-500/10 border-b border-yellow-500/30 text-yellow-300">
          La ricezione dei messaggi non è attiva su questo numero: i messaggi nuovi non arrivano nella dashboard. Attivala da WhatsApp Business.
        </p>
      )}

      <div className="relative flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col">
          <div
            ref={scroller}
            className="flex-1 min-h-0 overflow-y-auto px-4 py-3"
            onScroll={(e) => {
              const node = e.currentTarget
              nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < NEAR_BOTTOM_PX
            }}
          >
            {chat.nextBefore && (
              <div className="text-center mb-3">
                <button type="button" onClick={older} disabled={loadingOlder} className={secondaryButton}>
                  {loadingOlder ? 'Caricamento…' : 'Messaggi precedenti'}
                </button>
              </div>
            )}
            {shown.length === 0 && !pending ? (
              <p className="text-sm text-[var(--mute)] text-center py-8">Nessun messaggio: per iniziare serve un template approvato.</p>
            ) : (
              <ol className="space-y-2" aria-label={`Messaggi con ${name}`}>
                {shown.map((m, i) => {
                  const newDay = i === 0 || romeDay(shown[i - 1].occurred_at) !== romeDay(m.occurred_at)
                  const historyStart = m.is_history && (i === 0 || !shown[i - 1].is_history)
                  return (
                    <Fragment key={m.id}>
                      {newDay && (
                        <li className="text-center py-1" aria-hidden="true">
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--surface-2)] text-[var(--mute)]">{dayLabel(m.occurred_at)}</span>
                        </li>
                      )}
                      {historyStart && <li className="text-center text-[11px] text-[var(--mute)]">Cronologia importata al collegamento del numero</li>}
                      <MessageBubble m={m} reactions={m.wamid ? reactions[m.wamid] ?? [] : []} byWamid={byWamid} accessToken={accessToken} />
                    </Fragment>
                  )
                })}
                {pending && (
                  <li className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[70%] rounded-2xl px-3 py-2 border border-[var(--amber)]/25 bg-[var(--amber)]/5 text-sm text-[var(--mute)] whitespace-pre-wrap break-words">
                      {pending}
                      <p className="mt-1 text-right text-[11px]">In invio…</p>
                    </div>
                  </li>
                )}
              </ol>
            )}
          </div>
          <Composer
            connection={connection}
            accessToken={accessToken}
            contact={chat.contact}
            lastInboundAt={chat.conversation?.last_inbound_at ?? null}
            freeForm={freeForm}
            onSent={(message) => {
              nearBottom.current = true
              onSent(message)
            }}
            onPending={setPending}
          />
        </div>
        {showContact && (
          <aside className="w-full sm:w-80 shrink-0 border-l border-[var(--line)] overflow-y-auto bg-[var(--surface)] absolute inset-0 sm:static z-10" aria-label="Scheda del contatto">
            <div className="flex justify-end p-2 sm:hidden">
              <button type="button" onClick={() => setShowContact(false)} className={secondaryButton}>Chiudi</button>
            </div>
            <ContactPanel
              contact={chat.contact}
              excluded={chat.excluded}
              campaigns={chat.campaigns}
              accessToken={accessToken}
              onContact={onContact}
              onExcluded={onExcluded}
              onDelete={onDelete}
            />
          </aside>
        )}
      </div>
    </div>
  )
}
