// The spend ceiling. A paid adapter runs only under an explicit ceiling in US dollars, with a confirmed list price and
// a key; before each call the meter holds back the most that call can cost, so the total never passes the ceiling. One
// ceiling covers the whole run, across adapters.
import { costOf } from './adapter.ts'
import type { BenchAdapter, Price, Usage } from './adapter.ts'

export type RefusalCode = 'ceiling-required' | 'price-required' | 'key-required'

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

/** Throws unless every paid adapter has a ceiling, a price and a key to run under. */
export function admit(adapters: readonly BenchAdapter[], ceilingUsd: number | null, hasKey: (env: string) => boolean) {
  for (const adapter of adapters) {
    if (adapter.paid === null) continue
    if (!validCeiling(ceilingUsd))
      throw new PaidRunRefused('ceiling-required', adapter.name, 'give an explicit spend ceiling above zero')
    if (adapter.paid.price === null)
      throw new PaidRunRefused('price-required', adapter.name, 'no list price is confirmed for it; give one')
    if (!hasKey(adapter.paid.keyEnv))
      throw new PaidRunRefused('key-required', adapter.name, `set ${adapter.paid.keyEnv} in the environment`)
  }
}

export class Meter {
  readonly ceilingUsd: number
  #spent = 0

  constructor(ceilingUsd: number) {
    this.ceilingUsd = ceilingUsd
  }

  get spentUsd(): number {
    return this.#spent
  }

  /** Whether one more call of at most `worstCase` still fits under the ceiling. */
  affords(worstCase: Usage, price: Price): boolean {
    return this.#spent + costOf(worstCase, price) <= this.ceilingUsd
  }

  /** Counts what a call was billed and returns its cost. */
  charge(usage: Usage, price: Price): number {
    const cost = costOf(usage, price)
    this.#spent += cost
    return cost
  }
}
