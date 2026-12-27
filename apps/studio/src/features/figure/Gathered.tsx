// The people in the room, gathered around Sophia's light (docs/plans/table-figures.md): each as the figure they made, or as
// the light with their initial the room always had. With no table and nobody who has one, or where they don't all fit (gather.ts),
// it is the room's own way of having them (Presences.tsx). What is said of someone is the same in both.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Icon } from '@sophia/ui'
import { DOCK } from '../voice/dock-words.ts'
import { Presences } from '../voice/Presences.tsx'
import { mutedMic, presenceRole, shortName, type FloorView, type RoomParticipant } from '../voice/room-view.ts'
import { Face, hasFigure } from './Face.tsx'
import { arrivalOrder } from '../voice/tile-view.ts'
import type { Reaction } from '../voice/reactions.ts'
import { GESTURE_OF } from './gestures.ts'
import { usePointing } from './points.ts'
import { OverHead } from './OverHead.tsx'
import { onFace, shownOn } from './sitting.ts'
import type { DiscussionEntry } from '@sophia/contracts'
import { SeatCamera, type Camera } from '../map/call/SeatCamera.tsx'
import { SeatsMore } from '../map/call/SeatsMore.tsx'
import { useSeated } from '../map/call/use-seated.ts'
import type { VideoFeed } from '../voice/livekit-room.ts'
import { placesOf, readFor, useNotes, type Head, type Note } from './said.ts'
import { goTo, leanTo, seatedAgain, sitBack, useAway } from '../map/set/look.ts'
import { roomNow } from '../map/world/world.ts'
import { useSetPlace } from '../map/set/now.ts'
import { DOWN, FIGURE, sitsAt, type SetPlace } from '../map/set/place.ts'
import { gather, seated, sided, WIDE, type Room, type Seat, type Sides } from './gather.ts'
import { useFigures } from './kept.ts'
import './gathered.css'

interface Props {
  stage: RefObject<HTMLElement | null>
  people: RoomParticipant[]
  floor: FloorView
  revision: number
  /** By whom someone's figure is known. */
  figure: (person: RoomParticipant) => string
  /** How loud someone is now. */
  level: (identity: string) => number
  sophiaSpeaks: boolean
  reactions: readonly Reaction[]
  /** What was just written in the room (said.ts). */
  notes: readonly Note[]
  /** The cameras that are on: each is seen where whose it is sits. */
  feeds: readonly VideoFeed[]
}

/** Between them and what is over and under them. */
const CLEAR = { over: 14, under: 12, captions: 6 }
/** The lens bar's, over a wide stage. */
const BAR = 60

/** What the stage leaves them (gather.ts), as it is now. */
function freeIn(stage: HTMLElement): Room {
  const { top, width, height } = stage.getBoundingClientRect()
  const edge = (selector: string, side: 'top' | 'bottom') => {
    const el = stage.querySelector(selector)
    return el ? el.getBoundingClientRect()[side] - top : null
  }
  const dock = (edge('.dock', 'top') ?? height) - CLEAR.under
  if (width >= WIDE) return { width, from: BAR, to: dock }
  const captions = edge('.stage-captions', 'top')
  const said = Math.max(edge('.sophia-line', 'bottom') ?? 0, edge('.stage-made', 'bottom') ?? 0)
  return { width, from: said + CLEAR.over, to: captions === null ? dock : Math.min(dock, captions - CLEAR.captions) }
}

const same = (a: Room | null, b: Room) =>
  a !== null && (['width', 'from', 'to'] as const).every((k) => Math.abs(a[k] - b[k]) < 1)

/** Looked at again whenever the stage is drawn or anything on it takes another size. */
function useFree(stage: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState<Room | null>(null)
  const look = useRef(() => {
    if (!stage.current) return
    const next = freeIn(stage.current)
    setRoom((was) => (same(was, next) ? was : next))
  })
  useLayoutEffect(() => look.current())
  useLayoutEffect(() => {
    if (!stage.current) return undefined
    const sizes = new ResizeObserver(() => look.current())
    sizes.observe(stage.current)
    for (const part of stage.current.querySelectorAll('.sophia-line, .dock, .stage-body > *')) sizes.observe(part)
    return () => sizes.disconnect()
  }, [stage])
  return room
}

const told = ({ left, right }: Sides) => `${left.join(' ')}|${right.join(' ')}`

