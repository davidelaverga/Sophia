// What the live space (live-self.ts) asks of the server on this computer (live/server.mjs): what was meant, the letter, and the voice.
import type { Paragraph } from '../src/next/self/things/letter.ts'
import type { Who } from '../src/next/self/types.ts'
import type { Words } from './live-words.ts'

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
  | 'picture'
  | 'onto'
  | 'turn'
  | 'words'
  | 'both'
  | 'mail'
  | 'no'
  | 'elsewhere'
export interface Decided {
  action: Does
  sure: number
  /** There is something to write from: they said what it should say. */
  enough: boolean
  part: string | null
  answer: number | null
  /** They have come to the end of what they are saying. */
  finished: boolean
  /** The part only has to stand there, by its number from the top, with no word changed; null for anything else. */
  place: number | null
  /** The picture they want is for the text that is there. */
  on: boolean
}
export interface Scene {
  name: string
  /** What will be in it, for whoever doesn't see it. */
  says: string
  paint: string
  words: string
  /** Another picture, and not the one that is there with something different. */
  anew: boolean
}
export interface Lettering extends Words {
  /** What is different now. */
  said: string
}
/** What the mail needs besides the card. */
export interface Mail {
  subject: string
  name: string
  /** Only addresses they said themselves. */
  to: readonly string[]
  /** Names that were heard, and could be spelled otherwise. */
  heard: readonly string[]
  /** Whether there is anything here it could go out with. */
  sends: boolean
}
export interface Sent {
  sent: number
  failed: readonly { address: string; why: string }[]
  /** Where it is kept, where nothing could be sent. */
  file: string | null
}
export interface Seen {
  says: string
  asked: boolean
  missing: string
  faults: string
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
  means: { part: string | null }
  moved: { done: boolean; said: string }
  scene: Scene
  seen: Seen
  lettering: Lettering
  mail: Mail
  send: Sent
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
  means: 4000,
  moved: 8000,
  scene: 45_000,
  seen: 20_000,
  paint: 150_000,
  lettering: 15_000,
  mail: 15_000,
  send: 40_000,
  goes: 8000,
}
const isTimed = (what: string): what is keyof typeof PATIENCE => what in PATIENCE

function posts(what: string, body: object, signal?: AbortSignal): Promise<Response> {
  const until = AbortSignal.timeout(isTimed(what) ? PATIENCE[what] : 10_000)
  return (window.sophiaLiveFetch ?? fetch)(`/live/${what}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, until]) : until,
    keepalive: what === 'ended',
  })
}
export async function ask<What extends keyof Answers>(
  what: What,
  body: object,
  signal?: AbortSignal,
): Promise<Answers[What]> {
  const r = await posts(what, body, signal)
  // The server is this repository's own (live/server.mjs), and answers in this shape.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test tool with one server, next to it
  const answer = (await r.json()) as Answers[What] & { error?: string }
  if (!r.ok) throw new Refused(answer.error ?? 'It didn’t say why')
  return answer
}

/** A picture, as base64; what there is of it on the way is given to `came`. */
export async function paints(
  body: { paint: string; was: string | null },
  came: (picture: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const r = await posts('paint', body, signal)
  if (!r.body) throw new Refused('It didn’t say why')
  let left = ''
  const takes = (line: string): string | null => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test tool with one server, next to it
    const is = JSON.parse(line) as { comes?: string; picture?: string; error?: string }
    if (is.error !== undefined) throw new Refused(is.error)
    if (is.comes !== undefined) came(is.comes)
    return is.picture ?? null
  }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  for (let some = await reader.read(); !some.done; some = await reader.read()) {
    left += some.value
    const lines = left.split('\n')
    left = lines.pop() ?? ''
    for (const line of lines) if (line !== '') takes(line)
  }
  const picture = left === '' ? null : takes(left)
  if (picture === null) throw new Refused('The picture broke off')
  return picture
}

/** Why it failed, as it can be said to anyone. */
export function whyOf(e: unknown): string {
  if (e instanceof Refused) {
    if (e.message.includes('spending limit'))
      return 'The spending limit of this test is reached. Start it again to go on.'
    if (/ 401\b/u.test(e.message))
      return 'OpenAI didn’t accept the key. Start the test again and type the key once more.'
    if (/paint 400/u.test(e.message))
      return 'The service that paints refused this picture. Another idea for it may work.'
    if (/ (?:429|5\d\d)\b/u.test(e.message)) return 'The service she uses is too busy just now, twice in a row.'
    return 'The service she uses broke off before she had finished.'
  }
  if (e instanceof DOMException && e.name === 'TimeoutError') return 'It took too long, so she stopped waiting.'
  return navigator.onLine ? 'The program of this test on your computer doesn’t answer.' : 'You’re offline.'
}
