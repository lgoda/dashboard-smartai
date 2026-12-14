'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import { api, errorText } from '../../api'
import { formatDateTime } from '../../format'
import { ErrorBox, primaryButton, secondaryButton } from '../../ui'
import { NewTemplatePanel } from '../../_studio/NewTemplatePanel'
import { TemplateList } from '../../_studio/TemplateList'
import { TemplateSendBox } from '../../_studio/TemplateSendBox'
import { studioPath, templatesApi, type StudioList, type StudioSync, type StudioTemplate } from '../../_studio/studioTypes'

/**
 * Studio dei template di un numero: tutti i template del suo account WhatsApp (anche creati altrove), conteggio sul
 * tetto di Meta, "Aggiorna ora", nuovo template e prova di invio. In sola lettura se il numero non e' attivo.
 */

const POLL_MS = 60_000

function AccountBar({ list, syncing, onSync }: { list: StudioList; syncing: boolean; onSync: () => void }) {
  const account = list.account
  const active = list.connection.status === 'active'
  const nearCap = !!account && account.template_count >= account.template_cap * 0.9
  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1 text-sm">
        {account ? (
          <p className={nearCap ? 'text-red-300' : 'text-[var(--text)]'}>
            <span className="font-mono">{account.template_count} / {account.template_cap}</span> template sull&apos;account WhatsApp
          </p>
        ) : (
          <p className="text-[var(--mute)]">Template non ancora letti da Meta.</p>
        )}
        {nearCap && <p className="text-xs text-red-300">Sei vicino al massimo consentito da Meta: elimina i template che non usi per poterne creare di nuovi.</p>}
        <p className="text-xs text-[var(--mute)]">
          Ultimo controllo su Meta: <span className="font-mono">{formatDateTime(account?.last_success_at ?? null)}</span>. Si aggiorna da solo ogni 15 minuti.
        </p>
      </div>
      <button type="button" className={secondaryButton} disabled={!active || syncing} onClick={onSync}>
        {syncing ? 'Aggiornamento…' : 'Aggiorna ora'}
      </button>
    </div>
  )
}

export default function TemplateStudioPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { accessToken } = useAuth()
  const [list, setList] = useState<StudioList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [choosing, setChoosing] = useState(false)

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      setList(await api<StudioList>(accessToken, `${templatesApi()}?connectionId=${encodeURIComponent(id)}`))
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken, id])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  async function sync() {
    if (!accessToken) return
    setSyncing(true)
    try {
      const data = await api<StudioSync>(accessToken, templatesApi(), { method: 'POST', body: { connectionId: id, action: 'sync' } })
      setList(data)
      setError(data.synced ? null : data.error ?? 'Meta non ha risposto: riprova tra poco.')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setSyncing(false)
    }
  }

  async function create(starter: string | null) {
    if (!accessToken) return
    setCreating(true)
    try {
      const { template } = await api<{ template: StudioTemplate }>(accessToken, templatesApi(), {
        method: 'POST',
        body: { connectionId: id, action: 'create', ...(starter ? { starter } : {}) },
      })
      router.push(studioPath(id, template.id))
    } catch (e) {
      setError(errorText(e))
      setCreating(false)
    }
  }

  const active = list?.connection.status === 'active'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/dashboard/whatsapp-business/${id}`} className="text-sm text-[var(--mute)] hover:text-[var(--text)]">Torna al registro attività</Link>
          <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-2">Template</h1>
          {list && <p className="text-sm text-[var(--mute)] mt-1 font-mono">{list.connection.phone ?? 'Numero WhatsApp'}</p>}
        </div>
        {active && !choosing && (
          <button type="button" className={primaryButton} onClick={() => setChoosing(true)}>Nuovo template</button>
        )}
      </div>

      {list && !active && (
        <p className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--mute)]">
          Il numero non è collegato e attivo: lo studio è in sola lettura finché non lo ricolleghi dalla pagina WhatsApp Business.
        </p>
      )}
      <ErrorBox text={error} />

      {choosing && <NewTemplatePanel busy={creating} onCreate={create} onClose={() => setChoosing(false)} />}

      {!list ? (
        !error && <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : (
        <>
          <AccountBar list={list} syncing={syncing} onSync={sync} />
          {list.templates.length === 0 ? (
            <p className="text-sm text-[var(--mute)]">Nessun template. Creane uno partendo da un modello: resta una bozza finché non lo mandi a Meta.</p>
          ) : (
            <TemplateList templates={list.templates} connectionId={id} />
          )}
          {active && accessToken && (
            <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text)]">Prova un template</h2>
                <p className="text-xs text-[var(--mute)] mt-0.5">
                  Manda un template approvato a un tuo numero per vederlo come lo riceveranno i clienti. Al massimo 10 prove all&apos;ora; ogni prova si paga come un messaggio normale.
                </p>
              </div>
              <TemplateSendBox connectionId={id} accessToken={accessToken} templates={list.templates} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
