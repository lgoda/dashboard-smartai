'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/app/lib/supabaseClient'
import type { ConnectionView } from '@/app/lib/whatsappCloud/connections'
import type { MediaKind, TemplateContent } from '@/app/lib/whatsappCloud/templateContent'
import { checkMediaFile } from '@/app/lib/whatsappCloud/templateRules'
import { api, ApiError, errorText } from '../api'
import type { Update } from './fields'
import { templatesApi, type FieldProblem, type StudioTemplate } from './studioTypes'

/**
 * Stato dell'editor di un template: bozza locale, salvataggio solo se nessun'altra scheda l'ha cambiata (AC15),
 * invio a Meta con la conferma per il Marketing senza disiscrizione (AC12), file dell'intestazione caricato
 * direttamente nell'archivio, nuove versioni, duplicati ed eliminazione.
 */

export type Busy = 'save' | 'submit' | 'version' | 'duplicate' | 'delete' | 'upload' | 'reload'

const BUCKET = 'whatsapp-media'
const REVIEW_POLL_MS = 30_000

export function useTemplateEditor(connectionId: string, templateId: string, accessToken: string | null) {
  const [row, setRow] = useState<StudioTemplate | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState<TemplateContent | null>(null)
  const [dirty, setDirty] = useState(false)
  const [active, setActive] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [serverProblems, setServerProblems] = useState<FieldProblem[]>([])
  const [stale, setStale] = useState(false)
  const [confirmOptout, setConfirmOptout] = useState(false)
  /** Cresce a ogni modifica: un salvataggio azzera "da salvare" solo se nel frattempo non e' cambiato nulla. */
  const revision = useRef(0)

  const url = templatesApi(templateId)
  const query = `?connectionId=${encodeURIComponent(connectionId)}`

  const apply = useCallback((template: StudioTemplate) => {
    setRow(template)
    setTitle(template.title)
    setContent(template.content)
    setDirty(false)
    setStale(false)
    setServerProblems([])
  }, [])

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      const { template } = await api<{ template: StudioTemplate }>(accessToken, url + query)
      apply(template)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [accessToken, url, query, apply])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!accessToken) return
    api<{ connections: ConnectionView[] }>(accessToken, '/api/whatsapp-business')
      .then((data) => setActive(data.connections.find((c) => c.id === connectionId)?.status === 'active'))
      .catch(() => setActive(false))
  }, [accessToken, connectionId])

  // In revisione: l'esito arriva dall'allineamento, la pagina lo rilegge da sola (AC17).
  const reviewing = row?.status === 'pending' || row?.status === 'in_appeal'
  useEffect(() => {
    if (!reviewing) return
    const timer = window.setInterval(() => { if (!document.hidden) load() }, REVIEW_POLL_MS)
    return () => window.clearInterval(timer)
  }, [reviewing, load])

  const update: Update = useCallback((change) => {
    revision.current++
    setContent((current) => (current ? change(current) : current))
    setDirty(true)
    setServerProblems([])
  }, [])

  function rename(value: string) {
    revision.current++
    setTitle(value)
    setDirty(true)
  }

  async function run<T>(kind: Busy, task: () => Promise<T>): Promise<T | null> {
    setBusy(kind)
    setError(null)
    setNotice(null)
    try {
      return await task()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'stale') setStale(true)
      else setError(errorText(e))
      if (e instanceof ApiError && e.problems.length) setServerProblems(e.problems)
      return null
    } finally {
      setBusy(null)
    }
  }

  /** Salva la bozza; `updatedAt` diverso da quello letto solo per "Salva comunque" dopo un conflitto. */
  async function persist(updatedAt: string): Promise<StudioTemplate> {
    const started = revision.current
    const { template } = await api<{ template: StudioTemplate }>(accessToken as string, url, {
      method: 'PATCH',
      body: { connectionId, title, content, updatedAt },
    })
    setRow(template)
    setStale(false)
    if (revision.current === started) setDirty(false)
    return template
  }

  const save = () => run('save', () => persist((row as StudioTemplate).updated_at))

  /** Dopo un conflitto: tiene le modifiche di questa scheda sopra la versione salvata altrove. */
  const saveAnyway = () =>
    run('save', async () => {
      const { template } = await api<{ template: StudioTemplate }>(accessToken as string, url + query)
      return persist(template.updated_at)
    })

  const reload = () => run('reload', load)

  async function submit(confirmed = false) {
    setConfirmOptout(false)
    const done = await run('submit', async () => {
      if (dirty) await persist((row as StudioTemplate).updated_at)
      try {
        const { template } = await api<{ template: StudioTemplate }>(accessToken as string, url, {
          method: 'POST',
          body: { connectionId, action: 'submit', confirmed },
        })
        return template
      } catch (e) {
        if (e instanceof ApiError && e.code === 'confirm_optout') {
          setConfirmOptout(true)
          return null
        }
        throw e
      }
    })
    if (!done) return
    apply(done)
    setNotice(done.status === 'approved' ? 'Meta ha approvato subito il template.' : 'Template mandato a Meta: ora è in revisione. Di solito bastano pochi minuti, al massimo 24 ore; la pagina si aggiorna da sola.')
  }

  const action = (kind: 'version' | 'duplicate') =>
    run(kind, async () => {
      const { template } = await api<{ template: StudioTemplate }>(accessToken as string, url, { method: 'POST', body: { connectionId, action: kind } })
      return template
    })

  const remove = () => run('delete', () => api<{ ok: true }>(accessToken as string, url + query, { method: 'DELETE' }))

  /** Carica il file direttamente nell'archivio con un indirizzo firmato, poi lo lega al template (AC11). */
  async function upload(file: File) {
    const kind = content?.header.type as MediaKind
    const problem = checkMediaFile(kind, { mime: file.type, size: file.size })
    if (problem) {
      setServerProblems([{ field: 'media', message: problem }])
      return
    }
    await run('upload', async () => {
      const signed = await api<{ path: string; token: string }>(accessToken as string, url, {
        method: 'POST',
        body: { connectionId, action: 'media_upload', kind, mime: file.type, size: file.size },
      })
      const stored = await supabase.storage.from(BUCKET).uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type })
      if (stored.error) throw new Error('Caricamento del file non riuscito: riprova.')
      const { template } = await api<{ template: StudioTemplate }>(accessToken as string, url, {
        method: 'POST',
        body: { connectionId, action: 'media_attach', kind, path: signed.path, name: file.name },
      })
      // Il file cambia la riga (e la sua versione) ma non le modifiche non ancora salvate.
      setRow(template)
      return template
    })
  }

  async function viewMedia() {
    const opened = window.open('', '_blank')
    const result = await run('reload', () => api<{ url: string }>(accessToken as string, url, { method: 'POST', body: { connectionId, action: 'media_view' } }))
    if (!opened) return
    if (!result) return opened.close()
    opened.opener = null
    opened.location.href = result.url
  }

  return {
    row, title, content, dirty, active, busy, error, notice, serverProblems, stale, confirmOptout,
    update, rename, save, saveAnyway, reload, submit, action, remove, upload, viewMedia,
    cancelOptout: () => setConfirmOptout(false),
  }
}
