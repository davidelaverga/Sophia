// The one question Home asks a decision (GUARANTEES.md 13 and 14): which of these goes in each free place beside the
// lead. The port is wrapped by `guarded`, so the answer comes within the deadline or not at all; the ids offered are the
// only thing it can name. Null means "no decision to trust": late, failed, refused, or answered by the fallback.
import type { Candidate } from '../home/candidates.ts'
import { FALLBACK_ADAPTER, guarded } from './port.ts'
import type { DecidePort, Question } from './port.ts'
import { MAX_SIGNALLED, contextFor } from './signals.ts'
import type { Visit } from './signals.ts'

/** A decision that states less confidence than this is unsure, and none stands. Provisional: the benchmark sets it. */
export const MIN_CONFIDENCE = 0.5

export interface OrderAsk {
  port: DecidePort
  /** The decider runs on this device. One that does not is never told of a private item (guarantee 15). */
  onDevice: boolean
  /** The candidates a decision may move, in the order that stands without it. */
  movable: readonly Candidate[]
  /** How many places beside the lead are free. */
  places: number
  visit: Visit
  now: number
  signal: AbortSignal
}

export const placeQuestion = (place: number, choices: readonly string[]): Question => ({
  type: 'choice',
  id: `place-${String(place)}`,
  prompt: `Which goes in place ${String(place)} beside the lead?`,
  choices,
})

/** The movable ids with those offered in the order decided; one that was not offered keeps the place it stood in. */
function fill(movable: readonly Candidate[], offered: readonly string[], picked: readonly string[]): string[] {
  const ranked = [...new Set([...picked, ...offered])]
  return movable.map((c) => (offered.includes(c.id) ? (ranked.shift() ?? c.id) : c.id))
}

/** The movable ids as a decision orders them (each once), or null when none stands. Never throws. */
export async function askOrder(ask: OrderAsk): Promise<string[] | null> {
  // Offered by position ("c0" is the first), as the context names them: a record's id never leaves the page.
  const offered = ask.movable.filter((c) => ask.onDevice || c.scope.kind !== 'private').slice(0, MAX_SIGNALLED)
  const byChoice = new Map(offered.map((c, i) => [`c${String(i)}`, c.id]))
  const choices = [...byChoice.keys()]
  const places = Math.min(ask.places, choices.length)
  if (places < 1 || choices.length < 2) return null
  const questions = Array.from({ length: places }, (_, i) => placeQuestion(i + 1, choices))
  try {
    const decision = await guarded(ask.port, { minConfidence: MIN_CONFIDENCE }).decide({
      questions,
      context: contextFor(ask.visit, offered, ask.now),
      signal: ask.signal,
    })
    if (decision.adapter === FALLBACK_ADAPTER || ask.signal.aborted) return null
    const picked = questions.flatMap((q) => {
      const answer = decision.answers[q.id]
      const id = answer?.type === 'choice' ? byChoice.get(answer.choice) : undefined
      return id === undefined ? [] : [id]
    })
    return fill(ask.movable, [...byChoice.values()], picked)
  } catch {
    return null
  }
}
