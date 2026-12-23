// The people in the room, gathered around Sophia's light (docs/plans/table-figures.md): each as the figure they made, or as
// the light with their initial the room always had. Where nobody has one, or they don't all fit (gather.ts), it is the
// room's own way of having them (Presences.tsx). What is said of someone is the same in both.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Icon } from '@sophia/ui'
import { Presences } from '../voice/Presences.tsx'
import { mutedMic, presenceRole, shortName, type FloorView, type RoomParticipant } from '../voice/room-view.ts'
import { Face, hasFigure } from './Face.tsx'
import { arrivalOrder } from '../voice/tile-view.ts'
import { gather, sided, WIDE, type Room, type Seat, type Sides } from './gather.ts'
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

export function Gathered({ stage, people, floor, revision, figure }: Props) {
  useFigures()
  const room = useFree(stage)
  const sides = useSides(people)
  const seats = room && people.some((p) => hasFigure(figure(p))) ? gather(sides, room) : null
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
              style={placed(seat)}
            >
              <span className="gathered-body" data-anchor>
                {holds && <span key={revision} className="gathered-floor" aria-hidden />}
                <Face id={figure(person)}>
                  <span className="orbit">{shortName(person.name).charAt(0)}</span>
                </Face>
              </span>
              <Said {...{ person, holds }} />
            </li>
          )
        )
      })}
    </ul>
  )
}
