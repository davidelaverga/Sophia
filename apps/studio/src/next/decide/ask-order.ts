// The one question Home asks a decision (GUARANTEES.md 13 and 14): which of these goes in each free place beside the
// lead. The port is wrapped by `guarded`, so the answer comes within the deadline or not at all; the ids offered are the
// only thing it can name. Null means "no decision to trust": late, failed, refused, or answered by the fallback.
import type { Candidate } from '../home/candidates.ts'
import { FALLBACK_ADAPTER, guarded } from './port.ts'
import type { DecidePort, Question } from './port.ts'
import { contextFor } from './signals.ts'
import type { Visit } from './signals.ts'

export interface OrderAsk {
  port: DecidePort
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

/** The ids a decision ranked, best first (each once), or null when none stands. Never throws. */
export async function askOrder(ask: OrderAsk): Promise<string[] | null> {
  const choices = ask.movable.map((c) => c.id)
  const places = Math.min(ask.places, choices.length)
  if (places < 1 || choices.length < 2) return null
  const questions = Array.from({ length: places }, (_, i) => placeQuestion(i + 1, choices))
  try {
    const decision = await guarded(ask.port).decide({
      questions,
      context: contextFor(ask.visit, ask.movable, ask.now),
      signal: ask.signal,
    })
    if (decision.adapter === FALLBACK_ADAPTER || ask.signal.aborted) return null
    const picked = questions.flatMap((q) => {
      const answer = decision.answers[q.id]
      return answer?.type === 'choice' ? [answer.choice] : []
    })
    return [...new Set(picked)]
  } catch {
    return null
  }
}