/** Who is at each side of her, kept for as long as they are here: someone who comes or goes moves nobody across. */
function useSides(people: readonly RoomParticipant[]): Sides {
  const [sides, setSides] = useState<Sides>({ left: [], right: [] })
  const you = people.filter((p) => p.local).map((p) => p.identity)
  const next = sided(sides, [...you, ...arrivalOrder(people.filter((p) => !p.local))])
  // Said in the render that sees them, as the tiles' order is (VideoStage.tsx).
  if (told(next) !== told(sides)) setSides(next)
  return next
}

/** At the table: how much of them it hides, and to which side their name goes. */
function behind({ size, table }: Seat, set: SetPlace | null): CSSProperties {
  if (!table || !set) return {}
  return {
    // Seen from higher they are nearer each other: a name goes in over the table, clear of who is before them.
    ['--in' as string]: `${(set.which === 'tall' ? -table.side * size * (table.seat === 0 ? BESIDE_HER : NAMED_IN) : 0).toFixed(1)}px`,
    ['--hides' as string]: `${table.hides.toFixed(1)}px`,
  }
}
const UNDER_FOOT = 36
const NAMED_IN = 0.3
const BESIDE_HER = -0.34

const placed = ({ x, foot, size }: Seat): CSSProperties => ({
  ['--x' as string]: `${x.toFixed(1)}px`,
  ['--foot' as string]: `${foot.toFixed(1)}px`,
  ['--size' as string]: `${size.toFixed(1)}px`,
  zIndex: Math.round(foot),
})

/** Their name and what sets them apart. */
function Said({ person, holds, coming }: { person: RoomParticipant; holds: boolean; coming: boolean }) {
  // On the pilot whom she hears is said beside her own name (voice/HerName.tsx).
  const line = presenceRole(person, holds && !DOCK.said)
  return (
    <span className="who">
      <span className="name">
        <span className="gathered-name">{shortName(person.name)}</span>
        {person.local && <span className="you">{'\u00a0· you'}</span>}
        {mutedMic(person) && (
          <span className="muted-mic">
            <Icon name="micOff" size={12} />
            <span className="sr-only">muted</span>
          </span>
        )}
        {coming && (
          <span className="gathered-coming">
            <Icon name="camera" size={14} />
            <span className="sr-only">camera coming on</span>
          </span>
        )}
      </span>
      <span className="role">{line}</span>
    </span>
  )
}

/** Everyone who was here is found in their place; from then on, whoever makes room for someone is seen to. */
const FOUND_IN = 1200
function useSettled(here: boolean) {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!here) return undefined
    const timer = setTimeout(() => setSettled(true), FOUND_IN)
    return () => clearTimeout(timer)
  }, [here])
  return settled
}

/** Who is heard at the table lights it before them, and who has the floor a little. */
const LIGHTS = { speaks: 1, holds: 0.45, asks: 0.55 }
function useVoices(
  people: readonly RoomParticipant[],
  seats: ReadonlyMap<string, Seat> | null,
  { floor, level, sophiaSpeaks }: Pick<Props, 'floor' | 'level' | 'sophiaSpeaks'>,
) {
  const voices = people.flatMap((p) => {
    const table = seats?.get(p.identity)?.table
    const gives = p.speaking
      ? LIGHTS.speaks
      : p.handRaised
        ? LIGHTS.asks
        : floor.holder?.identity === p.identity
          ? LIGHTS.holds
          : 0
    const loud = p.speaking ? () => level(p.identity) : undefined
    return table && gives > 0 ? [{ side: table.side, seat: table.seat, gives, loud }] : []
  })
  const heard = voices.map((v) => `${String(v.side * (v.seat + 1))}:${String(v.gives)}`).join(' ')
  const latest = useRef(voices)
  useLayoutEffect(() => {
    latest.current = voices
  })
  useEffect(() => roomNow()?.scene.voices(latest.current), [heard])
  useEffect(() => () => roomNow()?.scene.voices([]), [])
  // The eye leans to whoever is heard, from where they sit; and while nobody is, to who asks for a turn.
  const sits = (p: RoomParticipant) => seats?.get(p.identity)?.table !== undefined
  const speaks = people.find((p) => p.speaking && sits(p)) ?? people.find((p) => p.handRaised && sits(p))
  const at = speaks ? seats?.get(speaks.identity)?.table : undefined
  const [side, seat] = [at?.side, at?.seat]
  useEffect(
    () => leanTo(side === undefined || seat === undefined ? null : { side, seat }, sophiaSpeaks),
    [side, seat, sophiaSpeaks],
  )
}

