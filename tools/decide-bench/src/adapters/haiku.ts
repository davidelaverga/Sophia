// A cheap language model with structured output behind the decide port: Claude Haiku 5.5 on the Messages API, by plain
// HTTP (the benchmark adds no dependency). The reply is held to a JSON schema; thinking is off and effort is low, since
// the port's deadline is 400 ms. It guarantees a decision built only from the reply's validated fields, or it throws.
// Request shape per the Claude API reference (anthropic-version 2026-10-21, `output_config.format`); not yet run against
// the live service from this repository.
import type { Answer, Decision, DecideInput, Question } from '../../../../apps/studio/src/next/decide/port.ts'
import type { BenchAdapter, Price, Usage } from '../adapter.ts'
import { HAIKU_PRICE } from '../prices.ts'
import { isRecord, list, record, text } from '../shape.ts'
import { GUIDANCE, LEGEND, MAX_REQUEST_CHARS, postJson, signalsText, tokenCount } from './wire.ts'
import type { Fetch } from './wire.ts'

export const HAIKU_MODEL = 'claude-haiku-5-5'
export const HAIKU_KEY_ENV = 'ANTHROPIC_API_KEY'
const URL = 'https://api.anthropic.com/v1/messages'
const MAX_OUTPUT_TOKENS = 200

const SYSTEM = `${LEGEND} ${GUIDANCE} For a choice question answer with exactly one of its choices and probability 0. For a predicate answer with the probability from 0 to 1 that the statement is true and an empty choice.`

const SCHEMA = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, choice: { type: 'string' }, probability: { type: 'number' } },
        required: ['id', 'choice', 'probability'],
        additionalProperties: false,
      },
    },
  },
  required: ['answers'],
  additionalProperties: false,
} as const

export class UnsupportedByAdapterError extends Error {
  constructor(adapter: string, type: string) {
    super(`${adapter} does not answer ${type} questions in this benchmark`)
    this.name = 'UnsupportedByAdapterError'
  }
}

export class ModelStoppedError extends Error {
  constructor(reason: string) {
    super(`the model stopped without an answer (${reason.slice(0, 40)})`)
    this.name = 'ModelStoppedError'
  }
}

function asked(q: Question): Record<string, unknown> {
  if (q.type === 'choice') return { id: q.id, type: q.type, prompt: q.prompt, choices: q.choices }
  if (q.type === 'predicate') return { id: q.id, type: q.type, statement: q.statement }
  throw new UnsupportedByAdapterError('haiku', q.type)
}

function requestBody(input: DecideInput): Record<string, unknown> {
  const content = `Questions: ${JSON.stringify(input.questions.map(asked))}\nSignals: ${signalsText(input.context)}`
  return {
    model: HAIKU_MODEL,
    max_tokens: MAX_OUTPUT_TOKENS,
    thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  }
}

/** The usage a reply reports, or null when it names no input tokens: a cost of zero is never assumed. */
function usageOf(reply: Record<string, unknown>): Usage | null {
  if (!isRecord(reply.usage)) return null
  const u = reply.usage
  const input = tokenCount(u.input_tokens)
  const output = tokenCount(u.output_tokens)
  if (input === null || input === 0 || output === null) return null
  // Cache writes and reads are counted at the full input price: an upper bound.
  const cached = (tokenCount(u.cache_creation_input_tokens) ?? 0) + (tokenCount(u.cache_read_input_tokens) ?? 0)
  return { inputTokens: input + cached, outputTokens: output }
}

function replyText(reply: Record<string, unknown>): string {
  const stop = typeof reply.stop_reason === 'string' ? reply.stop_reason : 'no stop reason'
  if (stop !== 'end_turn') throw new ModelStoppedError(stop)
  for (const block of list(reply.content, 'content')) {
    const b = record(block, 'content block')
    if (b.type === 'text') return text(b.text, 'content text')
  }
  throw new ModelStoppedError('no text')
}

function answersOf(questions: readonly Question[], raw: string): Record<string, Answer> {
  const parsed: unknown = JSON.parse(raw)
  const given = new Map<string, Record<string, unknown>>()
  for (const item of list(record(parsed, 'reply').answers, 'answers')) {
    const a = record(item, 'answer')
    given.set(text(a.id, 'answer id'), a)
  }
  const answers: Record<string, Answer> = {}
  for (const q of questions) {
    const a = given.get(q.id)
    if (a === undefined) continue // the harness reads a missing answer as invalid
    if (q.type === 'choice') answers[q.id] = { type: 'choice', choice: text(a.choice, 'choice') }
    else if (q.type === 'predicate' && typeof a.probability === 'number')
      answers[q.id] = { type: 'predicate', probability: a.probability }
  }
  return answers
}

export interface RemoteOptions {
  fetch?: Fetch
  /** The list price with the day it was read. Without one the built-in price stands, and is refused once it is over thirty days old. */
  price?: Price | null
  /** False leaves the owner's words out of the request (OpenAI Decisions only). Default: they are sent. */
  guided?: boolean
}

/** The Haiku adapter. The key stays in this closure and goes only into the request header. */
export function haiku(key: string, options: RemoteOptions = {}): BenchAdapter {
  const send = options.fetch ?? fetch
  return {
    name: 'haiku-5.5',
    timed: true,
    paid: {
      keyEnv: HAIKU_KEY_ENV,
      price: options.price === undefined ? HAIKU_PRICE : options.price,
      worstCase: { inputTokens: SYSTEM.length + MAX_REQUEST_CHARS + 2000, outputTokens: MAX_OUTPUT_TOKENS },
      // `max_tokens` is sent, so the output of a call cannot pass the worst case.
      outputCapped: true,
    },
    async ask(input) {
      const headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21' }
      const reply = record(await postJson(send, URL, headers, requestBody(input), input.signal), 'reply')
      const usage = usageOf(reply)
      const answers = answersOf(input.questions, replyText(reply))
      const confidence: Record<string, number | null> = {}
      for (const q of input.questions) confidence[q.id] = null
      const decision: Decision = {
        answers,
        confidence,
        adapter: 'haiku-5.5',
        elapsedMs: 0,
        inputTokens: usage?.inputTokens ?? null,
      }
      return { decision, usage }
    },
  }
}
