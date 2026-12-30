// The room is the way about it (docs/plans/studio-room.md): what in it is a section's own place says so under the pointer,
// with light on it, and a press goes there. It is the bar's own link that is pressed, so it is offered only where the bar
// offers it, and whoever has no pointer has the bar.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Order } from '../../../app/map.ts'
import { roomNow } from '../world/world.ts'
import { NAMED, placeAt, type PlaceIn } from './places-in.ts'
import { pressedBy } from './pressing.ts'
import { linkTo } from './way-to.ts'
import './room-places.css'

/** Each by its section's address; and what it is called there. */
const GOES: Record<PlaceIn, { to: Order; name: string }> = {
  board: { to: 'work', name: 'Tasks' },
  table: { to: 'goals', name: 'Goals' },
  shelf: { to: 'knowledge', name: 'Knowledge' },
  window: { to: 'updates', name: 'Updates' },
}

interface Props {
  stage: RefObject<HTMLElement | null>
  /** What of the stage is the room itself, and nothing that stands on it. */
  isRoom: (e: PointerEvent) => boolean
  /** Something is open, or on its way: the room is only behind it. */
  busy: boolean
}

interface On {
  place: PlaceIn
  x: number
  y: number
}

const within = (n: number, most: number, edge: number) => Math.min(most - edge, Math.max(edge, n))

/** What is under the pointer; and where its name is, which is on it as far as that is in sight. */
function under(e: PointerEvent): On | null {
  const scene = roomNow()?.scene
  const ray = scene?.ray({ x: e.clientX, y: e.clientY })
  const place = ray ? placeAt(ray) : null
  if (!scene || !place || !linkTo(GOES[place].to)) return null
  const at = scene.where(NAMED[place])
  if (!at) return null
  return { place, x: within(at.x, innerWidth, 70), y: within(at.y, innerHeight, 140) }
}

/** A hand that moved more than this looked around. */
const PRESS = 5

function usePlaceUnder({ stage, isRoom, busy }: Props) {
  const [on, setOn] = useState<On | null>(null)
  const asks = useRef({ isRoom, busy })
  useEffect(() => {
    asks.current = { isRoom, busy }
  })
  useEffect(() => {
    const el = stage.current
    if (!el) return undefined
    let began: { x: number; y: number } | null = null
    const see = (e: PointerEvent) => {
      const free = e.pointerType !== 'touch' && e.buttons === 0 && !asks.current.busy && asks.current.isRoom(e)
      // A line of the board is before the board itself.
      const line = pressedBy(free ? (roomNow()?.scene.ray({ x: e.clientX, y: e.clientY }) ?? null) : null)
      el.toggleAttribute('data-line-on', line !== null)
      // What has the board is before the room: until it is left there is nowhere else to go by it.
      const next = free && !line && !el.hasAttribute('data-made') ? under(e) : null
      setOn((was) => (was?.place === next?.place ? was : next))
      return line ? line.press : next ? () => linkTo(GOES[next.place].to)?.click() : null
    }
    const down = (e: PointerEvent) => {
      began = { x: e.clientX, y: e.clientY }
    }
    const up = (e: PointerEvent) => {
      const still = began && Math.hypot(e.clientX - began.x, e.clientY - began.y) < PRESS
      began = null
      const press = still && e.button === 0 && e.type === 'pointerup' ? see(e) : null
      press?.()
    }
    const out = () => {
      pressedBy(null)
      setOn(null)
    }
    // Something has the board now, and the eye goes there: what the pointer was on isn't under it any more, though it is still.
    const made = new MutationObserver(() => el.hasAttribute('data-made') && out())
    made.observe(el, { attributes: true, attributeFilter: ['data-made'] })
    el.addEventListener('pointermove', see)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointerleave', out)
    return () => {
      made.disconnect()
      el.removeEventListener('pointermove', see)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointerleave', out)
    }
  }, [stage])
  return busy ? null : on
}

export function RoomPlaces(props: Props) {
  const { stage } = props
  const on = usePlaceUnder(props)
  const place = on?.place ?? null
  useEffect(() => {
    stage.current?.toggleAttribute('data-place-on', place !== null)
    roomNow()?.scene.points(place)
  }, [stage, place])
  useEffect(() => () => roomNow()?.scene.points(null), [])
  return on ? (
    <span
      key={on.place}
      className="room-place"
      style={{ ['--x' as string]: `${on.x.toFixed(0)}px`, ['--y' as string]: `${on.y.toFixed(0)}px` }}
      aria-hidden
    >
      {GOES[on.place].name}
    </span>
  ) : null
}
