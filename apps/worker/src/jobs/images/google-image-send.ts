// Sends one image request and says truthfully what is known afterwards. A request that never left is `not_sent`
// (safe to retry). An HTTP answer is definite: Google read the request and either answered or refused it. A request
// that left but got no readable answer (timeout, reset, a body that is not JSON) is `uncertain`: Google may have run
// and billed it, so the caller records the uncertainty instead of retrying blindly (architecture 07 §5).
import { GOOGLE_INTERACTIONS_URL } from './google-image.ts'

export type SendResult =
  | { readonly kind: 'answered'; readonly answer: unknown; readonly elapsedMs: number }
  | {
      readonly kind: 'http_error'
      readonly status: number
      readonly message: string | null
      readonly elapsedMs: number
    }
  | { readonly kind: 'uncertain'; readonly reason: 'timeout' | 'network' | 'unreadable'; readonly elapsedMs: number }
  | { readonly kind: 'not_sent'; readonly reason: 'stopped' }

export interface SendOptions {
  readonly apiKey: string
  readonly body: Record<string, unknown>
  readonly timeoutMs: number
  readonly stop?: AbortSignal
  readonly fetch?: typeof fetch
  readonly now?: () => number
}

/** Google's error message, kept short: it can quote the request, so it is never stored whole. */
function errorMessage(answer: unknown): string | null {
  if (typeof answer !== 'object' || answer === null || !('error' in answer)) return null
  const error: unknown = answer.error
  if (typeof error !== 'object' || error === null || !('message' in error)) return null
  return typeof error.message === 'string' ? error.message.slice(0, 300) : null
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  return JSON.parse(text)
}

export async function sendGoogleImage(options: SendOptions): Promise<SendResult> {
  const now = options.now ?? Date.now
  if (options.stop?.aborted) return { kind: 'not_sent', reason: 'stopped' }
  const started = now()
  const elapsed = () => now() - started
  const signal = AbortSignal.any([AbortSignal.timeout(options.timeoutMs), ...(options.stop ? [options.stop] : [])])
  let response: Response
  try {
    response = await (options.fetch ?? fetch)(GOOGLE_INTERACTIONS_URL, {
      method: 'POST',
      redirect: 'error',
      headers: { 'x-goog-api-key': options.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(options.body),
      signal,
    })
  } catch (err: unknown) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError'
    return { kind: 'uncertain', reason: timedOut ? 'timeout' : 'network', elapsedMs: elapsed() }
  }
  try {
    const answer = await readJson(response)
    if (!response.ok)
      return { kind: 'http_error', status: response.status, message: errorMessage(answer), elapsedMs: elapsed() }
    return { kind: 'answered', answer, elapsedMs: elapsed() }
  } catch {
    // An unreadable body after an HTTP error is still a definite refusal; after a 2xx the outcome is unknown.
    if (!response.ok) return { kind: 'http_error', status: response.status, message: null, elapsedMs: elapsed() }
    return { kind: 'uncertain', reason: 'unreadable', elapsedMs: elapsed() }
  }
}
