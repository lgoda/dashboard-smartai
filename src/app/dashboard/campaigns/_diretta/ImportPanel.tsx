'use client'

import { useState } from 'react'
import { api, errorText } from '@/app/dashboard/whatsapp-business/api'
import { ErrorBox, inputClass, primaryButton, secondaryButton } from '@/app/dashboard/whatsapp-business/ui'
import { detectColumns, parseCSV, parseExcel } from '@/app/lib/contactParser'
import type { ImportMapping, ImportSummary } from '@/app/lib/whatsappCloud/campaignRecipients'
import { label, n, Notice } from './shared'

/**
 * Import da file (AC2, AC3, AC20): il file si legge qui e alla rotta vanno solo le colonne scelte. Prima il riepilogo
 * senza inserire nulla, poi l'import con la dichiarazione sul consenso.
 */

type Parsed = { fileName: string; headers: string[]; rows: Array<Record<string, string>> }
type Props = { accessToken: string; campaignId: string; consentText: string; onImported: () => void }

const MAX_ROWS = 20000

async function readFile(file: File): Promise<Parsed> {
  const parsed = /\.csv$/i.test(file.name) ? parseCSV(await file.text()) : parseExcel(await file.arrayBuffer())
  return { fileName: file.name, headers: parsed.headers, rows: parsed.rows }
}

function initialMapping(headers: string[]): ImportMapping {
  const found = detectColumns(headers)
  return { phone: found.phone ?? '', fullName: found.contact_name ?? null, firstName: found.first_name ?? null, lastName: found.last_name ?? null, extra: [] }
}

function ColumnSelect({ id, text, value, headers, required, onChange }: {
  id: string
  text: string
  value: string | null | undefined
  headers: string[]
  required?: boolean
  onChange: (value: string | null) => void
}) {
  return (
    <div>
      <label className={label} htmlFor={id}>{text}</label>
      <select id={id} className={inputClass} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{required ? 'Scegli la colonna…' : 'Nessuna'}</option>
        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
    </div>
  )
}

