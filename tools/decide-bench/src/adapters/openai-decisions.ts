// OpenAI's Decisions API behind the decide port: POST /v1/decisions, model gpt-6-luna, questions of type predicate and
// choice, answers read back by name where the reply names them and by position otherwise. Written from the public API
// reference (developers.openai.com, Decisions, "create") as read on 2026-12-19; NOT yet run against the live service.
// UNVERIFIED, each to be checked on the first real call: (1) a choice is sent as `{ value }` and its answer's `choice` is
// that value; (2) usage is reported as `usage.input_tokens` and `usage.output_tokens` (if it is not, the usage reads as
// unknown, every call is counted at its worst case and the harness stops this adapter after three); (3) `confidence` is
// on a 0 to 1 scale (if it is not, the call fails with a message that says so, rather than every answer silently
// falling back); (4) the API has no output limit to send, so the spend ceiling holds to "ceiling plus one call". No list
// price is built in: the reference states none, so the harness refuses to run this adapter until one is given. It
// guarantees a decision built only from the reply's validated fields, or it throws.
import type { Answer, Decision, DecideInput, Question } from '../../../../apps/studio/src/next/decide/port.ts'
import type { BenchAdapter, Usage } from '../adapter.ts'
import { isRecord, list, record } from '../shape.ts'
import { ModelStoppedError, UnsupportedByAdapterError } from './haiku.ts'
import type { RemoteOptions } from './haiku.ts'
import { LEGEND, MAX_REQUEST_CHARS, postJson, signalsText, tokenCount } from './wire.ts'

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

/** The usage a reply reports, or null when it does not name its input tokens in the form assumed here. */
function usageOf(reply: Record<string, unknown>): Usage | null {
  if (!isRecord(reply.usage)) return null
  const input = tokenCount(reply.usage.input_tokens)
  const output = tokenCount(reply.usage.output_tokens)
  return input === null || input === 0 || output === null ? null : { inputTokens: input, outputTokens: output }
}

export class ConfidenceScaleError extends Error {
  constructor() {
    super('a confidence outside 0 to 1 came back: the scale is not the one this adapter assumes')
    this.name = 'ConfidenceScaleError'
  }
}

/** The answers in the order asked: by the name each carries when every one carries ours, by position otherwise. */
function inOrder(given: readonly unknown[], howMany: number): unknown[] {
  const byName = new Map<string, unknown>()
  for (const item of given) if (isRecord(item) && typeof item.name === 'string') byName.set(item.name, item)
  const names = Array.from({ length: howMany }, (_, i) => `q${String(i)}`)
  return names.every((name) => byName.has(name)) ? names.map((name) => byName.get(name)) : [...given]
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
  if (confidence !== null && !(confidence >= 0 && confidence <= 1)) throw new ConfidenceScaleError()
  if (q.type === 'predicate' && typeof a.probability === 'number')
    return { answer: { type: 'predicate', probability: a.probability }, confidence }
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
      outputCapped: false,
    },
    async ask(input: DecideInput) {
      const body = {
        model: DECISIONS_MODEL,
        input: `${LEGEND}\nSignals: ${signalsText(input.context)}`,
        questions: input.questions.map(asked),
      }
      const reply = record(await postJson(send, URL, { authorization: `Bearer ${key}` }, body, input.signal), 'reply')
      const usage = usageOf(reply)
      const given = inOrder(list(reply.answers, 'answers'), input.questions.length)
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
        inputTokens: usage?.inputTokens ?? null,
      }
      return { decision, usage }
    },
  }
}
