// The rules as a decide port: deterministic, no clock, no network. It answers `choice` questions by the default kind
// order of 04 §4 rule 3; a choice names a candidate id (`${kind}:${recordId}`) or a bare kind. Ties keep the order the
// choices were offered in. It has no opinion on predicates or scores and says so by throwing.
import type { Answer, DecidePort, Question } from '../port.ts'
import { KIND_ORDER } from '../rules.ts'

export const RULES_ADAPTER = 'rules'

export class UnsupportedQuestionError extends Error {
  readonly code = 'unsupported-question'
  constructor(id: string, type: string) {
    super(`the rules adapter answers choice questions only; "${id}" is a ${type}`)
    this.name = 'UnsupportedQuestionError'
  }
}

const rank = (choice: string): number => {
  const kind = choice.split(':', 1)[0] ?? ''
  const at = KIND_ORDER.findIndex((k) => k === kind)
  return at === -1 ? KIND_ORDER.length : at
}

/** The offered choice that the default order puts first; the first offered on a tie. Null for no choices. */
export function bestChoice(choices: readonly string[]): string | null {
  let best: string | null = null
  for (const choice of choices) if (best === null || rank(choice) < rank(best)) best = choice
  return best
}

function answerOf(q: Question): Answer {
  if (q.type !== 'choice') throw new UnsupportedQuestionError(q.id, q.type)
  return { type: 'choice', choice: bestChoice(q.choices) ?? '' }
}

export const rulesAdapter: DecidePort = {
  decide(input) {
    return Promise.resolve().then(() => {
      const answers: Record<string, Answer> = {}
      const confidence: Record<string, number | null> = {}
      for (const q of input.questions) {
        answers[q.id] = answerOf(q)
        confidence[q.id] = null
      }
      return { answers, confidence, adapter: RULES_ADAPTER, elapsedMs: 0, inputTokens: null }
    })
  },
}
