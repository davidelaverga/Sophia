// The people in the room, gathered around Sophia's light (docs/plans/table-figures.md): each as the figure they made, or as
// the light with their initial the room always had. Where nobody has one, or they don't all fit (gather.ts), it is the
// room's own way of having them (Presences.tsx). What is said of someone is the same in both.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Icon } from '@sophia/ui'
import { Presences } from '../voice/Presences.tsx'
import { mutedMic, presenceRole, shortName, type FloorView, type RoomParticipant } from '../voice/room-view.ts'
import { Face, hasFigure } from './Face.tsx'
import { arrivalOrder } from '../voice/tile-view.ts'
import { roomNow } from '../map/world/world.ts'
import { useSetPlace } from '../map/set/now.ts'
import type { SetPlace } from '../map/set/place.ts'
import { maskOf } from '../map/set/plates.ts'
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

/** At the table, what of them is behind it isn't seen: the picture of that is the set's, laid where the set is. */
function behind({ x, foot, size, table }: Seat, set: SetPlace | null): CSSProperties {
  if (!table || !set) return {}
  // Their box ends a little under their foot, which is over their name (gathered.css).
  const [left, top] = [x - size / 2, foot - UNDER_FOOT - size * 0.95]
  return {
    // Seen from higher they are nearer each other: a name goes in over the table, clear of who is before them.
    ['--in' as string]: `${(set.which === 'tall' ? -table.side * size * (table.seat === 0 ? BESIDE_HER : NAMED_IN) : 0).toFixed(1)}px`,
    ['--hides' as string]: `${table.hides.toFixed(1)}px`,
    ['--behind' as string]: `url("${maskOf(set.which, table.side, table.seat)}")`,
    ['--behind-at' as string]: `${(set.left - left).toFixed(1)}px ${(set.top - top).toFixed(1)}px`,
    ['--behind-size' as string]: `${set.w.toFixed(1)}px ${set.h.toFixed(1)}px`,
  }
}
const UNDER_FOOT = 36
const NAMED_IN = 0.3
const BESIDE_HER = -0.12

const placed = ({ x, foot, size }: Seat): CSSProperties => ({
  ['--x' as string]: `${x.toFixed(1)}px`,
  ['--foot' as string]: `${foot.toFixed(1)}px`,
  ['--size' as string]: `${size.toFixed(1)}px`,
  zIndex: Math.round(foot),
})

/** Their name and what sets them apart. */
function Said({ person, holds }: { person: RoomParticipant; holds: boolean }) {
  const line = presenceRole(person, holds)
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
const LIGHTS = { speaks: 1, holds: 0.45 }
function useVoices(people: readonly RoomParticipant[], seats: ReadonlyMap<string, Seat> | null, floor: FloorView) {
  const voices = people.flatMap((p) => {
    const table = seats?.get(p.identity)?.table
    const gives = p.speaking ? LIGHTS.speaks : floor.holder?.identity === p.identity ? LIGHTS.holds : 0
    return table && gives > 0 ? [{ side: table.side, seat: table.seat, gives }] : []
  })
  const heard = voices.map((v) => `${String(v.side * (v.seat + 1))}:${String(v.gives)}`).join(' ')
  const latest = useRef(voices)
  useLayoutEffect(() => {
    latest.current = voices
  })
  useEffect(() => roomNow()?.scene.voices(latest.current), [heard])
  useEffect(() => () => roomNow()?.scene.voices([]), [])
}

export function Gathered({ stage, people, floor, revision, figure }: Props) {
  useFigures()
  const room = useFree(stage)
  const sides = useSides(people)
  const set = useSetPlace()
  const drawn = room !== null && people.some((p) => hasFigure(figure(p)))
  const seats = drawn ? ((set && seated(sides, set, room)) ?? gather(sides, room)) : null
  useVoices(people, seats, floor)
  const settled = useSettled(seats !== null)
  if (!seats) return <Presences {...{ people, floor, revision }} />
  return (
    <ul className="gathered" aria-label="In the room" data-settled={settled || undefined}>
      {people.map((person) => {
        const [seat, holds] = [seats.get(person.identity), floor.holder?.identity === person.identity]
        return (
          seat && (
            <li
              key={person.identity}
              className="gathered-seat"
              data-actor={person.identity}
              data-floor={holds || undefined}
              data-speaking={person.speaking || undefined}
              data-hand={person.handRaised || undefined}
              data-table={seat.table ? set?.which : undefined}
              style={{ ...placed(seat), ...behind(seat, set) }}
            >
              <span className="gathered-behind">
                <span className="gathered-body" data-anchor>
                  {holds && <span key={revision} className="gathered-floor" aria-hidden />}
                  <Face id={figure(person)}>
                    <span className="orbit">{shortName(person.name).charAt(0)}</span>
                  </Face>
                </span>
              </span>
              <Said {...{ person, holds }} />
            </li>
          )
        )
      })}
    </ul>
  )
}
