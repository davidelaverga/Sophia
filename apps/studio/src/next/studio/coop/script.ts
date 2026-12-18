// What a recorded cooperation session holds (VP-08 candidate). SIMULATED: no voice model runs in this pilot, so what
// Sophia says, the pin she proposes and the edit she makes in the background come from a recording, as beats at moments
// of the session's live time. Pure.
import { heard, resume, tick, type Session, type Terms } from './session.ts'

export type Beat =
  | { readonly at: number; readonly kind: 'say'; readonly words: string }
  /** She proposes a pin on an element: nothing is pinned until the person confirms. */
  | { readonly at: number; readonly kind: 'propose'; readonly elementId: string; readonly words: string }
  /** She starts a new version in the background. */
  | { readonly at: number; readonly kind: 'editing' }
  /** The version she was making is due. */
  | { readonly at: number; readonly kind: 'ready' }

export const BEATS_MOST = 60
const WORDS_MOST = 300
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= WORDS_MOST

const moment = (at: unknown): at is number => typeof at === 'number' && Number.isFinite(at) && at > 0

function readBeat(value: unknown): Beat | null {
  if (typeof value !== 'object' || value === null) return null
  const get = (key: string): unknown => Reflect.get(value, key)
  const [at, kind, words, elementId] = [get('at'), get('kind'), get('words'), get('elementId')]
  if (!moment(at)) return null
  if (kind === 'editing' || kind === 'ready') return { at, kind }
  if (!text(words)) return null
  if (kind === 'say') return { at, kind, words }
  return kind === 'propose' && text(elementId) ? { at, kind, elementId, words } : null
}

/** A script as read, in the order of its moments: what is not a beat is left out. */
export function readScript(value: unknown): Beat[] {
  if (!Array.isArray(value)) return []
  return value
    .slice(0, BEATS_MOST)
    .flatMap((item) => readBeat(item) ?? [])
    .toSorted((a, b) => a.at - b.at)
}

/** The beats that fall after `from` and up to `to`, each exactly once as live time passes. */
export const due = (script: readonly Beat[], from: number, to: number): Beat[] =>
  script.filter((beat) => beat.at > from && beat.at <= to)

/** Whether anything is said among these beats: a proposal is spoken too. */
export const spoken = (beats: readonly Beat[]): boolean => beats.some((b) => b.kind === 'say' || b.kind === 'propose')

/** What she last said by this moment of live time; null before she has spoken. */
export function captionAt(script: readonly Beat[], liveMs: number): string | null {
  const said = script.filter((b) => b.kind === 'say' && b.at <= liveMs).at(-1)
  return said?.kind === 'say' ? said.words : null
}

/**
 * A stretch of time passing over a live session and its script, however long the stretch: each beat falls due at its
 * own moment, what is said starts the quiet over, and a pause or the end stops the clock where it happened, so what
 * comes after waits. A line due at the very moment the quiet would pause it is said, and the session goes on.
 */
export function advance(session: Session, dtMs: number, terms: Terms, script: readonly Beat[]) {
  let s = session
  let left = dtMs
  const ran: Beat[] = []
  while (left > 0 && s.phase === 'live') {
    const from = s.liveMs
    const next = script.find((beat) => beat.at > from)
    const span = next ? Math.min(left, next.at - from) : left
    const stepped = tick(s, span, terms)
    const beats = due(script, from, stepped.liveMs)
    s = spoken(beats) && stepped.phase !== 'ended' ? heard(resume(stepped)) : stepped
    ran.push(...beats)
    left -= span
  }
  return { session: s, beats: ran }
}
