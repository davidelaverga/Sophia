// OpenAI's Decisions API behind the decide port: POST /v1/decisions, model gpt-6-luna, questions of type predicate and
// choice, answers read back by position. Written from the public API reference (developers.openai.com, Decisions,
// "create") as read on 2026-12-19; NOT yet run against the live service. Two details are taken from a summary of that
// page and must be checked on the first real call: that a choice is sent as `{ value }`, and that its answer's `choice`
// is that value. No list price is built in: the reference states none, so the harness refuses to run this adapter
// until a price is given. It guarantees a decision built only from the reply's validated fields, or it throws.
import type { Answer, Decision, DecideInput, Question } from '../../../../apps/studio/src/next/decide/port.ts'
import type { BenchAdapter, Usage } from '../adapter.ts'
import { isRecord, list, record } from '../shape.ts'
import { ModelStoppedError, UnsupportedByAdapterError } from './haiku.ts'
import type { RemoteOptions } from './haiku.ts'
import { LEGEND, MAX_REQUEST_CHARS, postJson, signalsText } from './wire.ts'

export const DECISIONS_MODEL = 'gpt-6-luna'
export const OPENAI_KEY_ENV = 'OPENAI_API_KEY'
const URL = 'https://api.openai.com/v1/decisions'
/** The API has no output limit to set; this is the most a call of this size is budgeted to produce. */
const BUDGETED_OUTPUT_TOKENS = 400

function asked(q: Question, index: number): Record<string, unknown> {
  const name = `q${String(index)}`
  if (q.type === 'predicate') return { type: 'predicate', name, instructions: q.statement }
  if (q.type === 'choice')
    return { type: 'choice', name, instructions: q.prompt, choices: q.choices.map((value) => ({ value })) }
  // The API's score takes named levels, not the port's range.
  throw new UnsupportedByAdapterError('openai-decisions', q.type)
}

const tokens = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

function usageOf(reply: Record<string, unknown>): Usage {
  const u = record(reply.usage, 'usage')
  return { inputTokens: tokens(u.input_tokens), outputTokens: tokens(u.output_tokens) }
}

/** A choice answer's value: the string itself, or the `value` of an object that carries one. */
function chosen(v: unknown): string | null {
  if (typeof v === 'string') return v
  return isRecord(v) && typeof v.value === 'string' ? v.value : null
}

function answerOf(q: Question, raw: unknown): { answer: Answer | null; confidence: number | null } {
  const a = record(raw, 'answer')
  if (a.type === 'refusal') throw new ModelStoppedError('refusal')
  const confidence = typeof a.confidence === 'number' ? a.confidence : null
  if (q.type === 'predicate' && typeof a.probability === 'number')
    return { answer: { type: 'predicate', probability: a.probability }, confidence: null }
  const choice = q.type === 'choice' ? chosen(a.choice) : null
  return { answer: choice === null ? null : { type: 'choice', choice }, confidence }
}

/** The Decisions adapter. The key stays in this closure and goes only into the request header. */
export function openaiDecisions(key: string, options: RemoteOptions = {}): BenchAdapter {
  const send = options.fetch ?? fetch
  return {
    name: 'openai-decisions',
    timed: true,
    paid: {
      keyEnv: OPENAI_KEY_ENV,
      price: options.price ?? null,
      worstCase: { inputTokens: LEGEND.length + MAX_REQUEST_CHARS + 2000, outputTokens: BUDGETED_OUTPUT_TOKENS },
    },
    async ask(input: DecideInput) {
      const body = {
        model: DECISIONS_MODEL,
        input: `${LEGEND}\nSignals: ${signalsText(input.context)}`,
        questions: input.questions.map(asked),
      }
      const reply = record(await postJson(send, URL, { authorization: `Bearer ${key}` }, body, input.signal), 'reply')
      const usage = usageOf(reply)
      const given = list(reply.answers, 'answers')
      const answers: Record<string, Answer> = {}
      const confidence: Record<string, number | null> = {}
      input.questions.forEach((q, i) => {
        const read = answerOf(q, given[i])
        if (read.answer) answers[q.id] = read.answer
        confidence[q.id] = read.confidence
      })
      const decision: Decision = {
        answers,
        confidence,
        adapter: 'openai-decisions',
        elapsedMs: 0,
        inputTokens: usage.inputTokens,
      }
      return { decision, usage }
    },
  }
}
