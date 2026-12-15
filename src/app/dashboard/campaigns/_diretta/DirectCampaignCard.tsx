/** Scheda della campagna diretta nell'elenco delle campagne, accanto a quelle tramite CRM. */

import Link from 'next/link'
import { Trash2 } from '@/app/components/icons'
import type { CampaignRow, CampaignStats } from '@/app/lib/whatsappCloud/campaigns'
import { CampaignStatusBadge, DirectBadge, n } from './shared'

type Props = {
  campaign: CampaignRow
  stats: CampaignStats
  number: string
  deleting: boolean
  onDelete: () => void
}

const count = (stats: CampaignStats, statuses: string[]) => statuses.reduce((sum, s) => sum + (stats.by_status[s] ?? 0), 0)

export function DirectCampaignCard({ campaign: c, stats, number, deleting, onDelete }: Props) {
  const queued = count(stats, ['queued', 'sending'])
  const sent = count(stats, ['sent', 'delivered', 'read'])
  return (
    <div className="bg-[var(--surface)] rounded-xl border border-[var(--line)] hover:border-[#F59E0B]/30 transition-colors flex flex-col">
      <Link href={`/dashboard/campaigns/diretta/${c.id}`} className="flex-1 p-5 block">
        <div className="flex items-start justify-between gap-2 mb-3">
          <h3 className="font-semibold text-white text-lg leading-tight break-words min-w-0">{c.name}</h3>
          <CampaignStatusBadge status={c.status} />
        </div>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <DirectBadge />
          <span className="text-xs text-[var(--mute)] font-mono">{number}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[var(--line)]">
          <div><p className="text-xs text-gray-500">In coda</p><p className="font-mono text-white font-semibold tabular-nums">{n(queued)}</p></div>
          <div><p className="text-xs text-gray-500">Inviati</p><p className="font-mono text-white font-semibold tabular-nums">{n(sent)}</p></div>
          <div><p className="text-xs text-gray-500">Orario</p><p className="font-mono text-white text-sm tabular-nums">{c.window_start.slice(0, 5)}-{c.window_end.slice(0, 5)}</p></div>
          <div><p className="text-xs text-gray-500">Limite/giorno</p><p className="font-mono text-white text-sm tabular-nums">{n(c.daily_limit)}</p></div>
        </div>
      </Link>
      <div className="px-5 pb-4">
        <button onClick={onDelete} disabled={deleting}
          className="w-full py-1.5 flex items-center justify-center gap-1.5 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors disabled:opacity-40">
          {deleting ? 'Eliminazione...' : <><Trash2 className="w-3.5 h-3.5" /> Elimina campagna</>}
        </button>
      </div>
    </div>
  )
}
