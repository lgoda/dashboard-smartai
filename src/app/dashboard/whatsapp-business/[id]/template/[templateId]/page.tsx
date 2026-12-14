'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/app/components/AuthProvider'
import { mediaFits } from '@/app/lib/whatsappCloud/templateContent'
import { checkTemplate, editBlock } from '@/app/lib/whatsappCloud/templateRules'
import { ErrorBox, primaryButton, secondaryButton } from '../../../ui'
import { CategoryField, FooterField, LanguageField, TitleField } from '../../../_studio/BasicFields'
import { BodyField } from '../../../_studio/BodyField'
import { ButtonsField } from '../../../_studio/ButtonsField'
import { EditorActions, Warnings } from '../../../_studio/EditorActions'
import { HeaderField } from '../../../_studio/HeaderField'
import { StatusPanel } from '../../../_studio/StatusPanel'
import { TemplatePreview } from '../../../_studio/TemplatePreview'
import { TemplateSendBox } from '../../../_studio/TemplateSendBox'
import { VariablesField } from '../../../_studio/VariablesField'
import { isSendable, studioPath } from '../../../_studio/studioTypes'
import { useTemplateEditor } from '../../../_studio/useTemplateEditor'

/**
 * Editor di un template con anteprima come su WhatsApp. Si modificano bozze e rifiutati; un approvato si cambia con
 * una nuova versione; quelli creati altrove si duplicano. Sola lettura se il numero non e' attivo.
 */

const UNDELETABLE = new Set(['disabled', 'pending_deletion', 'deleted'])

export default function TemplateEditorPage() {
  const { id, templateId } = useParams<{ id: string; templateId: string }>()
  const router = useRouter()
  const { accessToken } = useAuth()
  const editor = useTemplateEditor(id, templateId, accessToken)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!editor.dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [editor.dirty])

  const back = (
    <Link
      href={studioPath(id)}
      onClick={(e) => { if (editor.dirty && !window.confirm('Ci sono modifiche non salvate: uscire comunque?')) e.preventDefault() }}
      className="text-sm text-[var(--mute)] hover:text-[var(--text)]"
    >
      Torna ai template
    </Link>
  )

  const { row, content } = editor
  if (!row || !content) {
    return (
      <div className="space-y-4">
        {back}
        {editor.error ? <ErrorBox text={editor.error} /> : <p className="text-sm text-[var(--mute)]">Caricamento…</p>}
      </div>
    )
  }

  const lock = editBlock(row)
  const active = editor.active === true
  const editable = active && !lock
  const check = checkTemplate({ title: editor.title, content, hasMedia: mediaFits(content.header, row.media_mime) })
  const all = editable ? [...check.problems, ...editor.serverProblems] : []
  const problemsOf = (field: string) => [...new Set(all.filter((p) => p.field === field).map((p) => p.message))]

  async function open(kind: 'version' | 'duplicate') {
    const template = await editor.action(kind)
    if (template) router.push(studioPath(id, template.id))
  }

  async function remove() {
    if (await editor.remove()) router.push(studioPath(id))
  }

  const fieldProps = { content, update: editor.update, disabled: !editable, problems: problemsOf }

  return (
    <div className="space-y-6">
      <div>
        {back}
        <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-2 break-words">{editor.title || 'Template senza titolo'}</h1>
      </div>

      <StatusPanel t={row} />

      {editor.active === false && (
        <p className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--mute)]">
          Il numero non è collegato e attivo: il template si può solo leggere finché non lo ricolleghi.
        </p>
      )}
      {active && lock && (
        <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--text)]">
            {lock.error}
            {lock.code === 'needs_version' && ' La versione attuale resta in uso finché Meta non approva la nuova.'}
          </p>
          {lock.code === 'needs_version' ? (
            <button type="button" className={primaryButton} disabled={editor.busy !== null} onClick={() => open('version')}>
              {editor.busy === 'version' ? 'Creazione…' : 'Crea una nuova versione'}
            </button>
          ) : (
            <button type="button" className={secondaryButton} disabled={editor.busy !== null} onClick={() => open('duplicate')}>Duplica</button>
          )}
        </div>
      )}
      {editor.stale && (
        <div className="p-3 rounded-lg border border-[var(--amber)]/30 bg-[var(--amber)]/10 space-y-2" role="alert">
          <p className="text-sm text-[var(--text)]">
            Questo template è stato cambiato in un&apos;altra scheda. Puoi ricaricarlo, perdendo le modifiche fatte qui, oppure salvare le tue sopra l&apos;altra versione.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} disabled={editor.busy !== null} onClick={editor.reload}>Ricarica</button>
            <button type="button" className={secondaryButton} disabled={editor.busy !== null} onClick={editor.saveAnyway}>Salva le mie modifiche</button>
          </div>
        </div>
      )}
      <ErrorBox text={editor.error} />
      {editor.notice && <p className="p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-sm text-[var(--text)]" aria-live="polite">{editor.notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
          <TitleField row={row} title={editor.title} onChange={editor.rename} disabled={!editable} problems={problemsOf} />
          <CategoryField {...fieldProps} />
          <LanguageField {...fieldProps} locked={row.status === 'rejected' && !!row.meta_template_id} />
          <HeaderField
            {...fieldProps}
            mediaDisabled={!active || (row.source !== 'external' && !!lock)}
            media={{ name: row.media_name, mime: row.media_mime, path: row.media_path }}
            uploading={editor.busy === 'upload'}
            onUpload={editor.upload}
            onView={editor.viewMedia}
          />
          <BodyField {...fieldProps} />
          <FooterField {...fieldProps} />
          <ButtonsField {...fieldProps} />
          <VariablesField {...fieldProps} />
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 self-start">
          <TemplatePreview content={content} fileName={mediaFits(content.header, row.media_mime) ? row.media_name : null} />
          {editable && <Warnings warnings={check.warnings} />}
          <EditorActions
            editable={editable}
            canManage={active}
            canDelete={!UNDELETABLE.has(row.status)}
            rejected={row.status === 'rejected'}
            onMeta={!!row.meta_template_id}
            dirty={editor.dirty}
            busy={editor.busy}
            problemCount={check.problems.length}
            confirmOptout={editor.confirmOptout}
            confirmDelete={confirmDelete}
            update={editor.update}
            onSave={editor.save}
            onSubmit={editor.submit}
            onCancelOptout={editor.cancelOptout}
            onDuplicate={() => open('duplicate')}
            onAskDelete={setConfirmDelete}
            onDelete={remove}
          />
        </div>
      </div>

      {active && isSendable(row) && accessToken && (
        <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text)]">Prova questo template</h2>
            <p className="text-xs text-[var(--mute)] mt-0.5">Mandalo a un tuo numero per vederlo come lo riceveranno i clienti. Ogni prova si paga come un messaggio normale.</p>
          </div>
          <TemplateSendBox connectionId={id} accessToken={accessToken} templates={[row]} />
        </section>
      )}
    </div>
  )
}
