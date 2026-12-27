// What each person in a call says of themselves by packets, taken no more often than every `ms` from each, and always the last of it: what one
// page sends without end doesn't keep the rest drawing.
export interface Pace<T> {
  take: (who: string, is: T) => void
  /** Nothing of theirs is waited for. */
  forget: (who: string) => void
}

export function atPace<T>(ms: number, taken: (who: string, is: T) => void): Pace<T> {
  const last = new Map<string, number>()
  const waits = new Map<string, ReturnType<typeof setTimeout>>()
  const now = (who: string, is: T) => {
    last.set(who, performance.now())
    taken(who, is)
  }
  const take = (who: string, is: T) => {
    clearTimeout(waits.get(who))
    const left = (last.get(who) ?? Number.NEGATIVE_INFINITY) + ms - performance.now()
    if (left <= 0) now(who, is)
    else
      waits.set(
        who,
        setTimeout(() => now(who, is), left),
      )
  }
  return {
    take,
    forget: (who) => {
      clearTimeout(waits.get(who))
      last.delete(who)
    },
  }
}
