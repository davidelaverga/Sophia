// Who sits at the table (docs/plans/project-map.md): the people in the project's room, by what the Studio already says of
// them in the call or, before joining, by what the server lists. Nothing here tells what a person looks at: no one said
// so. Pure.
import { takenBy } from '../figure/gather.ts'
import { figureOf } from '../figure/kept.ts'
import type { Attendee } from '../personal/places-view.ts'
import { mutedMic, orderParticipants, presenceRole, shortName, type RoomParticipant } from '../voice/room-view.ts'
import type { RoomPresence } from '../voice/room-presence.ts'
import { arrivalOrder } from '../voice/tile-view.ts'

export interface Seated {
  /** The same for someone before this person joins and after, so they are not seen to leave and come. */
  id: string
  name: string
  /** By whom their voice is known in the call; null out of it, where nobody is heard. */
  voice: string | null
  /** By whom the figure they made is known: anyone else's as the call knows them, and one's own by their account, which is
   * another name for the same person. */
  figure: string | null
  you: boolean
  speaking: boolean
  muted: boolean
  hand: boolean
  /** The one thing that sets them apart. */
  line: string | null
  /** Where they sit at the table of the room, which is where the Studio has them. */
  at: { side: -1 | 1; seat: number } | null
}

/** They made a figure this device knows: they sit at the table as it, and not as their light. */
export const asFigure = ({ figure }: Pick<Seated, 'figure'>): boolean => figure !== null && figureOf(figure) !== null

/** The most that have a place: how many more there are is said beside them. */
export const MOST = 8

/** Two of one name are told apart by their order. */
function named<T extends { name: string }>(people: readonly T[]): (T & { id: string })[] {
  const seen = new Map<string, number>()
  return people.map((p) => {
    const nth = (seen.get(p.name) ?? 0) + 1
    seen.set(p.name, nth)
    return { ...p, id: `${p.name}:${String(nth)}` }
  })
}

type Person = Omit<Seated, 'id'>

const heard = (p: RoomParticipant, account: string, at: Person['at']): Person => ({
  at,
  name: shortName(p.name),
  voice: p.identity,
  figure: p.local ? account : p.identity,
  you: p.local,
  speaking: p.speaking,
  muted: mutedMic(p),
  hand: p.handRaised === true,
  line: presenceRole(p, false),
})

const listed = ({ name, guest }: Attendee): Person => ({
  at: null,
  name,
  voice: null,
  figure: null,
  you: false,
  speaking: false,
  muted: false,
  hand: false,
  line: guest ? 'guest' : null,
})

/** `account`: this person's own, by which their figure is kept. */
export function seatsOf(
  inCall: readonly RoomParticipant[],
  before: RoomPresence,
  account: string,
): { seats: readonly Seated[]; more: number } {
  const came = [
    ...inCall.filter((p) => p.local).map((p) => p.identity),
    ...arrivalOrder(inCall.filter((p) => !p.local)),
  ]
  const taken = takenBy(came)
  const all =
    inCall.length > 0
      ? orderParticipants(inCall).map((p) => heard(p, account, taken.get(p.identity) ?? null))
      : before.known
        ? before.people.map(listed)
        : []
  return { seats: named(all).slice(0, MOST), more: Math.max(0, all.length - MOST) }
}
