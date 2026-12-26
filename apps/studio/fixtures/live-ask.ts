// What the live space (live-self.ts) asks of the server on this computer (live/server.mjs): what was meant, the letter, and the voice.
import type { Paragraph } from '../src/next/self/things/letter.ts'
import type { Who } from '../src/next/self/types.ts'

export interface Line {
  who: Who
  text: string
}
export interface Turn {
  id: string
  text: string
}
export type Does =
  | 'talk'
  | 'write'
  | 'change'
  | 'take_out'
  | 'keep_idea'
  | 'undo'
  | 'show'
  | 'close'
  | 'stop'
  | 'go_on'
  | 'remember'
  | 'no'
  | 'elsewhere'
export interface Decided {
  action: Does
  sure: number
  /** There is something to write from: they said what it should say. */
  enough: boolean
  part: string | null
  answer: number | null
}
export interface Changed {
  /** All of it as it has to stand, from the top. */
  paragraphs: readonly Paragraph[]
  /** It is what they asked for; looked at by another than who wrote it. */
  done: boolean
  /** What is different, and never more than is so. */
  said: string
}
interface Answers {
  decide: Decided
  write: { name: string; paragraphs: readonly Paragraph[] }
  change: Changed
  answer: { text: string }
  note: { text: string }
  voice: { sdp: string; call: string }
  goes: { ok: boolean; known: boolean }
  ended: object
  keep: { name: string }
}

declare global {
  interface Window {
    /** The browser's own, from before the fixture took its place (vite.live.config.ts). */
    sophiaLiveFetch?: typeof fetch
  }
}

/** The server of this test said why it can't, in its own words. */
export class Refused extends Error {}
/** How long each may take before it counts as broken off. */
const PATIENCE = {
  decide: 9000,
  write: 60_000,
  change: 60_000,
  answer: 45_000,
  note: 12_000,
  voice: 20_000,
  goes: 8000,
}
const isTimed = (what: string): what is keyof typeof PATIENCE => what in PATIENCE

export async function ask<What extends keyof Answers>(
  what: What,
  body: object,
  signal?: AbortSignal,
): Promise<Answers[What]> {
  const until = AbortSignal.timeout(isTimed(what) ? PATIENCE[what] : 10_000)
  const r = await (window.sophiaLiveFetch ?? fetch)(`/live/${what}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, until]) : until,
    keepalive: what === 'ended',
  })
  // The server is this repository's own (live/server.mjs), and answers in this shape.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test tool with one server, next to it
  const answer = (await r.json()) as Answers[What] & { error?: string }
  if (!r.ok) throw new Refused(answer.error ?? 'It didn’t say why')
  return answer
}

/** Why it failed, as it can be said to anyone. */
export function whyOf(e: unknown): string {
  if (e instanceof Refused) {
    if (e.message.includes('spending limit'))
      return 'The spending limit of this test is reached. Start it again to go on.'
    if (/ 401\b/u.test(e.message))
      return 'OpenAI didn’t accept the key. Start the test again and type the key once more.'
    if (/ (?:429|5\d\d)\b/u.test(e.message)) return 'The service she uses is too busy just now, twice in a row.'
    return 'The service she uses broke off before she had finished.'
  }
  if (e instanceof DOMException && e.name === 'TimeoutError') return 'It took too long, so she stopped waiting.'
  return navigator.onLine ? 'The program of this test on your computer doesn’t answer.' : 'You’re offline.'
}
