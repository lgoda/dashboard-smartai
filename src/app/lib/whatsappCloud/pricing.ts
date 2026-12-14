/**
 * Listino di Meta per l'Italia, per messaggio template. La dashboard stima e conta, non addebita. Da aggiornare con
 * un rilascio quando Meta cambia le tariffe (primo giorno di gennaio, aprile, luglio, ottobre, con un mese di
 * preavviso). Dal 1 ottobre 2026 anche l'Utilita' dentro le 24 ore si paga.
 */

export type PricedCategory = 'MARKETING' | 'UTILITY'

export const PRICE_LIST = {
  country: 'IT',
  currency: 'EUR',
  validFrom: '2026-10-01',
  perMessage: { MARKETING: 0.0658, UTILITY: 0.0248 } as Record<PricedCategory, number>,
}

/** Tariffa per un messaggio della categoria, o null per categorie fuori listino (autenticazione, sconosciute). */
export function pricePerMessage(category: string | null | undefined): number | null {
  if (category === 'MARKETING' || category === 'UTILITY') return PRICE_LIST.perMessage[category]
  return null
}

/** Stima in euro per un numero di messaggi, o null se la categoria non e' nel listino. */
export function estimateCost(category: string | null | undefined, messages: number): number | null {
  const price = pricePerMessage(category)
  return price === null ? null : Math.round(price * messages * 10000) / 10000
}
