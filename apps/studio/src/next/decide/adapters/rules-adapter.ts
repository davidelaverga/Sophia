// The rules as a decide port: deterministic, no clock, no network. A choice names a candidate id (`${kind}:${recordId}`)
// or a bare kind. Candidate ids are offered in the rules order (`orderCandidates`, which alone knows expiry and rule 1),
// so the first offered is the rules' answer and "the rules order stands" on a fallback (04 §5). Bare kinds, or a mix,
// are ranked by the default kind order of 04 §4 rule 3, ties in the order offered. It has no opinion on predicates or
// scores and says so by throwing.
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

const isCandidateId = (choice: string): boolean => choice.includes(':')

/**
 * The rules' answer: the first offered when every choice is a candidate id (offered in the rules order); otherwise the
 * choice the default kind order puts first, the first offered on a tie. Null for no choices.
 */
export function bestChoice(choices: readonly string[]): string | null {
  if (choices.length > 0 && choices.every(isCandidateId)) return choices[0] ?? null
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
