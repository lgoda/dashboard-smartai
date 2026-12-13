'use client'

import { useState, type ChangeEvent, type FormEvent } from 'react'
import { api, errorText } from './api'
import type { ImportSummary } from './types'
import { inputClass, primaryButton } from './ui'

/** Aggiunta di un numero alla lista di esclusione e importazione da file (.csv o .txt, un numero per riga). */

/** Prima colonna di ogni riga, senza virgolette; righe vuote scartate. Il server conta i non validi. */
function readNumbers(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[;,\t]/)[0].replace(/"/g, '').trim())
    .filter(Boolean)
}

function SummaryLine({ summary }: { summary: ImportSummary }) {
  const items = [
    ['Aggiunti', summary.added],
    ['Già presenti', summary.alreadyPresent],
    ['Non validi', summary.invalid],
    ['Doppi nel file', summary.duplicatesInFile],
  ] as const
  return (
    <div className="flex flex-wrap gap-4 text-sm">
      {items.map(([label, value]) => (
        <span key={label} className="text-[var(--mute)]">{label}: <span className="font-mono text-[var(--text)]">{value}</span></span>
      ))}
    </div>
  )
}

export function ExclusionAddForm({ accessToken, onChanged }: { accessToken: string; onChanged: () => void }) {
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setNote(null)
    setSummary(null)
    try {
      await work()
      onChanged()
    } catch (e) {
      setNote({ ok: false, text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  const add = (e: FormEvent) => {
    e.preventDefault()
    return run(async () => {
      const { added } = await api<{ added: boolean }>(accessToken, '/api/whatsapp-business/exclusions', { method: 'POST', body: { action: 'add', phone } })
      setNote({ ok: true, text: added ? 'Numero aggiunto alla lista di esclusione.' : 'Il numero era già nella lista di esclusione.' })
      setPhone('')
    })
  }

  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const numbers = readNumbers(await file.text())
    if (numbers.length === 0) return setNote({ ok: false, text: 'Il file non contiene numeri.' })
    await run(async () => {
      const data = await api<{ summary: ImportSummary }>(accessToken, '/api/whatsapp-business/exclusions', { method: 'POST', body: { action: 'import', numbers } })
      setSummary(data.summary)
    })
  }

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
      <form onSubmit={add} className="flex flex-wrap gap-2 items-center">
        <div className="flex-1 min-w-56">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Numero con prefisso internazionale, es. +39 333 123 4567" className={inputClass} />
        </div>
        <button type="submit" className={primaryButton} disabled={busy || !phone.trim()}>Aggiungi</button>
      </form>
      <div className="text-sm text-[var(--mute)] space-y-1">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <span className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--line)] text-[var(--text)] hover:bg-[var(--surface-2)]">
            {busy ? 'Importazione…' : 'Importa da file'}
          </span>
          <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={importFile} disabled={busy} className="hidden" />
        </label>
        <p className="text-xs">File .csv o .txt con un numero per riga (o nella prima colonna), con prefisso internazionale.</p>
      </div>
      {summary && <SummaryLine summary={summary} />}
      {note && <p className={`text-sm ${note.ok ? 'text-[var(--text)]' : 'text-red-300'}`}>{note.text}</p>}
    </div>
  )
}
