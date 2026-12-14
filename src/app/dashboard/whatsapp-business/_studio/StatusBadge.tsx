import { STATUS_LABELS } from '@/app/lib/whatsappCloud/templateContent'

/** Stato di un template come etichetta: il colore accompagna sempre il testo, mai da solo. */

const GREEN = 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/30'
const AMBER = 'bg-[var(--amber)]/15 text-[var(--amber)] border-[var(--amber)]/30'
const RED = 'bg-red-500/15 text-red-300 border-red-500/30'
const MUTE = 'bg-[var(--surface-2)] text-[var(--mute)] border-[var(--line)]'

const TONE: Record<string, string> = {
  approved: GREEN,
  pending: AMBER,
  in_appeal: AMBER,
  paused: AMBER,
  rejected: RED,
  disabled: RED,
  limit_exceeded: RED,
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${TONE[status] ?? MUTE}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}

export function Tag({ children, tone = 'mute', title }: { children: React.ReactNode; tone?: 'mute' | 'red' | 'amber'; title?: string }) {
  const className = tone === 'red' ? RED : tone === 'amber' ? AMBER : MUTE
  return (
    <span title={title} className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs border whitespace-nowrap ${className}`}>
      {children}
    </span>
  )
}
