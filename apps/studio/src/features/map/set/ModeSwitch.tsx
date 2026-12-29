// How the room looks, by its names and the one it is marked (docs/plans/one-place-two-ways.md): Office or Plain, and in the call also Faces, where whoever is
// in it is as large as there is room for (docs/plans/call-thread.md). It is pressed, or pulled: between the first two the room is as far
// as the hand has it; and it goes on to the nearest once that lets go.
import {
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { Icon, Tip } from '@sophia/ui'
import { useCommands } from '../../../app/useCommands.ts'
import { seeFaces, seesFaces, useFaces } from '../../voice/table.ts'
import { goClear, isClear, onRoomView, pulledTo, pullRoom, turnRoom, useClear } from '../room-view.ts'
import { parties } from '../world/heavens.ts'
import './mode-switch.css'

const WAYS = [
  { name: 'Office', icon: 'office', is: 'With walls and furniture. Only your view changes', keys: 'V' },
  { name: 'Plain', icon: 'plain', is: 'The same room, without the decor. Only your view changes', keys: 'V' },
  { name: 'Faces', icon: 'faces', is: 'Everyone’s face, large. Only your view changes', keys: undefined },
] as const
const FACES = 2

/** A hand that moved less than this pressed; and how far on it is thrown by how fast it was let go, in milliseconds. */
const PRESS = 4
const THROWN = 140

interface Hand {
  id: number
  x: number
  from: number
  far: boolean
  /** Where it was, and when, just before now. */
  was: { x: number; at: number }
  speed: number
}

/** To one of them, by its place. */
function goTo(way: number): void {
  seeFaces(way === FACES)
  if (way !== FACES) goClear(way === 1)
}
/** Which of them it is, with as many as there are. */
const nowAt = (stops: number): number => (stops > FACES && seesFaces() ? FACES : isClear() ? 1 : 0)

/** How far the mark goes from one to the next, in pixels. */
const way = (el: HTMLElement, stops: number) => el.clientWidth / stops

function usePull(stops: number) {
  const hand = useRef<Hand | null>(null)
  const [held, setHeld] = useState<number | null>(null)
  /** The press that ends a pull is none. */
  const pulled = useRef(false)
  const within = (n: number) => Math.min(stops - 1, Math.max(0, n))
  const down = (e: PointerEvent<HTMLElement>) => {
    pulled.current = false
    if (e.button !== 0) return
    const [x, at] = [e.clientX, performance.now()]
    hand.current = { id: e.pointerId, x, from: nowAt(stops), far: false, was: { x, at }, speed: 0 }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const is = hand.current
    if (is?.id !== e.pointerId) return
    const off = e.clientX - is.x
    if (!is.far && Math.abs(off) < PRESS) return
    if (!is.far) e.currentTarget.setPointerCapture(e.pointerId)
    is.far = pulled.current = true
    const now = performance.now()
    is.speed = (e.clientX - is.was.x) / Math.max(1, now - is.was.at)
    is.was = { x: e.clientX, at: now }
    const to = within(is.from + off / way(e.currentTarget, stops))
    setHeld(to)
    // Of the faces there is nothing between: the room is seen to clear on the way there.
    if (!seesFaces()) pullRoom(Math.min(1, to))
  }
  const up = (e: PointerEvent<HTMLElement>) => {
    const is = hand.current
    hand.current = null
    if (!is?.far || held === null) return
    goTo(Math.round(within(held + (is.speed * THROWN) / way(e.currentTarget, stops))))
    pullRoom(null)
    setHeld(null)
  }
  return { held, pulled, on: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } }
}

/** The same by their words, for the palette, and the one key. */
function useWays(at: number, clear: boolean, faces: boolean) {
  useCommands([
    // Only for whoever types it: over the town, in the windows.
    {
      id: 'fireworks',
      words: 'Fireworks',
      group: 'room',
      typed: true,
      also: ['party', 'new year', 'celebrate'],
      run: parties,
    },
    {
      id: 'room-way',
      words: clear ? 'Show the office' : 'Show the room plain',
      group: 'room',
      also: ['office', 'plain', 'clear', 'view', 'background'],
      key: 'v',
      run: () => (at === FACES ? seeFaces(false) : turnRoom()),
    },
    {
      id: 'room-faces',
      words: at === FACES ? 'Back to the table' : 'See everyone’s face',
      group: 'room',
      also: ['faces', 'gallery', 'grid', 'video', 'table'],
      run: faces ? () => seeFaces(at !== FACES) : undefined,
    },
  ])
}

/** `faces`: whoever is in the call is here to be seen. */
export function ModeSwitch({ faces = false }: { faces?: boolean }) {
  const [clear, seen] = [useClear(), useFaces()]
  const stops = faces ? WAYS.length : 2
  const at = faces && seen ? FACES : clear ? 1 : 0
  const room = useSyncExternalStore(onRoomView, pulledTo, () => null)
  const { held, pulled, on } = usePull(stops)
  useWays(at, clear, faces)
  const is: CSSProperties = { ['--to' as string]: held ?? room ?? at, ['--stops' as string]: stops }
  const key = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
    if (by === undefined) return
    e.preventDefault()
    const to = (at + by + stops) % stops
    goTo(to)
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus()
  }
  return (
    <div
      className="ways"
      role="radiogroup"
      aria-label="How the room looks"
      data-held={held !== null || undefined}
      style={is}
      {...on}
    >
      <span className="ways-mark" aria-hidden />
      {WAYS.slice(0, stops).map((one, i) => (
        <button
          key={one.name}
          type="button"
          role="radio"
          className="has-tip"
          aria-checked={i === at}
          tabIndex={i === at ? 0 : -1}
          onClick={() => {
            if (!pulled.current) goTo(i)
          }}
          onKeyDown={key}
        >
          {/* As its mark where a phone has it on one line with the rest (voice/foot-more.css). */}
          <Icon name={one.icon} />
          {one.name}
          <Tip label={one.is} {...(one.keys ? { keys: one.keys } : {})} align="start" />
        </button>
      ))}
    </div>
  )
}
