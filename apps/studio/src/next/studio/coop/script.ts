// What a recorded cooperation session holds (VP-08 candidate). SIMULATED: no voice model runs in this pilot, so what
// Sophia says, the pin she proposes and the edit she makes in the background come from a recording, as beats at moments
// of the session's live time. Pure.
import { heard, resume, tick, type Session, type Terms } from './session.ts'

export type Beat =
  | { readonly at: number; readonly kind: 'say'; readonly words: string }
  /** What the person says, in the recording: a turn of the talk like hers. */
  | { readonly at: number; readonly kind: 'you'; readonly words: string }
  /** One thing she does while she edits in the background, in a few words. Without an edit under way it is nothing. */
  | { readonly at: number; readonly kind: 'step'; readonly words: string; readonly does: Does }
  /** She proposes a pin on an element: nothing is pinned until the person confirms. */
  | { readonly at: number; readonly kind: 'propose'; readonly elementId: string; readonly words: string }
  /**
   * She starts a new version in the background, from the comments on what is on screen: `words` is what she says as she
   * starts, `otherwise` what she says where there is no comment to make one from, and then she starts nothing.
   */
  | { readonly at: number; readonly kind: 'editing'; readonly words?: string; readonly otherwise?: string }
  /** The version she was making is due: `words` is what she says once it is there. */
  | { readonly at: number; readonly kind: 'ready'; readonly words?: string }

/** What kind of thing a step of her work is: it picks the sign drawn beside its words. */
export type Does = 'reading' | 'editing' | 'checking'
const DOES = ['reading', 'editing', 'checking'] as const satisfies readonly Does[]
/** The kind a step names, or editing where it names none: a step with no kind is still a step. */
const doesOf = (value: unknown): Does => DOES.find((does) => does === value) ?? 'editing'

export const BEATS_MOST = 60
const WORDS_MOST = 300
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= WORDS_MOST

const moment = (at: unknown): at is number => typeof at === 'number' && Number.isFinite(at) && at > 0

/** The words under a key, or nothing where they are not words: for what a beat may leave unsaid. */
const said = (value: object, key: 'words' | 'otherwise'): { [k in typeof key]?: string } => {
  const words: unknown = Reflect.get(value, key)
  return text(words) ? { [key]: words } : {}
}

function readBeat(value: unknown): Beat | null {
  if (typeof value !== 'object' || value === null) return null
  const at: unknown = Reflect.get(value, 'at')
  const kind: unknown = Reflect.get(value, 'kind')
  if (!moment(at)) return null
  if (kind === 'editing') return { at, kind, ...said(value, 'words'), ...said(value, 'otherwise') }
  if (kind === 'ready') return { at, kind, ...said(value, 'words') }
  const words: unknown = Reflect.get(value, 'words')
  const elementId: unknown = Reflect.get(value, 'elementId')
  if (!text(words)) return null
  if (kind === 'step') return { at, kind, words, does: doesOf(Reflect.get(value, 'does')) }
  if (kind === 'say' || kind === 'you') return { at, kind, words }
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

/**
 * Whether anything is said among these beats, by her or by the person: a proposal is spoken too, and so is the start of
 * an edit. A step of her work is done, not said, and breaks no quiet.
 */
export const spoken = (beats: readonly Beat[]): boolean =>
  beats.some(
    (b) =>
      b.kind === 'say' ||
      b.kind === 'you' ||
      b.kind === 'propose' ||
      (b.kind === 'editing' && (b.words ?? b.otherwise)),
  )

/**
 * The script as a session that starts after `playedMs` of it finds it: a recording is played once, so a session started
 * again goes on from where the last one stopped, and what was said, proposed or made is not said, proposed or made twice.
 */
export const leftOf = (script: readonly Beat[], playedMs: number): Beat[] =>
  script.filter((beat) => beat.at > playedMs).map((beat) => ({ ...beat, at: beat.at - playedMs }))

/** What she says as she comes to the moment of an edit: her words for starting one, or for having nothing to start from. */
export const editingWords = (beat: Extract<Beat, { kind: 'editing' }>, starts: boolean): string | null =>
  (starts ? beat.words : beat.otherwise) ?? null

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
