'use client'

import { useCallback, useEffect, useState } from 'react'
import { api, errorText } from './api'
import { ExclusionAddForm } from './ExclusionAddForm'
import { ExclusionRow } from './ExclusionRow'
import { PAGE_SIZE, type ExclusionsPage } from './types'
import { ErrorBox, Pager } from './ui'

/** Lista di esclusione del cliente: vale per tutti i suoi numeri. */

export function ExclusionsTab({ accessToken, userId }: { accessToken: string; userId: string | null }) {
  const [showRemoved, setShowRemoved] = useState(false)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<ExclusionsPage | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), ...(showRemoved ? { removed: '1' } : {}) })
      setData(await api<ExclusionsPage>(accessToken, `/api/whatsapp-business/exclusions?${params}`))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken, page, showRemoved])

  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--mute)]">
        I numeri nella lista non ricevono campagne né template promozionali da nessuno dei Suoi numeri. Rispondere a chi scrive per primo resta possibile.
      </p>
      <ExclusionAddForm accessToken={accessToken} onChanged={load} />
      <label className="inline-flex items-center gap-2 text-sm text-[var(--mute)]">
        <input type="checkbox" checked={showRemoved} onChange={(e) => { setPage(0); setShowRemoved(e.target.checked) }} />
        Mostra anche i numeri tolti dalla lista
      </label>
      <ErrorBox text={error} />
      {!data ? (
        !error && <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : data.exclusions.length === 0 ? (
        <p className="text-sm text-[var(--mute)]">La lista di esclusione è vuota.</p>
      ) : (
        <>
          <p className="text-xs text-[var(--mute)]"><span className="font-mono">{data.total}</span> numeri</p>
          <ul className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line-soft)]">
            {data.exclusions.map((x) => (
              <ExclusionRow key={x.id} exclusion={x} accessToken={accessToken} currentUserId={userId} onChanged={load} />
            ))}
          </ul>
          <Pager page={page} total={data.total} size={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  )
}
