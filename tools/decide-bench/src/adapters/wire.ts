// What both remote adapters share: the fixed words that explain the signals (the same for every provider, and never
// holding an expected answer), the size limit that bounds what one call can cost, and one way to post JSON. An HTTP
// failure carries the status and a short piece of the reply; the caller withholds keys before it is shown.
import type { DecideInput } from '../../../../apps/studio/src/next/decide/port.ts'

/** Fixed before any held-out case is run (07 §3). */
export const LEGEND = [
  'You help order and shape the cards on one person\u2019s Home in a team workspace.',
  'You are given structured signals only, never message text.',
  'Use "order": each entry is a waiting item, keyed by its id (the id starts with its kind). Its value reads',
  'e = minutes until it expires (- for none, negative when already past), w = minutes it has waited,',
  'b = 1 when it blocks other people, m = 1 when it is this person\u2019s own, a = events in its project in the last day.',
  'Use "weight": a new design version is ready. hasPreview, changedElements, firstVersion, beside (other cards',
  'on screen) and phone describe it. A media card shows the preview large; a sentence card stays small.',
  'Use "followup": a version was just approved. latest (it is the newest version), openPins (unresolved comments),',
  'buildRunning, mine (this person approved it), minutesSince (the approval) and quotaLeft (percent, or null) describe it.',
].join(' ')

/** The longest request text an adapter sends. With the legend it bounds the input tokens of one call. */
export const MAX_REQUEST_CHARS = 4000

export class RequestTooLongError extends Error {
  constructor(length: number) {
    super(`a request of ${String(length)} characters is over the limit of ${String(MAX_REQUEST_CHARS)}`)
    this.name = 'RequestTooLongError'
  }
}

/** The context as compact JSON, refused when it is longer than one call is budgeted for. */
export function signalsText(context: DecideInput['context']): string {
  const text = JSON.stringify(context)
  if (text.length > MAX_REQUEST_CHARS) throw new RequestTooLongError(text.length)
  return text
}

export class HttpError extends Error {
  readonly status: number
  constructor(status: number, excerpt: string) {
    super(`HTTP ${String(status)}: ${excerpt}`)
    this.name = 'HttpError'
    this.status = status
  }
}

export type Fetch = typeof fetch

/** Posts JSON and returns the parsed reply. The headers are never part of an error. */
export async function postJson(
  send: Fetch,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: unknown,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await send(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  })
  const text = await response.text()
  if (!response.ok) throw new HttpError(response.status, text.slice(0, 160))
  const parsed: unknown = JSON.parse(text)
  return parsed
}
