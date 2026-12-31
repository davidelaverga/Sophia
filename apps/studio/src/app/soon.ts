// The next times people usually meet at: a press each, wherever a meeting is put on the calendar (someone's first one, next/home/begin.ts;
// any other, features/access/CalendarTab.tsx). Pure.
import type { SessionCreate } from '@sophia/contracts'
import { clock, dayLabel } from './time-words.ts'

const MINUTE = 60_000
const HOURS = [10, 16] as const
/** Nobody is called to meet sooner than this. */
const AHEAD = 45 * MINUTE
const LASTS = 45 * MINUTE

export interface Slot {
  label: string
  session: SessionCreate
}

const labelOf = (from: Date, now: Date) => `${dayLabel(from, now.getTime())}, ${clock(from)}`

/** The next times people usually meet at, on days they work: a press each. */
export function slotsFrom(now: Date, timeZone: string, title: string, most = 3): readonly Slot[] {
  const slots: Slot[] = []
  for (let day = 0; slots.length < most; day += 1)
    for (const hour of HOURS) {
      const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour)
      const works = from.getDay() !== 0 && from.getDay() !== 6
      if (!works || from.getTime() < now.getTime() + AHEAD || slots.length === most) continue
      const endsAt = new Date(from.getTime() + LASTS).toISOString()
      slots.push({
        label: labelOf(from, now),
        session: { title, startsAt: from.toISOString(), endsAt, timeZone },
      })
    }
  return slots
}

/** Those, and the one that was asked for and nobody has heard of: it stays, first, also once it is too near to be offered. */
export function slotsWith(slots: readonly Slot[], open: SessionCreate | null, now: Date): readonly Slot[] {
  if (!open || slots.some(({ session }) => session.startsAt === open.startsAt)) return slots
  return [{ label: labelOf(new Date(open.startsAt), now), session: open }, ...slots.slice(0, -1)]
}
