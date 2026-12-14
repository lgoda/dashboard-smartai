/**
 * Parole di disiscrizione e testo di conferma. Conta solo il messaggio intero: "non fare stop alla consegna" non
 * e' una disiscrizione. Puro: nessun accesso a rete o database.
 */

import { OPTOUT_LABEL } from './templateContent'

/** Comprende la scritta del pulsante di disiscrizione dei template dello studio (spec template, Assumption 9). */
export const DEFAULT_OPTOUT_KEYWORDS = ['STOP', 'BASTA', 'CANCELLAMI', 'DISISCRIVIMI', 'NON SCRIVETEMI', 'UNSUBSCRIBE', OPTOUT_LABEL]

export const DEFAULT_OPTOUT_CONFIRMATION = 'Richiesta ricevuta: da ora non riceverà più messaggi promozionali da questo numero.'

/** Maiuscole, senza accenti, punteggiatura ed emoji, spazi singoli. */
export function normalizeKeyword(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function isOptOutText(text: string | null | undefined, extraKeywords: readonly string[] = []): boolean {
  if (!text) return false
  const normalized = normalizeKeyword(text)
  if (!normalized) return false
  return [...DEFAULT_OPTOUT_KEYWORDS, ...extraKeywords].some((keyword) => normalizeKeyword(keyword) === normalized)
}
