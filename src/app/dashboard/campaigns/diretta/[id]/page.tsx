'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import { ContactsSection } from '@/app/dashboard/campaigns/_diretta/ContactsSection'
import { LaunchSection, type Action } from '@/app/dashboard/campaigns/_diretta/LaunchSection'
import { MessageSection } from '@/app/dashboard/campaigns/_diretta/MessageSection'
import { ResultsSection } from '@/app/dashboard/campaigns/_diretta/ResultsSection'
import { ScheduleSection } from '@/app/dashboard/campaigns/_diretta/ScheduleSection'
import { CampaignStatusBadge, DirectBadge, Notice, type Detail, type Patch } from '@/app/dashboard/campaigns/_diretta/shared'
import { api, errorText } from '@/app/dashboard/whatsapp-business/api'
import { formatDateTime } from '@/app/dashboard/whatsapp-business/format'
import { ErrorBox, inputClass, secondaryButton } from '@/app/dashboard/whatsapp-business/ui'

/**
 * Una campagna WhatsApp diretta: messaggio, contatti, tempi, lancio e andamento (CD19). Inviata dalla dashboard sul
 * numero collegato, senza CRM.
 */

export const dynamic = 'force-dynamic'

function NameEditor({ name, onSave }: { name: string; onSave: Patch }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [error, setError] = useState<string | null>(null)
  if (!editing) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="font-display text-2xl font-bold text-[var(--text)] break-words min-w-0">{name}</h1>
        <button type="button" className={secondaryButton} onClick={() => { setValue(name); setEditing(true) }}>Rinomina</button>
      </div>
    )
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => {
      e.preventDefault()
      const failure = await onSave({ name: value })
      setError(failure)
      if (!failure) setEditing(false)
    }}>
      <input className={`${inputClass} max-w-xs`} aria-label="Nome della campagna" value={value} maxLength={120} onChange={(e) => setValue(e.target.value)} autoFocus />
      <button type="submit" className={secondaryButton}>Salva</button>
      <button type="button" className={secondaryButton} onClick={() => setEditing(false)}>Annulla</button>
      <ErrorBox text={error} />
    </form>
  )
}

export default function DirectCampaignPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { accessToken, loading: authLoading } = useAuth()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      const query = new URLSearchParams({ page: String(page), ...(filter ? { status: filter } : {}) })
      setDetail(await api<Detail>(accessToken, `/api/whatsapp-business/campaigns/${id}?${query}`))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken, id, page, filter])

  useEffect(() => { load() }, [load])

  const save: Patch = async (body) => {
    try {
      await api(accessToken!, `/api/whatsapp-business/campaigns/${id}`, { method: 'PATCH', body })
      await load()
      return null
    } catch (e) {
      return errorText(e)
    }
  }

  const act: Action = async (action, extra) => {
    try {
      await api(accessToken!, `/api/whatsapp-business/campaigns/${id}`, { method: 'POST', body: { action, ...extra } })
      if (action === 'delete') {
        router.push('/dashboard/campaigns')
        return null
      }
      await load()
      return null
    } catch (e) {
      await load()
      return errorText(e)
    }
  }

  if (authLoading || (!detail && !error)) {
    return (
      <div className="space-y-6">
        <div className="h-8 bg-[var(--surface)] rounded w-64 loading" />
        <div className="h-48 bg-[var(--surface)] rounded-xl loading" />
      </div>
    )
  }
  if (!detail) {
    return (
      <div className="space-y-4">
        <Link href="/dashboard/campaigns" className="text-sm text-[var(--mute)] hover:text-[var(--text)]">Torna alle campagne</Link>
        <ErrorBox text={error} />
      </div>
    )
  }

  const c = detail.campaign
  const version = c.updated_at
  return (
    <div className="space-y-6 min-w-0">
      <div className="flex items-center gap-2 text-sm text-[var(--mute)] min-w-0">
        <Link href="/dashboard/campaigns" className="hover:text-[var(--amber)] transition-colors shrink-0">Campagne</Link>
        <span>/</span>
        <span className="text-[var(--text)] truncate">{c.name}</span>
      </div>

      <div className="bg-[var(--surface)] rounded-xl p-4 sm:p-5 border border-[var(--line)] space-y-3">
        <NameEditor key={c.name} name={c.name} onSave={save} />
        <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--mute)]">
          <CampaignStatusBadge status={c.status} />
          <DirectBadge />
          <span>dal numero <span className="font-mono text-[var(--text)]">{detail.number}</span></span>
          {c.launched_at && <span>· lanciata il <span className="font-mono">{formatDateTime(c.launched_at)}</span></span>}
        </div>
        {c.status === 'auto_paused' && (
          <Notice tone="bad">
            <p className="font-medium">{c.pause_reason}</p>
            {c.pause_fix && <p className="mt-1">{c.pause_fix}</p>}
            {c.paused_until && <p className="mt-1">Riprende da sola il {formatDateTime(c.paused_until)}.</p>}
          </Notice>
        )}
        {detail.note && <Notice tone={detail.note.startsWith('Invii fermi') ? 'bad' : 'info'}>{detail.note}</Notice>}
        {detail.connectionStatus !== 'active' && (
          <Notice tone="warn">
            Il numero della campagna non è collegato. <Link className="underline" href="/dashboard/whatsapp-business">Ricollegalo</Link> prima di lanciare.
          </Notice>
        )}
        <ErrorBox text={error} />
      </div>

      {c.status !== 'draft' && <ResultsSection detail={detail} />}
      <MessageSection key={`m:${version}`} detail={detail} onSave={save} />
      <ContactsSection detail={detail} accessToken={accessToken!} filter={filter}
        onFilter={(value) => { setFilter(value); setPage(0) }} onPage={setPage} onImported={load} />
      <ScheduleSection key={`s:${version}`} detail={detail} onSave={save} />
      <LaunchSection key={`l:${c.status}`} detail={detail} onAction={act} />
    </div>
  )
}
