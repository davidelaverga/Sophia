// What goes on in the call, told at the foot of every place of a project (docs/plans/call-thread.md): who is in it, who is heard, and
// whether someone asks for this person. One thing at a time, the one that matters most to whoever is somewhere else. Pure;
// use-call-now.ts keeps what was a moment ago, and CallNow.tsx has it on the page.
import type { DiscussionEntry } from '@sophia/contracts'
import { captionText, type CaptionTurn } from '../../conversation/captions.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'

/** Someone came or went a moment ago, or stopped sharing their screen. */
export interface Moment {
  is: 'came' | 'left' | 'stopped'
  id: string
  name: string
}

const tell = (is: Moment['is'], p: RoomParticipant | undefined): Moment | null =>
  p ? { is, id: p.identity, name: p.name } : null

/** What there is to tell between one moment and the next. One joins, or leaves, the whole room at once: nobody came. */
export function momentOf(before: readonly RoomParticipant[], now: readonly RoomParticipant[]): Moment | null {
  if (![before, now].every((all) => all.some((p) => p.local))) return null
  const was = new Map(before.map((p) => [p.identity, p]))
  const is = new Set(now.map((p) => p.identity))
  const theirs = now.filter((p) => !p.local)
  return (
    tell(
      'stopped',
      theirs.find((p) => !p.screenOn && was.get(p.identity)?.screenOn),
    ) ??
    tell(
      'came',
      theirs.find((p) => !was.has(p.identity)),
    ) ??
    tell(
      'left',
      before.find((p) => !p.local && !is.has(p.identity)),
    )
  )
}

export interface Line {
  is: 'voice' | 'hand' | 'moment' | 'rest'
  says: string
}

const others = <P extends { local: boolean }>(people: readonly P[]) => people.toSorted((a, b) => +a.local - +b.local)

const DID = { came: 'came in', left: 'left', stopped: 'stopped sharing' } as const

/** `heard`: who is, or was until just now; `she`: Sophia is. */
export function lineOf(
  people: readonly RoomParticipant[],
  heard: readonly string[],
  she: boolean,
  moment: Moment | null,
): Line {
  if (she) return { is: 'voice', says: 'Sophia is speaking' }
  const speak = others(people.filter((p) => heard.includes(p.identity)))
  const [first, second] = speak
  if (first && !second)
    return { is: 'voice', says: first.local ? 'You’re speaking' : `${shortName(first.name)} is speaking` }
  // Who they are is seen: their faces are lit. The words have a place of one size, so nothing beside them moves.
  if (second) return { is: 'voice', says: `${String(speak.length)} are speaking` }
  const [asks, alsoAsks] = people.filter((p) => p.handRaised && !p.local)
  if (asks) return { is: 'hand', says: `${shortName(asks.name)}${alsoAsks ? ' and more have' : ' has'} a hand up` }
  if (moment) return { is: 'moment', says: `${shortName(moment.name)} ${DID[moment.is]}` }
  return { is: 'rest', says: people.length > 1 ? `${String(people.length)} in the room` : 'Only you here' }
}

/**
 * Whose faces are there: those who were go on being there, in the order they came, and whoever is heard takes the place of who
 * has been quiet for longest. `spokeAt`: when each was heard last.
 */
export function facesNow(
  before: readonly string[],
  ids: readonly string[],
  spokeAt: ReadonlyMap<string, number>,
  most: number,
  always: readonly string[] = [],
): readonly string[] {
  const here = before.filter((id) => ids.includes(id))
  for (const id of ids) if (here.length < most && !here.includes(id)) here.push(id)
  const wants = ids.filter((id) => !here.includes(id) && (always.includes(id) || spokeAt.has(id)))
  const last = (id: string) => (always.includes(id) ? Number.POSITIVE_INFINITY : (spokeAt.get(id) ?? -1))
  for (const id of wants.toSorted((a, b) => last(b) - last(a))) {
    const quiet = here.reduce((a, b) => (last(b) < last(a) ? b : a), here[0] ?? id)
    if (last(quiet) < last(id)) here[here.indexOf(quiet)] = id
  }
  return here
}

/** Someone asks for this person: what they said, and where. */
export interface Calls {
  id: string
  by: string
  text: string
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Whether a name is among the words, as a word of its own. */
export const names = (text: string, name: string): boolean =>
  plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .includes(plain(name))

/**
 * The last thing in this call that asks for this person: a message that names them, or their name said aloud where what is said is
 * written (captions, which only are while Sophia hears someone). Nothing is guessed from a voice.
 */
export function callsFor(
  me: Pick<RoomParticipant, 'identity' | 'name'> | undefined,
  since: number | null,
  discussion: readonly DiscussionEntry[],
  captions: readonly CaptionTurn[],
): Calls | null {
  if (!me || since === null) return null
  const said = captions.findLast(
    (c) => c.speaker !== 'sophia' && c.actorId !== me.identity && names(captionText(c), shortName(me.name)),
  )
  if (said?.actorId) return { id: said.id, by: said.actorId, text: captionText(said) }
  const wrote = discussion.findLast(
    (e) => e.actorId !== me.identity && e.mentions?.includes(me.identity) && Date.parse(e.createdAt) >= since,
  )
  return wrote ? { id: wrote.id, by: wrote.actorId, text: wrote.text } : null
}
