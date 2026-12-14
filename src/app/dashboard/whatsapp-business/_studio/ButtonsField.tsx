'use client'

import { LIMITS, OPTOUT_LABEL, type TemplateButton, type TemplateContent } from '@/app/lib/whatsappCloud/templateContent'
import { dangerButton, inputClass, secondaryButton } from '../ui'
import { FieldShell, Problems, type ProblemsOf, type Update } from './fields'

/** Pulsanti: risposte rapide, link (con la fine dell'indirizzo variabile), chiamata e disiscrizione in un clic. */

const KIND_LABEL: Record<TemplateButton['type'], string> = {
  quick_reply: 'Risposta rapida',
  optout: 'Disiscrizione',
  url: 'Link',
  phone: 'Chiamata',
}

const NEW_BUTTON: Record<TemplateButton['type'], TemplateButton> = {
  quick_reply: { type: 'quick_reply', text: '' },
  optout: { type: 'optout', text: OPTOUT_LABEL },
  url: { type: 'url', text: 'Apri il sito', url: 'https://', variable: null },
  phone: { type: 'phone', text: 'Chiamaci', phone: '+39 ' },
}

type Props = { content: TemplateContent; update: Update; disabled: boolean; problems: ProblemsOf }

function freeLinkName(content: TemplateContent): string {
  for (let code = 97; code <= 122; code++) {
    const name = `link_${String.fromCharCode(code)}`
    if (!content.variables.some((v) => v.name === name)) return name
  }
  return 'link_z'
}

export function ButtonsField({ content, update, disabled, problems }: Props) {
  const buttons = content.buttons
  const count = (type: TemplateButton['type']) => buttons.filter((b) => b.type === type).length
  const full = buttons.length >= LIMITS.buttons
  const canAdd: Record<TemplateButton['type'], boolean> = {
    quick_reply: !full,
    optout: !full && count('optout') === 0,
    url: !full && count('url') < LIMITS.urlButtons,
    phone: !full && count('phone') < LIMITS.phoneButtons,
  }

  const change = (index: number, button: TemplateButton) =>
    update((c) => ({ ...c, buttons: c.buttons.map((b, i) => (i === index ? button : b)) }))

  function remove(index: number) {
    update((c) => {
      const gone = c.buttons[index]
      const variable = gone?.type === 'url' ? gone.variable : null
      return { ...c, buttons: c.buttons.filter((_, i) => i !== index), variables: variable ? c.variables.filter((v) => v.name !== variable) : c.variables }
    })
  }

  function toggleVariable(index: number, on: boolean) {
    update((c) => {
      const button = c.buttons[index]
      if (button?.type !== 'url') return c
      if (!on) {
        return {
          ...c,
          buttons: c.buttons.map((b, i) => (i === index ? { ...button, variable: null } : b)),
          variables: c.variables.filter((v) => v.name !== button.variable),
        }
      }
      const name = freeLinkName(c)
      return {
        ...c,
        buttons: c.buttons.map((b, i) => (i === index ? { ...button, variable: name } : b)),
        variables: [...c.variables, { name, source: 'custom', example: '', fallback: '' }],
      }
    })
  }

  return (
    <FieldShell
      label="Pulsanti"
      hint={`Facoltativi, al massimo ${LIMITS.buttons}. Su WhatsApp le risposte rapide compaiono prima dei link e della chiamata.`}
      problems={problems('buttons')}
    >
      {buttons.length > 0 && (
        <ul className="space-y-2">
          {buttons.map((button, index) => (
            <li key={index} className="p-3 rounded-lg border border-[var(--line)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--mute)]">{KIND_LABEL[button.type]}</span>
                <button type="button" className={dangerButton} disabled={disabled} onClick={() => remove(index)}>Togli</button>
              </div>
              {button.type === 'optout' ? (
                <p className="text-sm text-[var(--text)]">
                  «{OPTOUT_LABEL}»: chi lo preme entra nella lista di esclusione e non riceve più messaggi Marketing.
                </p>
              ) : (
                <input
                  aria-label={`Scritta del pulsante ${index + 1}`}
                  value={button.text}
                  disabled={disabled}
                  onChange={(e) => change(index, { ...button, text: e.target.value })}
                  placeholder={`Scritta, al massimo ${LIMITS.buttonText} caratteri`}
                  className={inputClass}
                />
              )}
              {button.type === 'url' && (
                <>
                  <input
                    aria-label={`Indirizzo del pulsante ${index + 1}`}
                    value={button.url}
                    disabled={disabled}
                    onChange={(e) => change(index, { ...button, url: e.target.value })}
                    placeholder="https://www.sito.it/pagina"
                    inputMode="url"
                    className={inputClass}
                  />
                  <label className="flex items-center gap-2 text-xs text-[var(--mute)]">
                    <input type="checkbox" checked={!!button.variable} disabled={disabled} onChange={(e) => toggleVariable(index, e.target.checked)} />
                    Aggiungi in fondo all&apos;indirizzo una parte diversa per ogni contatto
                    {button.variable && <span className="font-mono">{`{{${button.variable}}}`}</span>}
                  </label>
                </>
              )}
              {button.type === 'phone' && (
                <input
                  aria-label={`Numero del pulsante ${index + 1}`}
                  value={button.phone}
                  disabled={disabled}
                  onChange={(e) => change(index, { ...button, phone: e.target.value })}
                  placeholder="+39 02 1234567"
                  inputMode="tel"
                  className={inputClass}
                />
              )}
              <Problems list={problems(`button:${index}`)} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(NEW_BUTTON) as Array<TemplateButton['type']>).map((type) => (
          <button
            key={type}
            type="button"
            className={secondaryButton}
            disabled={disabled || !canAdd[type]}
            onClick={() => update((c) => ({ ...c, buttons: [...c.buttons, NEW_BUTTON[type]] }))}
          >
            + {KIND_LABEL[type]}
          </button>
        ))}
      </div>
    </FieldShell>
  )
}
