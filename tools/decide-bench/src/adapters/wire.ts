// What both remote adapters share: the fixed words that explain the signals (the same for every provider, and never
// holding an expected answer), the size limit that bounds what one call can cost, and one way to post JSON. An HTTP
// failure carries the status and the provider's error type only, never a piece of the reply's text.
import type { DecideInput } from '../../../../apps/studio/src/next/decide/port.ts'
import { isRecord } from '../shape.ts'

/** Fixed before any held-out case is run (07 §3). */
export const LEGEND = [
  'You help order and shape the cards on one person\u2019s Home in a team workspace.',
  'You are given structured signals only, never message text.',
  'Use "order": the lead card is already chosen. The entries c0, c1 and so on are the items waiting behind it. For each,',
  'kind is what it is (guest: someone waiting to be let into a meeting; decision: a decision to take; permission: a permission asked for;',
  'version-ready: a finished result to look at; approval-wanted: a version waiting for approval; mention: named in a message;',
  'reply: an answer from Sophia; build-stage: a Build moved on; room-live: a meeting is on now), waitMin is minutes it has waited,',
  'expiresMin is minutes until it expires (null for none, negative when already past), blocks is whether it holds other people up,',
  'mine is whether it is this person\u2019s own, role is their role in the project and live whether its meeting is on now.',
  'The questions ask which item goes in each place beside the lead, first to last; name a different item for each.',
  'Use "weight": a new design version is ready. hasPreview, changedElements, firstVersion, beside (other cards',
  'on screen) and phone describe it. A media card shows the preview large; a sentence card stays small.',
  'Use "followup": a version was just approved. latest (it is the newest version), openPins (unresolved comments),',
  'buildRunning, mine (this person approved it), minutesSince (the approval) and quotaLeft (percent, or null) describe it.',
].join(' ')

/**
 * The owner's order in his own words (19 December 2026), and nothing read off his labels: the labels are what a run is
 * held against. An adapter with it and one without are both run, so the report shows what the words are worth.
 */
export const GUIDANCE = [
  'What this team prefers for "order": a meeting that is waiting comes first, then whatever needs a decision,',
  'then approving a permission that was asked for, then showing the result of work.',
  'This is a preference, not a rule: how long something has waited, when it expires and whom it holds up can outweigh it.',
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
  constructor(status: number, type: string | null) {
    super(`HTTP ${String(status)}${type === null ? '' : ` (${type})`}`)
    this.name = 'HttpError'
    this.status = status
  }
}

/** The provider's error type when the reply names one as a short identifier; nothing else of the reply is kept. */
function errorType(text: string): string | null {
  try {
    const parsed: unknown = JSON.parse(text)
    const error = isRecord(parsed) ? parsed.error : null
    const type = isRecord(error) ? error.type : isRecord(parsed) ? parsed.type : null
    return typeof type === 'string' && /^[a-z_]{1,40}$/.test(type) ? type : null
  } catch {
    return null
  }
}

/** A token count a reply reports, or null when the field is missing or not a count. */
export const tokenCount = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null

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
  if (!response.ok) throw new HttpError(response.status, errorType(text))
  const parsed: unknown = JSON.parse(text)
  return parsed
}
