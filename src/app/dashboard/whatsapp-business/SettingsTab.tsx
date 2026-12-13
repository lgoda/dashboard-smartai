'use client'

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api, errorText } from './api'
import type { WaSettings } from './types'
import { ErrorBox, inputClass, primaryButton } from './ui'

/** Parole di disiscrizione aggiunte, testo di conferma, periodi di conservazione. */

type SettingsResponse = { settings: WaSettings; defaultKeywords: string[] }

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-[var(--text)]">{label}</span>
      {children}
      {hint && <span className="block text-xs text-[var(--mute)]">{hint}</span>}
    </label>
  )
}

export function SettingsTab({ accessToken }: { accessToken: string }) {
  const [defaults, setDefaults] = useState<string[] | null>(null)
  const [keywords, setKeywords] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [months, setMonths] = useState('')
  const [days, setDays] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  function apply(s: WaSettings) {
    setKeywords(s.optoutKeywords.join('\n'))
    setConfirmation(s.optoutConfirmation)
    setMonths(String(s.messageRetentionMonths))
    setDays(String(s.mediaRetentionDays))
  }

  useEffect(() => {
    api<SettingsResponse>(accessToken, '/api/whatsapp-business/settings')
      .then((data) => { apply(data.settings); setDefaults(data.defaultKeywords) })
      .catch((e) => setError(errorText(e)))
  }, [accessToken])

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const body = {
        optoutKeywords: keywords.split('\n').map((k) => k.trim()).filter(Boolean),
        optoutConfirmation: confirmation,
        messageRetentionMonths: Number(months),
        mediaRetentionDays: Number(days),
      }
      const data = await api<{ settings: WaSettings }>(accessToken, '/api/whatsapp-business/settings', { method: 'PUT', body })
      apply(data.settings)
      setSaved(true)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  if (!defaults) return error ? <ErrorBox text={error} /> : <p className="text-sm text-[var(--mute)]">Caricamento…</p>

  return (
    <form onSubmit={save} className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-5 max-w-2xl">
      <div className="space-y-1">
        <p className="text-sm text-[var(--text)]">Parole di disiscrizione predefinite</p>
        <div className="flex flex-wrap gap-1">
          {defaults.map((k) => <span key={k} className="px-2 py-0.5 rounded-full text-xs font-mono border border-[var(--line)] text-[var(--mute)]">{k}</span>)}
        </div>
        <p className="text-xs text-[var(--mute)]">Valgono quando il messaggio coincide per intero con la parola, senza distinzione di maiuscole e punteggiatura.</p>
      </div>
      <Field label="Parole aggiunte" hint="Una per riga, al massimo 30.">
        <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={4} className={inputClass} />
      </Field>
      <Field label="Testo di conferma della disiscrizione" hint="Inviato una sola volta a chi si disiscrive. Al massimo 1000 caratteri.">
        <textarea value={confirmation} onChange={(e) => setConfirmation(e.target.value)} rows={3} maxLength={1000} required className={inputClass} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Conservazione dei messaggi (mesi)" hint="Da 1 a 120.">
          <input type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} required className={`${inputClass} font-mono`} />
        </Field>
        <Field label="Conservazione dei file (giorni)" hint="Da 1 a 3650.">
          <input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} required className={`${inputClass} font-mono`} />
        </Field>
      </div>
      <ErrorBox text={error} />
      <div className="flex items-center gap-3">
        <button type="submit" className={primaryButton} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva impostazioni'}</button>
        {saved && <span className="text-sm text-[var(--text)]">Impostazioni salvate.</span>}
      </div>
    </form>
  )
}
