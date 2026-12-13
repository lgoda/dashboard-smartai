import type { ReactNode } from 'react'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import { formatDateTime, formatSince } from './format'

/** Stato di un numero in breve: ricezione, invio, qualita', limite, controlli. */

const CAN_SEND: Record<string, string> = {
  AVAILABLE: 'Disponibile',
  LIMITED: 'Limitato da Meta',
  BLOCKED: 'Bloccato da Meta',
}

const QUALITY: Record<string, string> = { GREEN: 'Alta', YELLOW: 'Media', RED: 'Bassa' }

const HISTORY: Record<string, string> = {
  requested: 'Richiesta, in arrivo',
  refused: 'Non condivisa dal titolare',
  expired: 'Non più disponibile (oltre 24 ore dal collegamento)',
  failed: 'Richiesta non riuscita',
  completed: 'Importata',
}

function limitLabel(limit: string | null) {
  if (!limit) return 'Non ancora rilevato'
  if (limit === 'TIER_UNLIMITED') return 'Illimitato'
  const match = /^TIER_(\d+)(K?)$/.exec(limit)
  if (!match) return limit
  const contacts = Number(match[1]) * (match[2] ? 1000 : 1)
  return `${contacts.toLocaleString('it-IT')} contatti al giorno`
}

function Receiving({ c }: { c: ConnectionView }) {
  if (c.receiving === 'active') {
    return <span className="inline-flex items-center gap-2"><span className="live-dot" />Attiva</span>
  }
  if (c.receiving === 'inactive') {
    return (
      <span className="text-red-300">
        Non attiva{c.receivingSince ? ` dalle ${formatSince(c.receivingSince)}` : ''}
        {c.receivingError && <span className="block text-xs mt-0.5">{c.receivingError}</span>}
      </span>
    )
  }
  return <span className="text-[var(--mute)]">Spenta: in attesa di attivazione</span>
}

function Sending({ c }: { c: ConnectionView }) {
  if (c.sendingDisabledAt) return <span className="text-red-300">Invii disattivati dall&apos;amministratore</span>
  if (!c.canSend) return <span className="text-[var(--mute)]">Non ancora verificata</span>
  return <span className={c.canSend === 'AVAILABLE' ? '' : 'text-red-300'}>{CAN_SEND[c.canSend] ?? c.canSend}</span>
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-[var(--mute)]">{label}</dt>
      <dd className="text-sm text-[var(--text)] mt-0.5">{children}</dd>
    </div>
  )
}

export function ConnectionStatus({ c }: { c: ConnectionView }) {
  const quality = c.qualityRating ? QUALITY[c.qualityRating] : undefined
  return (
    <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 pt-3 border-t border-[var(--line-soft)]">
      <Item label="Ricezione eventi"><Receiving c={c} /></Item>
      <Item label="Ultimo evento"><span className="font-mono">{c.lastEventAt ? formatDateTime(c.lastEventAt) : 'Nessuno'}</span></Item>
      <Item label="Possibilità di inviare"><Sending c={c} /></Item>
      <Item label="Qualità">
        <span className={c.qualityRating === 'RED' ? 'text-red-300' : quality ? '' : 'text-[var(--mute)]'}>{quality ?? 'Non disponibile'}</span>
      </Item>
      <Item label="Limite di messaggistica">{limitLabel(c.messagingLimit)}</Item>
      <Item label="Ultimo controllo"><span className="font-mono">{formatDateTime(c.healthCheckedAt)}</span></Item>
      <Item label="Cronologia">{c.historyStatus ? HISTORY[c.historyStatus] ?? c.historyStatus : 'Non richiesta'}</Item>
    </dl>
  )
}
