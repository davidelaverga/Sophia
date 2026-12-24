// Office or Clear, both by their names and the one it is marked (docs/plans/one-place-two-ways.md). It is pressed, or pulled: the
// room is then as far between the two as the hand has it, and goes on to the nearer one when it lets go.
import { useRef, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import { Tip } from '@sophia/ui'
import { useCommands } from '../../../app/useCommands.ts'
import { goClear, onRoomView, pulledTo, pullRoom, turnRoom, useClear } from '../room-view.ts'
import './mode-switch.css'

const WAYS = [
  { clear: false, name: 'Office', is: 'With walls and furniture. Only your view changes' },
  { clear: true, name: 'Clear', is: 'The same room, without the decor. Only your view changes' },
] as const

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

const within = (n: number) => Math.min(1, Math.max(0, n))

/** How far the mark goes from the one to the other, in pixels. */
const way = (el: HTMLElement) => el.clientWidth / 2

function usePull() {
  const hand = useRef<Hand | null>(null)
  /** The press that ends a pull is none. */
  const pulled = useRef(false)
  const down = (e: PointerEvent<HTMLElement>) => {
    pulled.current = false
    if (e.button !== 0) return
    const [x, at] = [e.clientX, performance.now()]
    const mark = e.currentTarget.style.getPropertyValue('--clear')
    hand.current = { id: e.pointerId, x, from: Number(mark), far: false, was: { x, at }, speed: 0 }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const held = hand.current
    if (held?.id !== e.pointerId) return
    const off = e.clientX - held.x
    if (!held.far && Math.abs(off) < PRESS) return
    if (!held.far) e.currentTarget.setPointerCapture(e.pointerId)
    held.far = pulled.current = true
    const now = performance.now()
    held.speed = (e.clientX - held.was.x) / Math.max(1, now - held.was.at)
    held.was = { x: e.clientX, at: now }
    pullRoom(within(held.from + off / way(e.currentTarget)))
  }
  const up = (e: PointerEvent<HTMLElement>) => {
    const held = hand.current
    hand.current = null
    const at = pulledTo()
    if (!held?.far || at === null) return
    const clear = at + (held.speed * THROWN) / way(e.currentTarget) > 0.5
    goClear(clear)
    pullRoom(null)
  }
  return { pulled, on: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } }
}

export function ModeSwitch() {
  const clear = useClear()
  const held = useSyncExternalStore(onRoomView, pulledTo, () => null)
  const { pulled, on } = usePull()
  useCommands([
    {
      id: 'room-way',
      words: clear ? 'Show the office' : 'Clear the room',
      group: 'room',
      also: ['office', 'clear', 'view', 'background'],
      key: 'v',
      run: turnRoom,
    },
  ])
  const is: CSSProperties = { ['--clear' as string]: held ?? (clear ? 1 : 0) }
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
      {WAYS.map((one) => (
        <button
          key={one.name}
          type="button"
          role="radio"
          className="has-tip"
          aria-checked={one.clear === clear}
          tabIndex={one.clear === clear ? 0 : -1}
          onClick={() => {
            if (!pulled.current) goClear(one.clear)
          }}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            turnRoom()
            const other = e.currentTarget.parentElement?.querySelector<HTMLElement>('[aria-checked="false"]')
            other?.focus()
          }}
        >
          {one.name}
          <Tip label={one.is} keys="V" align="start" />
        </button>
      ))}
    </div>
  )
}