function SummaryView({ s }: { s: ImportSummary }) {
  const rows: Array<[string, number, boolean?]> = [
    ['Righe del file', s.totalRows],
    ['Numeri validi', s.valid],
    ['Numeri non validi (scartati)', s.invalid, s.invalid > 0],
    ['Doppioni nel file (scartati)', s.duplicatesInFile, s.duplicatesInFile > 0],
    ['Già presenti nella campagna', s.alreadyPresent],
    ['Nella lista di esclusione (scartati)', s.excluded, s.excluded > 0],
    ['Già in altre campagne attive', s.inOtherActive, s.inOtherActive > 0],
    ['Numeri USA (Meta non consegna marketing)', s.usNumbers, s.usNumbers > 0],
  ]
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
      {rows.map(([text, value, warn]) => (
        <div key={text} className="flex justify-between gap-3 border-b border-[var(--line-soft)] py-1">
          <dt className="text-[var(--mute)]">{text}</dt>
          <dd className={`font-mono tabular-nums ${warn ? 'text-yellow-200' : 'text-[var(--text)]'}`}>{n(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ImportPanel({ accessToken, campaignId, consentText, onImported }: Props) {
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [mapping, setMapping] = useState<ImportMapping>({ phone: '' })
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState<'read' | 'check' | 'import' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const used = [mapping.phone, mapping.fullName, mapping.firstName, mapping.lastName]
  const extraOptions = (parsed?.headers ?? []).filter((h) => !used.includes(h))

  function update(patch: Partial<ImportMapping>) {
    setMapping((m) => ({ ...m, ...patch }))
    setSummary(null)
    setConsent(false)
  }

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy('read')
    setError(null)
    setDone(null)
    setSummary(null)
    try {
      const data = await readFile(file)
      if (data.rows.length === 0) throw new Error('Il file non contiene righe.')
      if (data.rows.length > MAX_ROWS) throw new Error(`Il file ha ${n(data.rows.length)} righe: al massimo ${n(MAX_ROWS)} per import, dividilo.`)
      setParsed(data)
      setMapping(initialMapping(data.headers))
    } catch (e) {
      setParsed(null)
      setError(e instanceof Error ? e.message : 'File non leggibile: usa un CSV o un Excel.')
    } finally {
      setBusy(null)
    }
  }

  /** Solo le colonne scelte, per non mandare al server dati che la campagna non usa. */
  function rowsToSend() {
    const columns = [mapping.phone, mapping.fullName, mapping.firstName, mapping.lastName, ...(mapping.extra ?? [])].filter((c): c is string => !!c)
    return (parsed?.rows ?? []).map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? ''])))
  }

  async function send(dryRun: boolean) {
    if (!parsed) return
    setBusy(dryRun ? 'check' : 'import')
    setError(null)
    try {
      const data = await api<{ summary: ImportSummary }>(accessToken, `/api/whatsapp-business/campaigns/${campaignId}/imports`, {
        method: 'POST',
        body: { fileName: parsed.fileName, rows: rowsToSend(), mapping, consent: !dryRun && consent, dryRun },
      })
      if (dryRun) {
        setSummary(data.summary)
      } else {
        setDone(`Importati ${n(data.summary.imported)} contatti da ${parsed.fileName}.`)
        setParsed(null)
        setSummary(null)
        setConsent(false)
        onImported()
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3">
      {done && <Notice tone="ok">{done}</Notice>}
      <div>
        <label className={label} htmlFor="campaign-file">File dei contatti (CSV o Excel)</label>
        <input id="campaign-file" type="file" accept=".csv,.xlsx,.xls" disabled={busy !== null}
          className="block w-full text-sm text-[var(--mute)] file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border file:border-[var(--line)] file:bg-[var(--ink)] file:text-[var(--text)]"
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      </div>

      {parsed && (
        <div className="space-y-3 rounded-lg border border-[var(--line)] p-3">
          <p className="text-sm text-[var(--text)]"><span className="font-mono">{parsed.fileName}</span> · {n(parsed.rows.length)} righe</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ColumnSelect id="map-phone" text="Telefono *" required value={mapping.phone} headers={parsed.headers} onChange={(v) => update({ phone: v ?? '' })} />
            <ColumnSelect id="map-full" text="Nome e cognome" value={mapping.fullName} headers={parsed.headers} onChange={(v) => update({ fullName: v })} />
            <ColumnSelect id="map-first" text="Nome" value={mapping.firstName} headers={parsed.headers} onChange={(v) => update({ firstName: v })} />
            <ColumnSelect id="map-last" text="Cognome" value={mapping.lastName} headers={parsed.headers} onChange={(v) => update({ lastName: v })} />
          </div>
          {extraOptions.length > 0 && (
            <fieldset>
              <legend className={label}>Altre colonne da usare nelle variabili</legend>
              <div className="flex flex-wrap gap-2">
                {extraOptions.map((h) => {
                  const on = mapping.extra?.includes(h) ?? false
                  return (
                    <label key={h} className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--amber)] ${on ? 'border-[var(--amber)] text-[var(--amber)]' : 'border-[var(--line)] text-[var(--mute)]'}`}>
                      <input type="checkbox" className="sr-only" checked={on}
                        onChange={() => update({ extra: on ? (mapping.extra ?? []).filter((x) => x !== h) : [...(mapping.extra ?? []), h] })} />
                      {h}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )}
          <button type="button" className={secondaryButton} disabled={!mapping.phone || busy !== null} onClick={() => send(true)}>
            {busy === 'check' ? 'Controllo…' : 'Controlla il file'}
          </button>

          {summary && (
            <div className="space-y-3">
              <SummaryView s={summary} />
              {summary.imported === 0 ? (
                <Notice tone="warn">Nessun contatto nuovo da importare.</Notice>
              ) : (
                <>
                  <label className="flex items-start gap-2 text-sm text-[var(--text)]">
                    <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                    <span>{consentText}</span>
                  </label>
                  <button type="button" className={primaryButton} disabled={!consent || busy !== null} onClick={() => send(false)}>
                    {busy === 'import' ? 'Import in corso…' : `Importa ${n(summary.imported)} contatti`}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <ErrorBox text={error} />
    </div>
  )
}
