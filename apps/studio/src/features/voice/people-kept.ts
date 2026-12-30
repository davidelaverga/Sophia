// Who is in the call as it was a moment ago and as it is now (docs/plans/call-drawn-once.md): what didn't change is the same thing as before, and with nothing
// changed all of it is, so the project isn't drawn again for a word of the call that says nothing new. LiveKit says something for every level of every voice.
// Where people point changes many times a second and only a hand on a screen shows it: it has a store of its own. Pure.
import type { VideoFeed } from './livekit-room.ts'
import type { Point } from './point-signal.ts'
import type { RoomParticipant } from './room-view.ts'
import type { SophiaSignal } from './sophia-view.ts'

export interface People {
  participants: RoomParticipant[]
  feeds: VideoFeed[]
  sophia: SophiaSignal | null
  audioBlocked: boolean
}

function isSame<T extends object>(a: T | null, b: T | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const [was, is] = [Object.entries(a), new Map(Object.entries(b))]
  return was.length === is.size && was.every(([name, value]) => is.has(name) && Object.is(value, is.get(name)))
}

/** Each as it was where they are the same, and the list too where all of them are, in the same order. */
function keptEach<T extends object>(was: T[], is: T[], idOf: (one: T) => string): T[] {
  const had = new Map(was.map((one) => [idOf(one), one]))
  const next = is.map((one) => {
    const before = had.get(idOf(one)) ?? null
    return before && isSame(before, one) ? before : one
  })
  return next.length === was.length && next.every((one, i) => one === was[i]) ? was : next
}

export function keptPeople(was: People, is: People): People {
  const next: People = {
    participants: keptEach(was.participants, is.participants, (p) => p.identity),
    feeds: keptEach(was.feeds, is.feeds, (f) => f.key),
    sophia: isSame(was.sophia, is.sophia) ? was.sophia : is.sophia,
    audioBlocked: is.audioBlocked,
  }
  return isSame(was, next) ? was : next
}

export type Points = ReadonlyMap<string, Point>
export interface PointsNow {
  now: () => Points
  listen: (tell: () => void) => () => void
  is: (next: Points) => void
}
const NONE: Points = new Map()
const isAt = (a: Point | undefined, b: Point) => a?.on === b.on && a.x === b.x && a.y === b.y

/** Where each of them points now, for whoever draws that. */
export function pointsNow(): PointsNow {
  let is = NONE
  const told = new Set<() => void>()
  return {
    now: () => is,
    listen: (tell) => {
      told.add(tell)
      return () => told.delete(tell)
    },
    is: (next) => {
      if (next.size === is.size && [...next].every(([who, at]) => isAt(is.get(who), at))) return
      is = next.size === 0 ? NONE : next
      for (const tell of told) tell()
    },
  }
}
