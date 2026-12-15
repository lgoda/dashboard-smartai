/** Pezzi comuni della pagina della campagna diretta: il dettaglio come arriva dalla rotta, sezioni e segni di stato. */

import type { ReactNode } from 'react'
import { CAMPAIGN_STATUS_LABELS } from '@/app/lib/whatsappCloud/campaignLabels'
import type { campaignDetail } from '@/app/lib/whatsappCloud/campaignViews'

export type Detail = Awaited<ReturnType<typeof campaignDetail>>
export type TemplateOption = Detail['templates'][number]
export type Patch = (body: Record<string, unknown>) => Promise<string | null>

/** Stati in cui messaggio e variabili si possono cambiare. */
export const MESSAGE_EDITABLE = ['draft', 'paused', 'auto_paused']
export const FINAL = ['completed', 'expired', 'deleted']

const STATUS_CLASS: Record<string, string> = {
  draft: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
  scheduled: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  active: 'bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/30',
  paused: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  auto_paused: 'bg-red-500/20 text-red-300 border-red-500/30',
  completed: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  expired: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
}

export function CampaignStatusBadge({ status }: { status: string }) {
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${STATUS_CLASS[status] ?? STATUS_CLASS.draft}`}>
      {CAMPAIGN_STATUS_LABELS[status] ?? status}
    </span>
  )
}

export function DirectBadge() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border text-[#25D366] border-[#25D366]/40 bg-[#25D366]/10 whitespace-nowrap">
      WhatsApp diretto
    </span>
  )
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="bg-[var(--surface)] rounded-xl border border-[var(--line)] p-4 sm:p-5 space-y-4 min-w-0">
      <div>
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">{title}</h2>
        {hint && <p className="text-sm text-[var(--mute)] mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export function Notice({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'info'; children: ReactNode }) {
  const cls = {
    ok: 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#86EFAC]',
    warn: 'bg-yellow-500/10 border-yellow-500/30 text-yellow-200',
    bad: 'bg-red-500/10 border-red-500/30 text-red-200',
    info: 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--text)]',
  }[tone]
  return <div className={`p-3 rounded-lg border text-sm ${cls}`}>{children}</div>
}

export const label = 'block text-sm font-medium text-[var(--mute)] mb-1'
export const n = (value: number) => value.toLocaleString('it-IT')
