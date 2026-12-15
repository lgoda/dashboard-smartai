'use client'

import { useState } from 'react'
import { ErrorBox, inputClass, primaryButton } from '@/app/dashboard/whatsapp-business/ui'
import { DAY_LABELS, dailyCapacity, scheduleProblems, type ScheduleInput } from '@/app/lib/whatsappCloud/campaignSchedule'
import { FINAL, label, n, Notice, Section, type Detail, type Patch } from './shared'

/** Giorni, fascia, fuso, limite giornaliero, intervallo tra i messaggi, inizio e fine (AC10-AC15). */

const TIMEZONES = ['Europe/Rome', 'Europe/London', 'Europe/Paris', 'Europe/Madrid', 'Europe/Berlin', 'Europe/Zurich', 'America/New_York', 'America/Sao_Paulo']

/** "2026-12-16T10:30" nell'ora del browser, per i campi data e ora. */
function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (v: number) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null)

export function ScheduleSection({ detail, onSave }: { detail: Detail; onSave: Patch }) {
  const c = detail.campaign
  const editable = !FINAL.includes(c.status)
  const [form, setForm] = useState({
    sendDays: c.send_days,
    windowStart: c.window_start,
    windowEnd: c.window_end,
    timezone: c.timezone,
    dailyLimit: String(c.daily_limit),
    intervalMinSeconds: String(c.interval_min_seconds),
    intervalMaxSeconds: String(c.interval_max_seconds),
    startAt: toLocalInput(c.start_at),
    endAt: toLocalInput(c.end_at),
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const schedule: ScheduleInput = {
    sendDays: form.sendDays,
    windowStart: form.windowStart,
    windowEnd: form.windowEnd,
    timezone: form.timezone,
    dailyLimit: Number(form.dailyLimit),
    intervalMinSeconds: Number(form.intervalMinSeconds),
    intervalMaxSeconds: Number(form.intervalMaxSeconds),
    startAt: form.startAt ? new Date(form.startAt) : null,
    endAt: form.endAt ? new Date(form.endAt) : null,
  }
  const problems = scheduleProblems(schedule)
  const capacity = problems.length ? null : dailyCapacity(schedule)
  const timezones = TIMEZONES.includes(c.timezone) ? TIMEZONES : [c.timezone, ...TIMEZONES]

  async function save() {
    setBusy(true)
    setError(
      await onSave({
        sendDays: form.sendDays,
        windowStart: form.windowStart,
        windowEnd: form.windowEnd,
        timezone: form.timezone,
        dailyLimit: Number(form.dailyLimit),
        intervalMinSeconds: Number(form.intervalMinSeconds),
        intervalMaxSeconds: Number(form.intervalMaxSeconds),
        ...(c.status === 'active' ? {} : { startAt: fromLocalInput(form.startAt) }),
        endAt: fromLocalInput(form.endAt),
      })
    )
    setBusy(false)
  }

  return (
    <Section title="Tempi" hint="Quando può partire ogni messaggio. Le modifiche valgono dal prossimo invio.">
      <fieldset disabled={!editable || busy} className="space-y-4">
        <div>
          <p className={label}>Giorni di invio</p>
          <div className="flex flex-wrap gap-2">
            {DAY_LABELS.map((text, i) => {
              const day = i + 1
              const on = form.sendDays.includes(day)
              return (
                <button key={day} type="button" aria-pressed={on} onClick={() => set({ sendDays: on ? form.sendDays.filter((d) => d !== day) : [...form.sendDays, day].sort() })}
                  className={`w-11 h-11 rounded-lg text-sm font-medium transition-colors ${on ? 'bg-[var(--amber)] text-[#1e293b]' : 'bg-[var(--ink)] text-[var(--mute)] hover:text-[var(--text)] border border-[var(--line)]'}`}>
                  {text}
                </button>
              )
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className={label} htmlFor="window-start">Dalle</label>
            <input id="window-start" type="time" className={`${inputClass} [color-scheme:dark]`} value={form.windowStart} onChange={(e) => set({ windowStart: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="window-end">Alle</label>
            <input id="window-end" type="time" className={`${inputClass} [color-scheme:dark]`} value={form.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={label} htmlFor="timezone">Fuso orario</label>
            <select id="timezone" className={inputClass} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {timezones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={label} htmlFor="daily-limit">Massimo al giorno</label>
            <input id="daily-limit" type="number" min={1} inputMode="numeric" className={inputClass} value={form.dailyLimit} onChange={(e) => set({ dailyLimit: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="interval-min">Pausa minima (secondi)</label>
            <input id="interval-min" type="number" min={60} inputMode="numeric" className={inputClass} value={form.intervalMinSeconds} onChange={(e) => set({ intervalMinSeconds: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="interval-max">Pausa massima (secondi)</label>
            <input id="interval-max" type="number" min={60} inputMode="numeric" className={inputClass} value={form.intervalMaxSeconds} onChange={(e) => set({ intervalMaxSeconds: e.target.value })} />
          </div>
        </div>
        <p className="text-xs text-[var(--mute)]">Tra un messaggio e l&apos;altro passa un tempo a caso tra la pausa minima e la massima: con valori uguali la pausa è fissa.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="start-at">Inizio (facoltativo)</label>
            <input id="start-at" type="datetime-local" disabled={c.status === 'active'} className={`${inputClass} [color-scheme:dark]`} value={form.startAt} onChange={(e) => set({ startAt: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="end-at">Fine (facoltativa)</label>
            <input id="end-at" type="datetime-local" className={`${inputClass} [color-scheme:dark]`} value={form.endAt} onChange={(e) => set({ endAt: e.target.value })} />
          </div>
        </div>
        <p className="text-xs text-[var(--mute)]">Inizio e fine sono nell&apos;ora di questo computer. Alla fine i contatti ancora in coda non vengono inviati.</p>
      </fieldset>

      {problems.length > 0
        ? <Notice tone="warn"><ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>
        : capacity !== null && <p className="text-sm text-[var(--mute)]">Con questi tempi partono al massimo <span className="font-mono text-[var(--text)]">{n(capacity)}</span> messaggi al giorno.</p>}
      <ErrorBox text={error} />
      {editable && (
        <button type="button" className={primaryButton} disabled={busy || problems.length > 0} onClick={save}>
          {busy ? 'Salvataggio…' : 'Salva i tempi'}
        </button>
      )}
    </Section>
  )
}
