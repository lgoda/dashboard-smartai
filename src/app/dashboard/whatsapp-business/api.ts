/** Chiamate alle rotte WhatsApp Business dal browser, sempre col token della sessione. */

const UNAVAILABLE = 'Servizio non disponibile al momento: riprovare tra qualche minuto.'
const OFFLINE = 'Connessione non riuscita: verificare la rete e riprovare.'

/** Errore con il testo italiano restituito dalla rotta e il suo codice, se c'e'. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null) {
    super(message)
  }
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }

export async function api<T>(accessToken: string, path: string, options: Options = {}): Promise<T> {
  const hasBody = options.body !== undefined
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
    body: hasBody ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  }).catch(() => {
    throw new ApiError(OFFLINE, 0, null)
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : UNAVAILABLE
    throw new ApiError(message, res.status, typeof data?.code === 'string' ? data.code : null)
  }
  return data as T
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : UNAVAILABLE)

/** Evento della finestra: gli avvisi sono cambiati, la navigazione ricarica il conteggio. */
export const ALERTS_CHANGED = 'whatsapp-alerts-changed'
