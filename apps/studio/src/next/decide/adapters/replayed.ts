// A decide port that returns recorded answers (a benchmark or a test replays a run). It invents nothing: a question
// whose id was not recorded throws, so a gap in a recording is loud and the guard falls back.
import type { Answer, DecidePort } from '../port.ts'

export class UnknownQuestionError extends Error {
  readonly code = 'unknown-question'
  constructor(id: string) {
    super(`no recorded answer for question "${id}"`)
    this.name = 'UnknownQuestionError'
  }
}

export function replayed(
  recorded: Readonly<Record<string, Answer>>,
  options: { adapter?: string; confidence?: Readonly<Record<string, number | null>> } = {},
): DecidePort {
  return {
    decide(input) {
      return Promise.resolve().then(() => {
        const answers: Record<string, Answer> = {}
        const confidence: Record<string, number | null> = {}
        for (const q of input.questions) {
          const answer = Object.hasOwn(recorded, q.id) ? recorded[q.id] : undefined
          if (!answer) throw new UnknownQuestionError(q.id)
          answers[q.id] = answer
          confidence[q.id] = options.confidence?.[q.id] ?? null
        }
        return { answers, confidence, adapter: options.adapter ?? 'replayed', elapsedMs: 0, inputTokens: null }
      })
    },
  }
}
