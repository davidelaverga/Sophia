// What is left of the time a need gives, for the ring round its card's mark. Pure, from the record's own two times on
// the service's clock: when it was asked and when it stops waiting. A need with no deadline, one already past it, or
// one whose times can't be read has none, and nothing is drawn.
import { isKnownKind, stable, type NeedFacts } from './to-candidates.ts'

const timeOf = (value: string | null): number => (value === null ? Number.NaN : Date.parse(value))

/** 1 as it is asked, 0 as it stops waiting. */
export function timeLeft({ at, expiresAt }: Pick<NeedFacts, 'at' | 'expiresAt'>, now: number): number | null {
  const [asked, ends] = [timeOf(at), timeOf(expiresAt)]
  if (Number.isNaN(asked) || Number.isNaN(ends) || ends <= now || ends <= asked) return null
  return Math.min(1, (ends - now) / (ends - asked))
}

/** By the card's id, for the cards that have a deadline. */
export const timesLeft = (needs: readonly NeedFacts[], now: number): ReadonlyMap<string, number> =>
  new Map(
    needs.flatMap((need) => {
      const left = timeLeft(need, now)
      return left === null ? [] : [[stable(isKnownKind(need.kind) ? need.kind : 'other', need.id), left] as const]
    }),
  )
