// The keyboard on the map: Esc steps out, an arrow goes to what is nearest that way, and after a press the focus goes where
// the person went.
import { useEffect, useRef, type RefObject } from 'react'
import { nextThatWay, type Way } from './camera.ts'
import type { Chart, Land, Point, Spot } from './map-layout.ts'
import type { At } from './use-chart.ts'
import { placeKey, type Where } from './use-where.ts'

const element = (attribute: string, key: string) => `[${attribute}="${CSS.escape(key)}"]`

/** What takes the focus after going from one place to another; null when it is the panel's to take, or nobody's. */
function focusAfter(from: Where, to: Where): string | null {
  if (to.at === 'piece') return null
  if (from.at === 'piece') return element('data-key', from.key)
  if (to.at === 'island') return element('data-heart', to.id)
  return from.at === 'island' ? element('data-island', from.id) : null
}

/** After a press, the focus goes where the person went: into the goal, back onto the piece or the goal they left. */
export function useFollowFocus(stage: RefObject<HTMLElement | null>, where: Where) {
  const before = useRef(where)
  const pressed = useRef(false)
  useEffect(() => {
    const from = before.current
    before.current = where
    if (!pressed.current || placeKey(from) === placeKey(where)) return
    pressed.current = false
    const to = focusAfter(from, where)
    if (to) stage.current?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true })
  }, [stage, where])
  return pressed
}

const WAYS: Readonly<Record<string, Way>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

interface Stop extends Point {
  id: string
  to: string
}

const pieceStop = ({ x, y, piece: { key } }: Spot): Stop => ({ x, y, id: key, to: element('data-key', key) })
/** By where its name is in a list, over its rows; else by its middle. */
const nameStop = ({ x, y, island: { id }, reads, enters, name }: Land): Stop => ({
  x: reads && enters ? 0 : x,
  y: reads && enters ? name.y : y,
  id,
  to: element('data-island', id),
})

/** What an arrow can reach: inside a goal its pieces, from afar the goals. */
const stopsOf = (chart: Chart, at: At): Stop[] =>
  at.land || chart.lands.some((l) => l.reads)
    ? (at.land && !at.land.reads
        ? [at.land]
        : chart.lands.filter((l) => l.reads || l === at.land || chart.look?.rolls)
      ).flatMap((l) => [
        ...(chart.look?.rolls && l.enters ? [nameStop(l)] : []),
        ...(l.reads || l === at.land ? l.spots.map(pieceStop) : []),
      ])
    : chart.lands.map(nameStop)

function nextStop(on: HTMLElement, chart: Chart, at: At, way: Way): Stop | null {
  const stops = stopsOf(chart, at)
  const here = on.dataset.key ?? on.dataset.island
  const from = stops.find((p) => p.id === here) ?? at.land ?? { x: 0, y: 0 }
  return nextThatWay(from, stops, way)
}

type Pressed = Pick<KeyboardEvent, 'key' | 'target' | 'preventDefault'>

/** Esc steps out, where there is somewhere to; an arrow goes to the nearest piece that way, or from afar to the nearest goal. */
function mapKeys(stage: RefObject<HTMLElement | null>, chart: Chart, at: At, out: (() => void) | null) {
  return (e: Pressed) => {
    if (e.key === 'Escape' && out) {
      e.preventDefault()
      out()
      return
    }
    const way = WAYS[e.key]
    const on = e.target instanceof HTMLElement ? e.target : null
    if (!way || !on || on.closest('[data-own]')) return
    const next = nextStop(on, chart, at, way)
    if (!next) return
    e.preventDefault()
    // A list goes under the window to where the focus is.
    const scrolls = stage.current?.dataset.rows !== undefined
    stage.current?.querySelector<HTMLElement>(next.to)?.focus({ preventScroll: !scrolls })
  }
}

/** The map's keys, also for a person who has only moved it by hand: a drag leaves the focus nowhere, and Esc still works. */
export function useMapKeys(stage: RefObject<HTMLElement | null>, chart: Chart, at: At, out: (() => void) | null) {
  const keys = mapKeys(stage, chart, at, out)
  const latest = useRef(keys)
  useEffect(() => {
    latest.current = keys
  })
  useEffect(() => {
    const nowhere = (e: KeyboardEvent) => {
      if (e.target === document.body && !e.defaultPrevented) latest.current(e)
    }
    document.addEventListener('keydown', nowhere)
    return () => document.removeEventListener('keydown', nowhere)
  }, [])
  return keys
}
