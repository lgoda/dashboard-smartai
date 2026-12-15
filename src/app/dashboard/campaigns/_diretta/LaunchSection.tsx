'use client'

import { useState } from 'react'
import { formatDateTime, formatDay } from '@/app/dashboard/whatsapp-business/format'
import { dangerButton, ErrorBox, inputClass, primaryButton, secondaryButton } from '@/app/dashboard/whatsapp-business/ui'
import type { ReadinessItem } from '@/app/lib/whatsappCloud/campaignReadiness'
import { label, n, Notice, Section, type Detail } from './shared'

/**
 * Controllo di prontezza, stima di costo e fine, conferma degli avvisi, e i comandi di stato (AC6-AC9, AC16-AC18).
 * Il server rifà il controllo a ogni lancio: qui si mostra soltanto.
 */

export type Action = (action: 'launch' | 'resume' | 'pause' | 'delete' | 'reopen', extra?: Record<string, unknown>) => Promise<string | null>

const LEVEL: Record<ReadinessItem['level'], { mark: string; cls: string; text: string }> = {
  ok: { mark: '✓', cls: 'text-[#86EFAC]', text: 'a posto' },
  warning: { mark: '!', cls: 'text-yellow-200', text: 'avviso' },
  blocking: { mark: '✕', cls: 'text-red-300', text: 'bloccante' },
}

function Item({ item, needsConfirm, confirmed, onConfirm }: { item: ReadinessItem; needsConfirm: boolean; confirmed: boolean; onConfirm: (on: boolean) => void }) {
  const level = LEVEL[item.level]
  return (
    <li className="py-2 flex gap-3 text-sm">
      <span className={`font-mono w-4 shrink-0 ${level.cls}`} aria-label={level.text}>{level.mark}</span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-[var(--text)]">{item.label}</p>
        <p className="text-[var(--mute)] break-words">{item.message}</p>
        {item.fix && item.level !== 'ok' && <p className="text-[var(--mute)] break-words">{item.fix}</p>}
        {needsConfirm && (
          <label className="flex items-center gap-2 text-yellow-200 pt-1">
            <input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} />
            Ho letto l&apos;avviso e voglio procedere
          </label>
        )}
      </div>
    </li>
  )
}

export function LaunchSection({ detail, onAction }: { detail: Detail; onAction: Action }) {
  const c = detail.campaign
  const r = detail.readiness
  const [confirmed, setConfirmed] = useState<string[]>([])
  const [endAt, setEndAt] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const launchable = ['draft', 'paused', 'auto_paused'].includes(c.status)
  const allConfirmed = r.warnings.every((key) => confirmed.includes(key))
  const queued = detail.stats.by_status.queued ?? 0
  const startsLater = c.status === 'draft' && c.start_at !== null && new Date(c.start_at) > new Date()
  const launchLabel = c.status === 'draft' ? (startsLater ? 'Programma la partenza' : 'Lancia la campagna') : 'Riprendi la campagna'

  async function run(action: Parameters<Action>[0], extra?: Record<string, unknown>, question?: string) {
    if (question && !window.confirm(question)) return
    setBusy(action)
    setError(await onAction(action, extra))
    setBusy(null)
  }

  const cost = r.estimatedCost !== null ? `circa ${r.estimatedCost.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}` : 'non stimabile'

  return (
    <Section title="Lancio" hint="Prima di ogni lancio o ripresa la dashboard ricontrolla tutto.">
      <ul className="divide-y divide-[var(--line-soft)]">
        {r.items.map((item) => (
          <Item key={item.key} item={item} needsConfirm={launchable && r.warnings.includes(item.key)} confirmed={confirmed.includes(item.key)}
            onConfirm={(on) => setConfirmed((prev) => (on ? [...prev, item.key] : prev.filter((k) => k !== item.key)))} />
        ))}
      </ul>

      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg border border-[var(--line)] p-3">
          <dt className="text-[var(--mute)]">Da inviare</dt>
          <dd className="font-mono text-lg text-[var(--text)]">{n(queued)}</dd>
        </div>
        <div className="rounded-lg border border-[var(--line)] p-3">
          <dt className="text-[var(--mute)]">Costo stimato a Meta</dt>
          <dd className="font-mono text-lg text-[var(--text)]">{cost}</dd>
          <dd className="text-xs text-[var(--mute)]">Listino Meta in vigore dal {formatDay(r.priceListDate)}. Lo addebita Meta sull&apos;account WhatsApp.</dd>
        </div>
        <div className="rounded-lg border border-[var(--line)] p-3">
          <dt className="text-[var(--mute)]">Fine stimata</dt>
          <dd className="font-mono text-lg text-[var(--text)]">{r.estimatedEnd ? formatDateTime(r.estimatedEnd) : '—'}</dd>
          <dd className="text-xs text-[var(--mute)]">Al massimo {n(r.dailyCapacity)} messaggi al giorno.</dd>
        </div>
      </dl>

      {launchable && r.blocking && <Notice tone="bad">Correggi le voci bloccanti per lanciare.</Notice>}
      <ErrorBox text={error} />

      <div className="flex flex-wrap gap-2">
        {launchable && (
          <button type="button" className={primaryButton} disabled={busy !== null || r.blocking || !allConfirmed}
            onClick={() => run(c.status === 'draft' ? 'launch' : 'resume', { confirmed }, `${launchLabel}? Partiranno fino a ${n(queued)} messaggi WhatsApp a pagamento verso contatti reali.`)}>
            {busy === 'launch' || busy === 'resume' ? 'Attendere…' : launchLabel}
          </button>
        )}
        {(c.status === 'active' || c.status === 'scheduled') && (
          <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => run('pause')}>
            {busy === 'pause' ? 'Attendere…' : 'Metti in pausa'}
          </button>
        )}
        <button type="button" className={dangerButton} disabled={busy !== null}
          onClick={() => run('delete', undefined, `Eliminare la campagna «${c.name}»? I contatti ancora in coda non verranno inviati. Esiti e registro restano.`)}>
          {busy === 'delete' ? 'Attendere…' : 'Elimina'}
        </button>
      </div>

      {c.status === 'expired' && (
        <div className="space-y-2 rounded-lg border border-[var(--line)] p-3">
          <p className="text-sm text-[var(--text)]">La campagna è scaduta. Per inviare ai contatti rimasti scegli una nuova data di fine: la campagna torna in pausa.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className={label} htmlFor="reopen-end">Nuova fine</label>
              <input id="reopen-end" type="datetime-local" className={`${inputClass} [color-scheme:dark]`} value={endAt} onChange={(e) => setEndAt(e.target.value)} />
            </div>
            <button type="button" className={secondaryButton} disabled={!endAt || busy !== null} onClick={() => run('reopen', { endAt: new Date(endAt).toISOString() })}>
              {busy === 'reopen' ? 'Attendere…' : 'Riapri'}
            </button>
          </div>
        </div>
      )}
    </Section>
  )
}
