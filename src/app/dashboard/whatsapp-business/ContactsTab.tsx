'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, errorText } from './api'
import { ContactRow } from './ContactRow'
import { PAGE_SIZE, type ContactsPage } from './types'
import { ErrorBox, inputClass, Pager, secondaryButton } from './ui'

/** Anagrafica dei contatti WhatsApp: ricerca, pagine da 50, segno "Disiscritto". */

export function ContactsTab({ accessToken }: { accessToken: string }) {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<ContactsPage | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ q: query, page: String(page) })
      setData(await api<ContactsPage>(accessToken, `/api/whatsapp-business/contacts?${params}`))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken, query, page])

  useEffect(() => { load() }, [load])

  function search(e: FormEvent) {
    e.preventDefault()
    setPage(0)
    setQuery(draft.trim())
  }

  return (
    <div className="space-y-4">
      <form onSubmit={search} className="flex gap-2 max-w-xl">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Cerca per nome o numero" className={inputClass} />
        <button type="submit" className={secondaryButton}>Cerca</button>
      </form>
      <ErrorBox text={error} />
      {!data ? (
        !error && <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : data.contacts.length === 0 ? (
        <p className="text-sm text-[var(--mute)]">{query ? 'Nessun contatto corrisponde alla ricerca.' : 'Nessun contatto: compaiono qui quando scrivono al numero o ricevono un messaggio.'}</p>
      ) : (
        <>
          <p className="text-xs text-[var(--mute)]"><span className="font-mono">{data.total}</span> contatti</p>
          <ul className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line-soft)]">
            {data.contacts.map((c) => (
              <ContactRow key={c.id} contact={c} excluded={!!data.excluded[c.id]} accessToken={accessToken} onChanged={load} />
            ))}
          </ul>
          <Pager page={page} total={data.total} size={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  )
}
