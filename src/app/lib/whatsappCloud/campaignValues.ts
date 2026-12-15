/**
 * Le variabili del template in una campagna: per ognuna una fonte (dato del contatto, colonna dell'import o testo
 * fisso) e un valore di riserva quando il dato manca. Usato dal motore per inviare e dal browser per l'anteprima.
 * Puro: nessun accesso a rete o database.
 */

export type VariableSource = 'full_name' | 'first_name' | 'last_name' | 'phone' | 'column' | 'fixed'
export type VariableMapping = { source: VariableSource; column?: string | null; value?: string | null; fallback?: string | null }
export type VariableMap = Record<string, VariableMapping>
export type Slot = { name: string; label: string }

export type RecipientData = {
  phone_e164: string
  full_name: string | null
  first_name: string | null
  last_name: string | null
  data: Record<string, unknown> | null
}

export const SOURCE_LABELS: Record<VariableSource, string> = {
  full_name: 'Nome e cognome',
  first_name: 'Nome',
  last_name: 'Cognome',
  phone: 'Telefono',
  column: "Colonna dell'import",
  fixed: 'Testo fisso',
}

const SOURCES = Object.keys(SOURCE_LABELS) as VariableSource[]

/** Meta rifiuta a capo, tabulazioni e spazi multipli nei parametri. */
const clean = (value: unknown) => (value === null || value === undefined ? '' : String(value)).replace(/\s+/g, ' ').trim()

export function fullName(r: RecipientData): string {
  return clean(r.full_name) || clean([r.first_name, r.last_name].filter(Boolean).join(' '))
}

function rawValue(mapping: VariableMapping, r: RecipientData): string {
  switch (mapping.source) {
    case 'full_name':
      return fullName(r)
    case 'first_name':
      return clean(r.first_name) || clean(r.full_name).split(' ')[0]
    case 'last_name':
      return clean(r.last_name)
    case 'phone':
      return clean(r.phone_e164)
    case 'column':
      return mapping.column ? clean(r.data?.[mapping.column]) : ''
    case 'fixed':
      return clean(mapping.value)
  }
}

/** I valori da inviare, con la riserva dove il dato manca, e le variabili rimaste vuote. */
export function campaignValues(map: VariableMap, slots: Slot[], r: RecipientData): { values: Record<string, string>; missing: string[] } {
  const values: Record<string, string> = {}
  const missing: string[] = []
  for (const slot of slots) {
    const mapping = map[slot.name]
    const value = (mapping ? rawValue(mapping, r) : '') || clean(mapping?.fallback)
    if (value) values[slot.name] = value
    else missing.push(slot.label)
  }
  return { values, missing }
}

/** Le variabili non collegate o senza riserva: impediscono il lancio (AC4). */
export function mappingProblems(map: VariableMap, slots: Slot[]): string[] {
  const problems: string[] = []
  for (const slot of slots) {
    const m = map[slot.name]
    if (!m || !SOURCES.includes(m.source)) problems.push(`«${slot.label}» non è collegata a un dato.`)
    else if (m.source === 'fixed' && !clean(m.value)) problems.push(`«${slot.label}»: scrivi il testo fisso.`)
    else if (m.source === 'column' && !clean(m.column)) problems.push(`«${slot.label}»: scegli la colonna dell'import.`)
    else if (m.source !== 'fixed' && !clean(m.fallback)) problems.push(`«${slot.label}»: manca il valore di riserva.`)
  }
  return problems
}

/** Solo fonti note e testi ripuliti, per salvare ciò che arriva dal browser. */
export function sanitizeMap(value: unknown, slots: Slot[]): VariableMap {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, Record<string, unknown>>
  const map: VariableMap = {}
  for (const slot of slots) {
    const m = input[slot.name]
    if (!m || !SOURCES.includes(m.source as VariableSource)) continue
    map[slot.name] = {
      source: m.source as VariableSource,
      column: m.source === 'column' ? clean(m.column).slice(0, 200) || null : null,
      value: m.source === 'fixed' ? clean(m.value).slice(0, 500) || null : null,
      fallback: clean(m.fallback).slice(0, 500) || null,
    }
  }
  return map
}
