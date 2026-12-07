// Who is in many rooms at once, for one read of the Work list: the room server is asked at most `limit` questions at a
// time and nothing more once the read's time is up, so one person with many projects never floods it.
import type { ProjectSummary } from '@sophia/contracts'
import type { Standing } from './livekit.ts'

/** How many people a room lists (A10's maxItems). */
const ROOM_PEOPLE = 100

/**
 * A room as the Work list gives it (A73): who is in it, in the room server's order, Sophia apart. Each attendee is
 * named once with a guest marked on the same entry, so two people with one name keep the right label each; `people`
 * holds the same names for clients that read only it.
 */
export function roomOf(participants: ReadonlyArray<{ name: string; standing: Standing }>): ProjectSummary['room'] {
  const attendees = participants
    .filter((p) => p.standing !== 'sophia')
    .slice(0, ROOM_PEOPLE)
    .map((p) => ({ name: p.name || 'Someone', guest: p.standing === 'guest' }))
  return {
    people: attendees.map((a) => a.name),
    attendees,
    sophia: participants.some((p) => p.standing === 'sophia'),
  }
}

/** A room that exists for no one yet: read, and empty. */
export const EMPTY_ROOM: NonNullable<ProjectSummary['room']> = { people: [], attendees: [], sophia: false }

/**
 * `lookup` for each item, at most `limit` at a time, within `ms` in all (`lookup` is told the time left). Nothing more
 * is asked once the time is up; what wasn't answered by then is unknown (null). Answers keep the items' order.
 */
export async function lookupAll<T, R>(
  items: readonly T[],
  limit: number,
  ms: number,
  lookup: (item: T, left: number) => Promise<R | null>,
  clock: () => number = Date.now,
): Promise<Array<R | null>> {
  const end = clock() + ms
  const found: Array<R | null> = items.map(() => null)
  const queue = items.map((item, index) => ({ item, index }))
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const left = end - clock()
      if (left <= 0) return
      found[job.index] = await lookup(job.item, left)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return found
}
