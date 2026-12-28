import Link from 'next/link'
import { mapsUrl } from '@/app/lib/whatsappCloud/conversationRules'
import { STATUS, typeLabel } from '../messageLabels'
import { formatTime, mediaOf, senderLabel } from './chatLabels'
import type { ChatMessage } from './inboxTypes'
import { MediaView } from './MediaView'

/** Un messaggio della conversazione: chi l'ha scritto, contenuto, file, citazione, reazioni, ora e stato. */

const MEDIA_KINDS = ['image', 'sticker', 'audio', 'video', 'document'] as const
type MediaKind = (typeof MEDIA_KINDS)[number]
const isMediaKind = (type: string): type is MediaKind => (MEDIA_KINDS as readonly string[]).includes(type)

/** Per un esito incerto il motivo del server non dice cosa fare: lo si aggiunge qui. */
const failureHint = (m: ChatMessage) => (m.status === 'uncertain' ? 'Controlla sul telefono se è arrivato prima di riscriverlo.' : null)

function Quote({ m, byWamid }: { m: ChatMessage; byWamid: Map<string, ChatMessage> }) {
  const quotedId = m.details?.context?.id
  if (!quotedId) return null
  const quoted = byWamid.get(quotedId)
  const text = quoted ? quoted.body || typeLabel(quoted.type) : 'Risposta a un messaggio precedente'
  return <p className="mb-1.5 pl-2 border-l-2 border-[var(--amber)]/60 text-xs text-[var(--mute)] line-clamp-2">{text}</p>
}

function Body({ m, accessToken }: { m: ChatMessage; accessToken: string }) {
  if (m.deleted_at) return <p className="text-sm italic text-[var(--mute)]">Messaggio eliminato</p>
  const media = mediaOf(m)
  const text = m.body ? <p className="text-sm whitespace-pre-wrap break-words text-[var(--text)]">{m.body}</p> : null
  if (isMediaKind(m.type)) {
    return (
      <div className="space-y-1.5">
        {media ? <MediaView media={media} kind={m.type} accessToken={accessToken} /> : <p className="text-xs text-[var(--mute)] italic">{typeLabel(m.type)}: file non disponibile</p>}
        {m.type === 'document' && (m.details?.fileName || media?.file_name) && <p className="text-xs text-[var(--mute)] truncate">{m.details?.fileName || media?.file_name}</p>}
        {text}
      </div>
    )
  }
  if (m.type === 'location') {
    const url = mapsUrl(m.details?.latitude, m.details?.longitude)
    return (
      <div className="text-sm space-y-0.5">
        <p className="text-[var(--text)]">Posizione condivisa{m.body ? `: ${m.body}` : ''}</p>
        {url && <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-2 text-[var(--amber)]">Apri sulla mappa</a>}
      </div>
    )
  }
  if (m.type === 'button' || m.type === 'interactive') return <p className="text-sm text-[var(--text)]">Ha scelto <span className="font-medium">«{m.body ?? 'pulsante'}»</span></p>
  if (m.type === 'contacts') return <p className="text-sm text-[var(--text)]">Contatti condivisi{m.body ? `: ${m.body}` : ''}</p>
  if (m.type === 'reaction') return <p className="text-sm text-[var(--text)]">Reazione {m.body ?? ''} a un messaggio non mostrato</p>
  if (m.type === 'unsupported') return <p className="text-sm italic text-[var(--mute)]">Tipo di messaggio non supportato: lo apra sul telefono.</p>
  if (m.type === 'media_placeholder') return <p className="text-sm italic text-[var(--mute)]">File della cronologia non importato.</p>
  if (m.type === 'template') {
    return (
      <div className="space-y-1">
        <p className="text-[11px] uppercase tracking-wide text-[var(--mute)]">Template{m.details?.template?.name ? ` «${m.details.template.name}»` : ''}</p>
        {text}
      </div>
    )
  }
  return text ?? <p className="text-sm italic text-[var(--mute)]">Messaggio senza testo</p>
}

type Props = { m: ChatMessage; reactions: string[]; byWamid: Map<string, ChatMessage>; accessToken: string }

export function MessageBubble({ m, reactions, byWamid, accessToken }: Props) {
  const out = m.direction === 'out'
  const sender = senderLabel(m)
  const status = out ? STATUS[m.status] : null
  const failed = m.status === 'failed' || m.status === 'uncertain'
  return (
    <li className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] sm:max-w-[70%] space-y-1 ${out ? 'items-end text-right' : 'items-start'} flex flex-col`}>
        {sender && (
          <p className="text-[11px] text-[var(--mute)]">
            {sender}
            {m.origin === 'campaign' && m.campaign && (
              <>
                {' '}
                <Link href={`/dashboard/campaigns/diretta/${m.campaign.id}`} className="underline underline-offset-2 hover:text-[var(--text)]">«{m.campaign.name}»</Link>
              </>
            )}
          </p>
        )}
        <div
          className={`rounded-2xl px-3 py-2 text-left border ${
            failed ? 'border-red-500/40 bg-red-500/10' : out ? 'border-[var(--amber)]/25 bg-[var(--amber)]/10' : 'border-[var(--line)] bg-[var(--surface-2)]'
          } ${m.is_history ? 'opacity-80' : ''}`}
        >
          <Quote m={m} byWamid={byWamid} />
          <Body m={m} accessToken={accessToken} />
          <p className="mt-1 flex items-center justify-end gap-2 text-[11px] text-[var(--mute)]">
            {m.edited_at && !m.deleted_at && <span>modificato</span>}
            <span className="font-mono">{formatTime(m.occurred_at)}</span>
            {status && <span className={failed ? 'text-red-300' : m.status === 'read' || m.status === 'played' ? 'text-sky-300' : ''}>{status.text}</span>}
          </p>
        </div>
        {reactions.length > 0 && <p className="text-sm -mt-2 px-1" aria-label={`Reazioni: ${reactions.join(' ')}`}>{reactions.join(' ')}</p>}
        {failed && (
          <p className="text-xs text-red-300 max-w-full" role="status">
            {m.error_reason ?? 'Messaggio non consegnato.'} {failureHint(m)}
          </p>
        )}
      </div>
    </li>
  )
}