/** What each did a moment ago: their last reaction, or what they wrote. */
interface Doings {
  reaction: Reaction | undefined
  note: Note | undefined
  doing: string | undefined
  since: number
}

/** When each reaction was first seen here: its gesture begins then. */
function useSince(reactions: readonly Reaction[]) {
  const [since] = useState(() => new Map<string, number>())
  for (const id of since.keys()) if (!reactions.some((r) => r.id === id)) since.delete(id)
  for (const { id } of reactions) if (!since.has(id)) since.set(id, performance.now())
  return since
}

/** Who joined while the others were there already: once they sit, they wave. */
const SITS_DOWN = 620
function useCame(people: readonly RoomParticipant[], settled: boolean): ReadonlyMap<string, number> {
  const [known] = useState(() => new Set<string>())
  const [came] = useState(() => new Map<string, number>())
  for (const { identity } of people) {
    if (settled && !known.has(identity)) came.set(identity, performance.now() + SITS_DOWN)
    known.add(identity)
  }
  for (const id of known) if (!people.some((p) => p.identity === id) && known.delete(id)) came.delete(id)
  return came
}

function useDoings({
  reactions,
  notes,
  came,
}: Pick<Props, 'reactions' | 'notes'> & { came: ReadonlyMap<string, number> }) {
  const since = useSince(reactions)
  const pointing = usePointing()
  return ({ identity, local }: RoomParticipant): Doings => {
    const reaction = reactions.findLast((r) => (local ? r.local : r.by === identity))
    const note = notes.find((n) => n.by === identity)
    const reacted = reaction ? (since.get(reaction.id) ?? 0) : 0
    if (note && note.since > reacted) return { reaction, note, doing: note.asks ? 'asks' : 'says', since: note.since }
    const points = pointing.get(identity)
    if (points && points.since > reacted) return { reaction, note, doing: 'points', since: points.since }
    const arrived = came.get(identity)
    if (!reaction && arrived !== undefined) return { reaction, note, doing: 'hello', since: arrived }
    return { reaction, note, doing: reaction && GESTURE_OF[reaction.emoji], since: reacted }
  }
}

/** Where each head is on the stage, with what they react with over it: what is written goes over both. */
const EMOJI = 0.3
const headsOf = (seats: ReadonlyMap<string, Seat>, reacts: ReadonlySet<string>): ReadonlyMap<string, Head> =>
  new Map(
    [...seats].map(([id, s]) => [
      id,
      { x: s.x, top: s.foot - UNDER_FOOT - s.size * (0.92 + (reacts.has(id) ? EMOJI : 0)), wide: s.size * 0.5 },
    ]),
  )

/** From someone's note to her light, for what is written to her. */
function toHer(
  seat: Seat,
  at: { up: number; aside: number } | undefined,
  note: Note | undefined,
  set: SetPlace | null,
) {
  if (!note?.toSophia || !at || !set) return {}
  const [her, top] = [{ x: set.stage.w / 2, y: set.stage.h * DOWN }, seat.foot - UNDER_FOOT - seat.size * 0.92]
  return {
    ['--her-x' as string]: `${(her.x - seat.x - at.aside).toFixed(0)}px`,
    ['--her-y' as string]: `${(her.y - (top - at.up - 26)).toFixed(0)}px`,
    ['--note-reads' as string]: `${String(Math.round(readFor(note.text) - 1000))}ms`,
  }
}

/** Whoever is seen by their camera isn't drawn as their figure as well. */
const isFilmed = ({ dataset }: HTMLElement) => dataset.camera === 'live' || dataset.camera === 'stopped'

/** Their name is put down before each once they are up on their seat, and drawn: nobody is named before they are seen. */
const SEATED = 0.55
function nameAsTheySit(list: HTMLElement): () => void {
  let waits = [...list.querySelectorAll<HTMLElement>('.gathered-seat[data-table]:not([data-here])')]
  let frame = 0
  const come = () => {
    waits = waits.filter((li) => {
      const face = li.querySelector<HTMLCanvasElement>('canvas.face')
      const sits = roomNow()?.scene.sits(li.dataset.actor ?? '') ?? 1
      const here = !face || isFilmed(li) || (shownOn(face).turn > 0 && sits > SEATED)
      if (here) li.setAttribute('data-here', '')
      return !here
    })
    frame = waits.length > 0 ? requestAnimationFrame(come) : 0
  }
  come()
  return () => cancelAnimationFrame(frame)
}

