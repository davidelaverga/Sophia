// The spend ceiling. A paid adapter runs only under an explicit ceiling in US dollars, with a list price read within
// the last thirty days and a key; before each call the meter holds back the most that call is expected to cost, and a
// call whose usage is unknown is counted at that worst case. One ceiling covers the whole run, across adapters. What
// the meter holds back (reserved) is kept apart from what a provider reported (billed): the first bounds the spend, the
// second is the cost in the table.
import { costOf } from './adapter.ts'
import type { BenchAdapter, Price, Usage } from './adapter.ts'

export type RefusalCode = 'ceiling-required' | 'price-required' | 'price-stale' | 'key-required' | 'secrets-required'

/** A list price older than this is not "the price on the day" (07 §3) and is refused. */
export const MAX_PRICE_AGE_DAYS = 30
const DAY_MS = 86_400_000

/** Why a paid adapter may not run. It names the adapter and what is missing, never a key. */
export class PaidRunRefused extends Error {
  readonly code: RefusalCode
  constructor(code: RefusalCode, adapter: string, detail: string) {
    super(`${adapter} is a paid adapter and will not run: ${detail}`)
    this.name = 'PaidRunRefused'
    this.code = code
  }
}

export const validCeiling = (usd: number | null | undefined): usd is number =>
  typeof usd === 'number' && Number.isFinite(usd) && usd > 0

/** Days between the day a price was read and today; null when the date is not a full YYYY-MM-DD. */
export function priceAgeDays(asOf: string, today: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return null
  const read = Date.parse(`${asOf}T00:00:00.000Z`)
  return Number.isNaN(read) ? null : Math.floor((today - read) / DAY_MS)
}

function checkPrice(adapter: string, price: Price | null, today: number): void {
  if (price === null)
    throw new PaidRunRefused('price-required', adapter, 'no list price is confirmed for it; give one with its date')
  const age = priceAgeDays(price.asOf, today)
  if (age === null || age > MAX_PRICE_AGE_DAYS || age < -1)
    throw new PaidRunRefused(
      'price-stale',
      adapter,
      `its list price must be read within the last ${String(MAX_PRICE_AGE_DAYS)} days; give today's with its date`,
    )
}

/** Throws unless every paid adapter has a ceiling, a fresh price and a key to run under. */
export function admit(
  adapters: readonly BenchAdapter[],
  ceilingUsd: number | null,
  hasKey: (env: string) => boolean,
  today: number,
): void {
  for (const adapter of adapters) {
    if (adapter.paid === null) continue
    if (!validCeiling(ceilingUsd))
      throw new PaidRunRefused('ceiling-required', adapter.name, 'give an explicit spend ceiling above zero')
    checkPrice(adapter.name, adapter.paid.price, today)
    if (!hasKey(adapter.paid.keyEnv))
      throw new PaidRunRefused('key-required', adapter.name, `set ${adapter.paid.keyEnv} in the environment`)
  }
}

export class Meter {
  readonly ceilingUsd: number
  #reserved = 0

  constructor(ceilingUsd: number) {
    this.ceilingUsd = ceilingUsd
  }

  /** Everything counted against the ceiling so far. */
  get reservedUsd(): number {
    return this.#reserved
  }

  /** Whether one more call of at most `worstCase` still fits under the ceiling. */
  affords(worstCase: Usage, price: Price): boolean {
    return this.#reserved + costOf(worstCase, price) <= this.ceilingUsd
  }

  /** Counts a call against the ceiling and returns what was counted. */
  reserve(usage: Usage, price: Price): number {
    const cost = costOf(usage, price)
    this.#reserved += cost
    return cost
  }
}
