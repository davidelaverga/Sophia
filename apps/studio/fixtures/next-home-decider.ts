// A simulated decider for the Home fixture page (fixtures/next-home.tsx, `decider=` in its query). It is not a model and
// calls nothing: a seeded generator picks among the ids it was offered, so the same seed gives the same suggestion.
// `sim` answers at once; `late` never answers (Home falls back to the default order at the port's deadline); `wild`
// answers with ids it was never offered (the port refuses them, and the default order stands). Simulated.
import type { DecidePort, Decision, Question } from '../src/next/decide/port.ts'

export type DeciderMode = 'sim' | 'late' | 'wild'
export const DECIDER_LABEL = 'Simulated'

export const deciderMode = (value: string | null): DeciderMode | null =>
  value === 'sim' || value === 'late' || value === 'wild' ? value : null

/** mulberry32: a small seeded generator, the same numbers for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const decision = (answers: Decision['answers'], questions: readonly Question[]): Decision => ({
  answers,
  confidence: Object.fromEntries(questions.map((q) => [q.id, null])),
  adapter: 'simulated',
  elapsedMs: 0,
  inputTokens: null,
})

/** One distinct choice for each choice question, drawn by the generator from what was offered. */
function pick(questions: readonly Question[], random: () => number): Decision['answers'] {
  const taken = new Set<string>()
  const answers: Record<string, { type: 'choice'; choice: string }> = {}
  for (const q of questions) {
    if (q.type !== 'choice') continue
    const open = q.choices.filter((c) => !taken.has(c))
    const choice = open[Math.floor(random() * open.length)] ?? q.choices[0]
    if (choice === undefined) continue
    taken.add(choice)
    answers[q.id] = { type: 'choice', choice }
  }
  return answers
}

export function simulatedDecider(mode: DeciderMode, seed: number): DecidePort {
  const random = seeded(seed)
  return {
    decide: ({ questions, signal }) => {
      if (mode === 'late')
        return new Promise<Decision>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
        })
      if (mode === 'wild') {
        const made = Object.fromEntries(
          questions.map((q) => [q.id, { type: 'choice' as const, choice: 'not-offered' }]),
        )
        return Promise.resolve(decision(made, questions))
      }
      return Promise.resolve(decision(pick(questions, random), questions))
    },
  }
}
