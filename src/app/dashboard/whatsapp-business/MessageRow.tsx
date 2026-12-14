import { CATEGORY_LABELS } from '@/app/lib/whatsappCloud/templateContent'
import { contactName, formatDateTime } from './format'
import { MediaButton } from './MediaButton'
import { mediaOf, originLabel, STATUS, typeLabel } from './messageLabels'
import type { ContactRef, LogMessage } from './types'

/** Una riga del registro attivita': ora, provenienza, contatto, contenuto, stato. */

function StatusChip({ m }: { m: LogMessage }) {
  const status = STATUS[m.status] ?? STATUS.received
  return (
    <div className="text-right">
      <span className={`inline-block px-2 py-0.5 rounded-full text-xs border whitespace-nowrap ${status.className}`}>{status.text}</span>
      {(m.status === 'failed' || m.status === 'uncertain') && m.error_reason && (
        <p className="text-xs text-[var(--mute)] mt-1 max-w-64">{m.error_reason}</p>
      )}
    </div>
  )
}

/** "Template «nome» · Marketing": quale template e' partito e con che categoria (AC36). */
function templateLabel(m: LogMessage) {
  const name = m.details?.template?.name
  const category = m.template_category ? CATEGORY_LABELS[m.template_category] ?? m.template_category : null
  return [`${typeLabel(m.type)}${name ? ` «${name}»` : ''}`, category].filter(Boolean).join(' · ')
}

function Content({ m }: { m: LogMessage }) {
  const typed = m.type !== 'text'
  return (
    <p className={`text-sm whitespace-pre-wrap break-words ${m.deleted_at ? 'text-[var(--mute)] line-through' : 'text-[var(--text)]'}`}>
      {typed && <span className="text-xs text-[var(--mute)] mr-2">[{m.type === 'template' ? templateLabel(m) : typeLabel(m.type)}]</span>}
      {m.body || (!typed && <span className="text-[var(--mute)]">Messaggio senza testo</span>)}
    </p>
  )
}

export function MessageRow({ m, accessToken, onReply }: { m: LogMessage; accessToken: string; onReply: (contact: ContactRef) => void }) {
  const media = mediaOf(m)
  const contact = m.contact
  return (
    <li className="px-4 py-3 flex gap-4 items-start">
      <div className="w-36 shrink-0">
        <p className="font-mono text-xs text-[var(--mute)]">{formatDateTime(m.occurred_at)}</p>
        <p className={`text-xs mt-0.5 ${m.direction === 'in' ? 'text-[var(--text)]' : 'text-[var(--mute)]'}`}>{originLabel(m)}</p>
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-xs text-[var(--mute)]">
          {m.direction === 'in' ? 'Da ' : 'A '}
          <span className="text-[var(--text)]">{contactName(contact)}</span>
          {contact?.phone_e164 && contactName(contact) !== contact.phone_e164 && <span className="font-mono ml-2">{contact.phone_e164}</span>}
        </p>
        <Content m={m} />
        {media && <MediaButton media={media} accessToken={accessToken} />}
        {(m.edited_at || m.deleted_at) && (
          <p className="text-xs text-[var(--mute)]">
            {m.deleted_at ? `Eliminato il ${formatDateTime(m.deleted_at)}` : `Modificato il ${formatDateTime(m.edited_at)}`}
          </p>
        )}
      </div>
      <div className="shrink-0 flex flex-col items-end gap-2">
        <StatusChip m={m} />
        {m.direction === 'in' && contact && (
          <button type="button" onClick={() => onReply(contact)} className="text-xs text-[var(--mute)] hover:text-[var(--text)] underline underline-offset-2">
            Rispondi
          </button>
        )}
      </div>
    </li>
  )
}
