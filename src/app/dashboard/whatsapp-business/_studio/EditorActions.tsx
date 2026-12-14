'use client'

import { PRICE_LIST } from '@/app/lib/whatsappCloud/pricing'
import { OPTOUT_LABEL } from '@/app/lib/whatsappCloud/templateContent'
import type { TemplateWarning } from '@/app/lib/whatsappCloud/templateRules'
import { dangerButton, primaryButton, secondaryButton } from '../ui'
import { euro } from './BasicFields'
import type { Update } from './fields'
import type { Busy } from './useTemplateEditor'

/** Avvisi non bloccanti, conferme e pulsanti dell'editor: salva, manda a Meta, duplica, elimina. */

const box = 'p-3 rounded-lg border space-y-2'
const amberBox = `${box} border-[var(--amber)]/30 bg-[var(--amber)]/10`

export function Warnings({ warnings }: { warnings: TemplateWarning[] }) {
  if (warnings.length === 0) return null
  return (
    <ul className={amberBox} aria-live="polite">
      {warnings.map((w) => (
        <li key={w.code} className="text-sm text-[var(--text)]">
          {w.message}
          {w.code === 'promotional_utility' && (
            <span className="block text-xs text-[var(--mute)] mt-0.5">
              Marketing {euro.format(PRICE_LIST.perMessage.MARKETING)} a messaggio, Utilità {euro.format(PRICE_LIST.perMessage.UTILITY)}.
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

type Props = {
  editable: boolean
  canManage: boolean
  canDelete: boolean
  rejected: boolean
  onMeta: boolean
  dirty: boolean
  busy: Busy | null
  problemCount: number
  confirmOptout: boolean
  confirmDelete: boolean
  update: Update
  onSave: () => void
  onSubmit: (confirmed?: boolean) => void
  onCancelOptout: () => void
  onDuplicate: () => void
  onAskDelete: (ask: boolean) => void
  onDelete: () => void
}

export function EditorActions(p: Props) {
  const working = p.busy !== null
  return (
    <div className="space-y-3">
      {p.editable && (
        <>
          <p className={`text-sm ${p.problemCount ? 'text-red-300' : 'text-[var(--mute)]'}`} aria-live="polite">
            {p.problemCount
              ? `${p.problemCount} ${p.problemCount === 1 ? 'cosa da correggere' : 'cose da correggere'} prima di mandarlo a Meta: le trovi accanto ai campi.`
              : 'Pronto per essere mandato a Meta.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButton} disabled={working || p.problemCount > 0} onClick={() => p.onSubmit()}>
              {p.busy === 'submit' ? 'Invio a Meta…' : p.rejected ? 'Rimanda a Meta' : 'Manda a Meta'}
            </button>
            <button type="button" className={secondaryButton} disabled={working || !p.dirty} onClick={p.onSave}>
              {p.busy === 'save' ? 'Salvataggio…' : p.dirty ? 'Salva bozza' : 'Bozza salvata'}
            </button>
          </div>
          <p className="text-xs text-[var(--mute)]">Salvare la bozza non manda nulla a Meta.</p>
        </>
      )}

      {p.confirmOptout && (
        <div className={amberBox} role="alert">
          <p className="text-sm text-[var(--text)]">
            Un template Marketing senza il pulsante «{OPTOUT_LABEL}»: chi non vuole più messaggi può solo bloccare il numero o segnalarlo, e
            questo abbassa la qualità del numero. Mandarlo comunque?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                p.update((c) => ({ ...c, buttons: [...c.buttons, { type: 'optout', text: OPTOUT_LABEL }] }))
                p.onCancelOptout()
              }}
            >
              Aggiungi il pulsante
            </button>
            <button type="button" className={secondaryButton} onClick={() => p.onSubmit(true)}>Manda comunque</button>
            <button type="button" className={secondaryButton} onClick={p.onCancelOptout}>Annulla</button>
          </div>
        </div>
      )}

      {p.canManage && (
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className={secondaryButton} disabled={working} onClick={p.onDuplicate}>
            {p.busy === 'duplicate' ? 'Duplicazione…' : 'Duplica'}
          </button>
          {p.canDelete && !p.confirmDelete && (
            <button type="button" className={dangerButton} disabled={working} onClick={() => p.onAskDelete(true)}>Elimina</button>
          )}
        </div>
      )}

      {p.confirmDelete && (
        <div className={`${box} border-red-500/30 bg-red-500/10`} role="alert">
          <p className="text-sm text-[var(--text)]">
            {p.onMeta
              ? 'Il template sarà eliminato da Meta in questa lingua e non si potrà più inviare. Per un po\' Meta non permette di riusare lo stesso nome. Confermi?'
              : 'Eliminare la bozza? Non si può annullare.'}
          </p>
          <div className="flex gap-2">
            <button type="button" className={dangerButton} disabled={working} onClick={p.onDelete}>
              {p.busy === 'delete' ? 'Eliminazione…' : 'Elimina'}
            </button>
            <button type="button" className={secondaryButton} onClick={() => p.onAskDelete(false)}>Annulla</button>
          </div>
        </div>
      )}
    </div>
  )
}
