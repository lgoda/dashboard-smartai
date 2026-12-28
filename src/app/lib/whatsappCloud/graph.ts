/**
 * Client minimo per la Graph API di Meta (WhatsApp Cloud API).
 * Portato da zenith-book: stessa versione, stesso timeout, risultato discriminato.
 */

export const GRAPH_VERSION = 'v26.0'
/** Embedded Signup con la coesistenza attiva di default. */
export const EMBEDDED_SIGNUP_VERSION = 'v5'

const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`
const TIMEOUT_MS = 10_000

export type MetaEnv = {
  appId: string
  appSecret: string
  embeddedSignupConfigId: string
  webhookVerifyToken: string
}

/** Tutte e quattro o niente: senza una sola, l'integrazione e' spenta. */
export function readMetaEnv(env: Record<string, string | undefined> = process.env): MetaEnv | null {
  const appId = env.NEXT_PUBLIC_META_APP_ID?.trim()
  const appSecret = env.META_APP_SECRET?.trim()
  const embeddedSignupConfigId = env.NEXT_PUBLIC_META_ES_CONFIG_ID?.trim()
  const webhookVerifyToken = env.META_WEBHOOK_VERIFY_TOKEN?.trim()
  if (!appId || !appSecret || !embeddedSignupConfigId || !webhookVerifyToken) return null
  return { appId, appSecret, embeddedSignupConfigId, webhookVerifyToken }
}

export type GraphError = {
  httpStatus: number | null
  metaCode: number | null
  metaSubcode: number | null
  /** Testo di Meta, per i log e per gli errori di validazione dei template. */
  message: string
}

export type GraphResult<T> = { ok: true; data: T } | { ok: false; error: GraphError }

/** Risposta 4xx di Meta: ripetere la stessa richiesta non cambia l'esito. Rete e 5xx sono passeggeri. */
export const isDefinitive = (error: GraphError) => error.httpStatus !== null && error.httpStatus >= 400 && error.httpStatus < 500

export const describeGraphError = (error: GraphError) => `${error.metaCode ?? error.httpStatus ?? 'rete'} ${error.message}`

type MetaErrorBody = {
  error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number; error_data?: { details?: string } }
}

function graphError(payload: unknown, httpStatus: number | null, fallback: string): GraphError {
  const error = (payload as MetaErrorBody | null)?.error
  return {
    httpStatus,
    metaCode: typeof error?.code === 'number' ? error.code : null,
    metaSubcode: typeof error?.error_subcode === 'number' ? error.error_subcode : null,
    message: error?.error_user_msg || error?.error_data?.details || error?.message || fallback,
  }
}

export async function graphFetch<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'DELETE'; token?: string; query?: Record<string, string>; body?: unknown } = {}
): Promise<GraphResult<T>> {
  const url = new URL(`${GRAPH_BASE}${path}`)
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v)

  // Un modulo (caricamento di un file) porta da se' il suo Content-Type con il separatore delle parti.
  const form = init.body instanceof FormData
  let response: Response
  try {
    response = await fetch(url, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.body && !form ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    return { ok: false, error: graphError(null, null, 'Meta non risponde.') }
  }

  const text = await response.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!response.ok) return { ok: false, error: graphError(payload, response.status, `Meta ha risposto ${response.status}.`) }
  return { ok: true, data: (payload ?? {}) as T }
}