/** The room draws whoever sits in it, from the figures here (sitting.ts), each time one of them is another. */
function useInRoom(list: RefObject<HTMLElement | null>, set: SetPlace | null, who: string) {
  useLayoutEffect(() => {
    // Nobody sits in it: whoever left the call, or was in it when this person left, isn't seen there.
    if (!set || !list.current) {
      roomNow()?.scene.seats([])
      return undefined
    }
    const all = [...list.current.querySelectorAll<HTMLElement>('.gathered-seat[data-table]')].flatMap((li) => {
      const from = li.querySelector<HTMLCanvasElement>('canvas.face')
      const side = li.dataset.side === '-1' ? -1 : 1
      const at = isFilmed(li) ? null : sitsAt(set.which, side, Number(li.dataset.seat))
      return from && at ? [{ id: li.dataset.actor ?? '', from, at, size: FIGURE, is: () => shownOn(from) }] : []
    })
    roomNow()?.scene.seats(all)
    const named = nameAsTheySit(list.current)
    const quiet = onFace(() => roomNow()?.scene.stirs())
    return () => {
      named()
      quiet()
    }
  }, [list, set, who])
  useLayoutEffect(seatedAgain)
  useEffect(() => () => roomNow()?.scene.seats([]), [])
}

/** The way back, once one has moved the eye. */
function SitBack() {
  return useAway() ? (
    <button type="button" className="set-back arrive" onClick={sitBack}>
      Back to your seat
    </button>
  ) : null
}

interface SeatedProps {
  person: RoomParticipant
  seat: Seat
  set: SetPlace | null
  holds: boolean
  revision: number
  figure: string
  doings: Doings
  at: { up: number; aside: number } | undefined
  /** There is something over their head already: `at` is from over that. */
  over: boolean
  /** Their camera, where it is on; and how that is, told as it is another. */
  feed: VideoFeed | undefined
  camera: Camera | undefined
  onCamera: (identity: string, is: Camera | null) => void
}

/** By the keyboard, one goes to someone as by a press on them (map/set/look.ts). */
const Goes = ({ person, seat }: Pick<SeatedProps, 'person' | 'seat'>) =>
  person.local ? null : (
    <button
      type="button"
      className="gathered-goes"
      aria-label={`Look at ${shortName(person.name)}`}
      onClick={() => seat.table && goTo(seat.table)}
    />
  )

/** What is over their head now. */
const Over = ({
  person,
  seat,
  doings,
  at,
  over,
  figured,
}: Pick<SeatedProps, 'person' | 'seat' | 'doings' | 'at' | 'over'> & { figured: boolean }) => (
  <OverHead
    reaction={doings.reaction}
    note={doings.note}
    at={at}
    // Who has a figure raises its own hand (alive.ts).
    hand={!!person.handRaised && !figured}
    under={over ? seat.size * EMOJI : 0}
  />
)

/** Which seat of the room's they are on, for the eye (map/set/look.ts) and what draws them. */
const atTable = ({ table }: Seat, set: SetPlace | null) =>
  table && set ? { 'data-table': set.which, 'data-side': table.side, 'data-seat': table.seat } : {}

/** They are there as their figure, and not as the picture of their camera. */
const isFigured = (figure: string, camera: Camera | undefined) =>
  hasFigure(figure) && camera !== 'live' && camera !== 'stopped'

function Seated(props: SeatedProps) {
  const { person, seat, set, holds, revision, figure, doings, at: from, over, feed, camera, onCamera } = props
  const { note, doing, since } = doings
  const { identity } = person
  const onIs = useCallback((is: Camera | null) => onCamera(identity, is), [identity, onCamera])
  const at = from && { ...from, up: from.up + (over ? seat.size * EMOJI : 0) }
  return (
    <li
      className="gathered-seat"
      data-actor={person.identity}
      data-floor={holds || undefined}
      data-speaking={person.speaking || undefined}
      data-hand={person.handRaised || undefined}
      data-camera={camera}
      {...atTable(seat, set)}
      data-doing={doing}
      data-since={doing && since}
      style={{ ...placed(seat), ...behind(seat, set), ...toHer(seat, at, note, set) }}
    >
      <span className="gathered-behind">
        <span className="gathered-body" data-anchor>
          {holds && <span key={revision} className="gathered-floor" aria-hidden />}
          <Face id={figure}>
            <span className="orbit">{shortName(person.name).charAt(0)}</span>
          </Face>
          {feed && <SeatCamera {...{ feed, onIs }} />}
        </span>
      </span>
      {seat.table && <Over {...{ person, seat, doings, at, over }} figured={isFigured(figure, camera)} />}
      <Said {...{ person, holds }} coming={camera === 'comes'} />
      {seat.table && <Goes {...{ person, seat }} />}
    </li>
  )
}

