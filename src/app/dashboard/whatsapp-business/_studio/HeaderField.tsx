'use client'

import { isMediaHeader, LIMITS, MEDIA_RULES, mediaFits, type TemplateContent, type TemplateHeader } from '@/app/lib/whatsappCloud/templateContent'
import { inputClass, secondaryButton } from '../ui'
import { FieldShell, Problems, type ProblemsOf, type Update } from './fields'

/** Intestazione: nessuna, testo, oppure un file caricato direttamente nell'archivio (immagine, video, PDF). */

const TYPES: Array<{ value: TemplateHeader['type']; label: string }> = [
  { value: 'none', label: 'Nessuna' },
  { value: 'text', label: 'Testo' },
  { value: 'image', label: 'Immagine' },
  { value: 'video', label: 'Video' },
  { value: 'document', label: 'Documento PDF' },
]

type Media = { name: string | null; mime: string | null; path: string | null }

type Props = {
  content: TemplateContent
  update: Update
  disabled: boolean
  /** Il file si cambia anche sui template creati altrove, per poterli inviare. */
  mediaDisabled: boolean
  media: Media
  uploading: boolean
  onUpload: (file: File) => void
  onView: () => void
  problems: ProblemsOf
}

function headerOf(type: TemplateHeader['type'], previous: TemplateHeader): TemplateHeader {
  if (type === 'text') return { type: 'text', text: previous.type === 'text' ? previous.text : '' }
  return type === 'none' ? { type: 'none' } : { type }
}

export function HeaderField({ content, update, disabled, mediaDisabled, media, uploading, onUpload, onView, problems }: Props) {
  const header = content.header
  const fits = mediaFits(header, media.mime)
  return (
    <FieldShell label="Intestazione" htmlFor="template-header-type" hint="Facoltativa. Il testo sta su una riga, senza emoji né formattazione." problems={problems('header')}>
      <select
        id="template-header-type"
        value={header.type}
        disabled={disabled}
        onChange={(e) => update((c) => ({ ...c, header: headerOf(e.target.value as TemplateHeader['type'], c.header) }))}
        className={inputClass}
      >
        {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </select>

      {header.type === 'text' && (
        <div className="space-y-1">
          <input
            aria-label="Testo dell'intestazione"
            value={header.text}
            disabled={disabled}
            onChange={(e) => update((c) => ({ ...c, header: { type: 'text', text: e.target.value } }))}
            className={inputClass}
            placeholder="Es. Un vantaggio riservato a te"
          />
          <p className={`font-mono text-xs text-right ${header.text.trim().length > LIMITS.header ? 'text-red-300' : 'text-[var(--mute-2)]'}`}>
            {header.text.trim().length} / {LIMITS.header}
          </p>
        </div>
      )}

      {isMediaHeader(header) && (
        <div className="p-3 rounded-lg border border-dashed border-[var(--line)] space-y-2">
          <p className="text-xs text-[var(--mute)]">
            Serve un {MEDIA_RULES[header.type].label}. Meta lo usa come esempio per la revisione; lo stesso file parte con ogni invio.
          </p>
          {media.path && (
            <p className="text-sm text-[var(--text)] break-all">
              {fits ? 'File caricato: ' : 'Il file caricato non è del tipo giusto: '}
              <span className="font-mono">{media.name ?? 'file'}</span>
              {' '}
              <button type="button" onClick={onView} className="text-xs text-[var(--mute)] hover:text-[var(--text)] underline underline-offset-2">Apri</button>
            </p>
          )}
          <label className={`${secondaryButton} inline-block ${mediaDisabled || uploading ? 'opacity-40 pointer-events-none' : 'cursor-pointer'}`}>
            {uploading ? 'Caricamento…' : media.path ? 'Sostituisci il file' : 'Carica il file'}
            <input
              type="file"
              className="sr-only"
              accept={MEDIA_RULES[header.type].mimes.join(',')}
              disabled={mediaDisabled || uploading}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) onUpload(file)
              }}
            />
          </label>
          <Problems list={problems('media')} />
        </div>
      )}
    </FieldShell>
  )
}
