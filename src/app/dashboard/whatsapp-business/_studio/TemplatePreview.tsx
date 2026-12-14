import type { MediaKind, TemplateContent } from '@/app/lib/whatsappCloud/templateContent'
import { previewOf, type PreviewButton } from '@/app/lib/whatsappCloud/templateModel'
import { WhatsAppText } from './WhatsAppText'

/**
 * Il messaggio come lo vede il contatto su WhatsApp (tema scuro), con gli esempi o i valori dati al posto delle
 * variabili (AC5). Si ricalcola a ogni modifica: non salva nulla.
 */

const MEDIA_LABEL: Record<MediaKind, string> = { image: 'Immagine', video: 'Video', document: 'Documento PDF' }

function ButtonIcon({ kind }: { kind: PreviewButton['kind'] }) {
  const path = kind === 'url'
    ? 'M14 3h7v7M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5'
    : kind === 'phone'
      ? 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z'
      : 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  )
}

function MediaBox({ kind, fileName }: { kind: MediaKind; fileName: string | null }) {
  return (
    <div className="mb-1 rounded-md bg-[#2A3942] text-[#8696A0] text-xs flex flex-col items-center justify-center gap-1 aspect-video">
      <span className="font-medium">{MEDIA_LABEL[kind]}</span>
      <span className="px-3 text-center break-all">{fileName ?? 'Nessun file caricato'}</span>
    </div>
  )
}

type Props = { content: TemplateContent; values?: Record<string, string>; fileName?: string | null }

export function TemplatePreview({ content, values, fileName = null }: Props) {
  const preview = previewOf(content, values)
  const empty = !preview.body.trim() && preview.header.kind === 'none'
  return (
    <div className="rounded-xl bg-[#0B141A] border border-[var(--line)] p-4" aria-label="Anteprima su WhatsApp">
      <div className="max-w-[320px]">
        <div className="rounded-lg rounded-tl-none bg-[#202C33] text-[#E9EDEF] p-1.5 shadow">
          {preview.header.kind === 'text' && preview.header.text && (
            <p className="px-1.5 pt-1 font-semibold text-[15px] break-words">{preview.header.text}</p>
          )}
          {preview.header.kind !== 'none' && preview.header.kind !== 'text' && <MediaBox kind={preview.header.kind} fileName={fileName} />}
          <p className="px-1.5 pt-1 text-sm whitespace-pre-wrap break-words leading-snug">
            {empty ? <span className="text-[#8696A0]">Il testo del messaggio apparirà qui.</span> : <WhatsAppText text={preview.body} />}
          </p>
          <div className="px-1.5 pb-0.5 flex items-end justify-between gap-3">
            <span className="text-xs text-[#8696A0] break-words">{preview.footer}</span>
            <span className="text-[11px] text-[#8696A0] font-mono shrink-0">12:00</span>
          </div>
        </div>
        {preview.buttons.map((button, index) => (
          <div key={index} className="mt-0.5 rounded-lg bg-[#202C33] text-[#53BDEB] text-sm py-2 flex items-center justify-center gap-2">
            <ButtonIcon kind={button.kind} />
            <span className="truncate">{button.text || 'Pulsante'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