const isAtTable = (seats: ReadonlyMap<string, Seat> | null) =>
  seats !== null && [...seats.values()].some((s) => s.table)

/** How each camera that is on is, as its seat says it. */
function useCameras() {
  const [cameras, setCameras] = useState<ReadonlyMap<string, Camera>>(() => new Map())
  const onCamera = useCallback((identity: string, is: Camera | null) => {
    setCameras((was) => {
      if ((was.get(identity) ?? null) === is) return was
      const next = new Map(was)
      if (is) next.set(identity, is)
      else next.delete(identity)
      return next
    })
  }, [])
  return { cameras, onCamera }
}

/** Where each is: at the table of the room, or as they are gathered without one; null where they don't fit as figures. */
function useSeats({ stage, people, figure }: Pick<Props, 'stage' | 'people' | 'figure'>) {
  const [room, set] = [useFree(stage), useSetPlace()]
  // The table has so many seats: whoever is heard has one, and never this person's.
  const { here, more } = useSeated(people, set !== null)
  const sides = useSides(here)
  // The table is for everyone, whoever has made a figure and whoever is their light; with no table it takes one who has.
  const atIt = room && set && seated(sides, set, room)
  const seats = atIt ?? (room && here.some((p) => hasFigure(figure(p))) ? gather(sides, room) : null)
  return { room, set, here, more, sides, seats }
}

function Gathered(props: Props) {
  const { people, floor, revision, figure, level, sophiaSpeaks, reactions, notes, feeds } = props
  useFigures()
  const { room, set, here, more, sides, seats } = useSeats(props)
  useVoices(here, seats, { floor, level, sophiaSpeaks })
  const settled = useSettled(seats !== null)
  const doings = useDoings({ reactions, notes, came: useCame(here, settled) })
  const list = useRef<HTMLUListElement>(null)
  const inRoom = isAtTable(seats)
  const { cameras, onCamera } = useCameras()
  // Whoever is there as their light until their figure is made, or heard of, is drawn from then on.
  const figured = here.filter((p) => hasFigure(figure(p))).map((p) => p.identity)
  useInRoom(list, inRoom ? set : null, `${told(sides)} ${[...cameras].flat().join(' ')} ${figured.join(' ')}`)
  if (!seats) return <Presences {...{ people, floor, revision }} />
  const reacts = new Set(here.filter((p) => doings(p).reaction ?? p.handRaised).map((p) => p.identity))
  const places = placesOf(headsOf(seats, reacts), notes, room?.width ?? 0)
  const cameraOf = (id: string) => feeds.find((f) => f.identity === id && f.source === 'camera')
  return (
    <>
      {inRoom && <SitBack />}
      <ul ref={list} className="gathered" aria-label="In the room" data-settled={settled || undefined}>
        {here.map((person) => {
          const seat = seats.get(person.identity)
          return (
            seat && (
              <Seated
                key={person.identity}
                {...{ person, seat, set, revision, onCamera }}
                holds={floor.holder?.identity === person.identity}
                figure={figure(person)}
                doings={doings(person)}
                at={places.get(person.identity)}
                over={reacts.has(person.identity)}
                feed={inRoom ? cameraOf(person.identity) : undefined}
                camera={cameras.get(person.identity)}
              />
            )
          )
        })}
      </ul>
      {inRoom && <SeatsMore more={more} />}
    </>
  )
}

/** The people in the room, with what is being written in it. */
export function InTheRoom({
  written,
  ...room
}: Omit<Props, 'notes'> & { written: readonly DiscussionEntry[] | undefined }) {
  const notes = useNotes(
    written,
    room.people.map((p) => p.identity),
  )
  return <Gathered {...room} notes={notes} />
}
