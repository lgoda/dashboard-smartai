/** Etichette italiane del registro attivita'. */

import type { LogMessage, MediaInfo, MediaStatus, MessageStatus } from './types'

const ORIGIN: Record<LogMessage['origin'], string> = {
  contact: 'Dal contatto',
  phone: 'Dal telefono',
  dashboard: 'Dalla dashboard',
  system: 'Sistema',
  test: 'Prova',
  campaign: 'Campagna',
  ai: 'Assistente IA',
}

export function originLabel(m: LogMessage) {
  if (m.is_history) return 'Cronologia'
  if (m.direction === 'in') return 'Dal contatto'
  return ORIGIN[m.origin] ?? 'Inviato'
}

export const STATUS: Record<MessageStatus, { text: string; className: string }> = {
  received: { text: 'Ricevuto', className: 'text-[var(--mute)] border-[var(--line)]' },
  sending: { text: 'In invio', className: 'text-[var(--mute)] border-[var(--line)]' },
  accepted: { text: 'Accettato', className: 'text-[var(--mute)] border-[var(--line)]' },
  sent: { text: 'Inviato', className: 'text-[var(--text)] border-[var(--line)]' },
  delivered: { text: 'Consegnato', className: 'text-[var(--text)] border-[var(--line)]' },
  read: { text: 'Letto', className: 'text-[var(--text)] border-[var(--mute-2)]' },
  played: { text: 'Ascoltato', className: 'text-[var(--text)] border-[var(--mute-2)]' },
  failed: { text: 'Non consegnato', className: 'text-red-300 border-red-500/30 bg-red-500/15' },
  uncertain: { text: 'Esito incerto', className: 'text-yellow-300 border-yellow-500/30 bg-yellow-500/10' },
}

const TYPE: Record<string, string> = {
  text: 'Testo',
  image: 'Immagine',
  audio: 'Audio',
  video: 'Video',
  document: 'Documento',
  sticker: 'Adesivo',
  button: 'Risposta a un pulsante',
  interactive: 'Risposta interattiva',
  reaction: 'Reazione',
  location: 'Posizione',
  contacts: 'Contatti condivisi',
  unsupported: 'Messaggio non supportato da WhatsApp',
  media_placeholder: 'File non importato',
  template: 'Template',
}

export const typeLabel = (type: string) => TYPE[type] ?? 'Messaggio'

export const MEDIA_STATUS: Record<MediaStatus, string> = {
  pending: 'File in scaricamento',
  stored: 'File disponibile',
  too_large: 'File oltre 16 MB: non conservato',
  failed: 'Scaricamento del file non riuscito',
  expired: 'File scaduto su WhatsApp: non più scaricabile',
  not_downloaded: 'File non scaricato',
}

/** La relazione uno-a-uno puo' arrivare come oggetto o come elenco. */
export const mediaOf = (m: LogMessage): MediaInfo | null => (Array.isArray(m.media) ? m.media[0] ?? null : m.media)
