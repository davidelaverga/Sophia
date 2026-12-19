// List prices. A price is a dated fact: the harness refuses one read more than thirty days ago (budget.ts), so the
// built-in Haiku price below is a reference to check against, and the day's price with its date is given on the command
// line for every paid adapter. There is none here for OpenAI Decisions, because its API reference states none.
import type { Price } from './adapter.ts'

/** Claude Haiku 5.5, prompts up to 100K tokens. */
export const HAIKU_PRICE: Price = {
  inputPerMTok: 0.1,
  outputPerMTok: 0.5,
  asOf: '2026-11-03',
  source: 'Anthropic model table (first-party API rates)',
}

/** A price given as "IN:OUT" in US dollars per million tokens, or null when it is not two numbers above zero. */
export function parsePrice(words: string, asOf: string): Price | null {
  const [input, output, ...rest] = words.split(':').map(Number)
  if (rest.length > 0 || input === undefined || output === undefined) return null
  if (!(Number.isFinite(input) && Number.isFinite(output) && input > 0 && output >= 0)) return null
  return { inputPerMTok: input, outputPerMTok: output, asOf, source: 'given on the command line' }
}
