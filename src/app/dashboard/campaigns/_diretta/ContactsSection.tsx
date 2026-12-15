'use client'

import { formatDateTime } from '@/app/dashboard/whatsapp-business/format'
import { inputClass, Pager } from '@/app/dashboard/whatsapp-business/ui'
import { RECIPIENT_STATUS_LABELS } from '@/app/lib/whatsappCloud/campaignLabels'
import type { RecipientRow } from '@/app/lib/whatsappCloud/campaignRecipients'
import { ImportPanel } from './ImportPanel'
import { FINAL, label, n, Section, type Detail } from './shared'

/** Import da file, import fatti con il loro riepilogo, e l'esito di ogni contatto (AC2, AC3, AC31). */

const FILTERS: Array<[string, string]> = [
  ['', 'Tutti'],
  ...Object.entries(RECIPIENT_STATUS_LABELS),
  ['replied', 'Hanno risposto'],
  ['opted_out', 'Disiscritti'],
]

const STATUS_TONE: Record<string, string> = { failed: 'text-red-300', uncertain: 'text-yellow-200', excluded: 'text-[var(--mute)]', not_sent: 'text-[var(--mute)]', read: 'text-[#86EFAC]', delivered: 'text-[#86EFAC]' }

function lastDate(r: RecipientRow) {
  return r.read_at ?? r.delivered_at ?? r.failed_at ?? r.sent_at ?? r.last_attempt_at
}

function RecipientItem({ r }: { r: RecipientRow }) {
  const name = r.full_name || [r.first_name, r.last_name].filter(Boolean).join(' ')
  const reason = r.status === 'excluded' ? r.excluded_reason : r.error_reason
  return (
    <li className="py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4 text-sm">
      <div className="sm:w-56 min-w-0">
        <p className="font-mono text-[var(--text)]">{r.phone_e164}</p>
        {name && <p className="text-xs text-[var(--mute)] truncate">{name}</p>}
      </div>
      <div className="flex-1 min-w-0">
        <p className={STATUS_TONE[r.status] ?? 'text-[var(--text)]'}>
          {RECIPIENT_STATUS_LABELS[r.status] ?? r.status}
          {r.replied_at && <span className="ml-2 text-[var(--amber)]">· ha risposto</span>}
          {r.opted_out_at && <span className="ml-2 text-red-300">· disiscritto</span>}
          {r.status === 'queued' && r.retry_at && <span className="ml-2 text-xs text-[var(--mute)]">nuovo tentativo {formatDateTime(r.retry_at)}</span>}
        </p>
        {reason && <p className="text-xs text-[var(--mute)] break-words">{reason}{r.error_code ? ` (codice ${r.error_code})` : ''}</p>}
      </div>
      <p className="font-mono text-xs text-[var(--mute)] sm:text-right whitespace-nowrap">{formatDateTime(lastDate(r))}</p>
    </li>
  )
}

type Props = {
  detail: Detail
  accessToken: string
  filter: string
  onFilter: (filter: string) => void
  onPage: (page: number) => void
  onImported: () => void
}

export function ContactsSection({ detail, accessToken, filter, onFilter, onPage, onImported }: Props) {
  const c = detail.campaign
  const { rows, total, page, pageSize } = detail.recipients
  return (
    <Section title="Contatti" hint={`${n(detail.stats.total)} contatti nella campagna. Ogni numero riceve il messaggio una sola volta.`}>
      {!FINAL.includes(c.status) && <ImportPanel accessToken={accessToken} campaignId={c.id} consentText={detail.consentText} onImported={onImported} />}

      {detail.imports.length > 0 && (
        <div className="space-y-1">
          <p className={label}>Import</p>
          <ul className="divide-y divide-[var(--line-soft)] text-sm">
            {detail.imports.map((i) => (
              <li key={i.id as string} className="py-1.5 flex flex-wrap justify-between gap-x-4 gap-y-0.5">
                <span className="text-[var(--text)]">{i.source === 'ghl' ? 'Spostati dalla campagna GHL' : (i.file_name as string | null) ?? 'File'}</span>
                <span className="text-xs text-[var(--mute)]">
                  {formatDateTime(i.created_at as string)} · importati <span className="font-mono">{n(i.imported as number)}</span>
                  {' '}· scartati <span className="font-mono">{n((i.invalid as number) + (i.excluded as number) + (i.duplicates_in_file as number))}</span>
                  {' '}· già presenti <span className="font-mono">{n(i.already_present as number)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-64">
            <label className={label} htmlFor="recipient-filter">Esito</label>
            <select id="recipient-filter" className={inputClass} value={filter} onChange={(e) => onFilter(e.target.value)}>
              {FILTERS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </div>
          <p className="text-sm text-[var(--mute)]"><span className="font-mono">{n(total)}</span> contatti</p>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-[var(--mute)]">{detail.stats.total === 0 ? 'Nessun contatto: importa un file.' : 'Nessun contatto con questo esito.'}</p>
        ) : (
          <ul className="divide-y divide-[var(--line-soft)]">{rows.map((r) => <RecipientItem key={r.id} r={r} />)}</ul>
        )}
        <Pager page={page} total={total} size={pageSize} onPage={onPage} />
      </div>
    </Section>
  )
}
