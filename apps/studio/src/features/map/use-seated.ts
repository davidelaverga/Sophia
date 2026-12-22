// The figures at the table (docs/plans/table-figures.md): each is drawn on its own place, and again only when something of
// it changed. They look at who speaks, or at Sophia's light while she does; where nothing should move, or a card is too
// slow for it, they sit still and only their light says who is heard.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { AT_REST, born, live, lookBeside, samePose, type Attends, type Living } from '../figure/alive.ts'
import { figureOf } from '../figure/kept.ts'
import { figureStudio, type Studio } from '../figure/studio.ts'
import type { Seated } from './people-view.ts'

export interface Table {
  seats: readonly Seated[]
  /** How loud someone in the call is now, 0…1. */
  level: (identity: string) => number
  /** Sophia is heard. */
  sophia: boolean
}

/** Between one drawing and the next, in milliseconds; and the most dots there are for one of the page's. */
const PACE = 38
const DOTS = 2
/** How lit someone is who speaks where nothing moves, and the least of it where it does, between two words. */
const STEADY = 0.6
const LEAST = 0.16
/** Up at her light, from the foot of the window. */
const UP = -0.2
const TO_HER = { least: 0.2, most: 0.56 }

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function attends({ seats, level, sophia }: Table, i: number, part: number): Attends {
  const seat = seats[i]
  const loud = seat?.speaking && seat.voice !== null ? Math.max(LEAST, level(seat.voice)) : null
  const speaks = seats.findIndex((s) => s.speaking)
  const hand = seat?.hand === true
  // Her light is at the left of the head of the window: who sits farther to the right turns more.
  if (sophia) return { yaw: -(TO_HER.least + (TO_HER.most - TO_HER.least) * part), pitch: UP, loud, hand }
  return { yaw: speaks < 0 ? 0 : lookBeside(speaks - i), pitch: 0, loud, hand }
}

/** Someone who sits still: their face to the person, and lit while they are heard. */
const stillOf = ({ loud }: Attends) => ({ ...AT_REST, voice: loud === null ? 0 : STEADY })

/** Each figure's canvas with whose it is, as large as it is shown. */
function placesIn(list: HTMLElement) {
  return [...list.querySelectorAll<HTMLCanvasElement>('canvas[data-figure]')].map((canvas) => {
    const size = Math.round(canvas.offsetWidth * Math.min(DOTS, window.devicePixelRatio || 1))
    if (canvas.width !== size) Object.assign(canvas, { width: size, height: size })
    return { canvas, id: canvas.dataset.figure ?? '', drawn: false }
  })
}

function sit(studio: Studio, list: HTMLElement, table: () => Table, lives: Map<string, Living>) {
  const places = placesIn(list)
  let [frame, last] = [0, performance.now()]
  const step = (now: number) => {
    frame = requestAnimationFrame(step)
    if (now - last < PACE) return
    const [t, dt, still] = [table(), Math.min(200, now - last), calm() || studio.slow()]
    last = now
    for (const place of places) {
      const i = t.seats.findIndex((s) => s.figure === place.id)
      const look = figureOf(place.id)
      if (i < 0 || !look) continue
      const was = lives.get(place.id) ?? born(now, Math.random)
      const to = attends(t, i, i / Math.max(1, t.seats.length - 1))
      const is = still ? { ...was, pose: stillOf(to) } : live(was, to, now, dt, Math.random)
      lives.set(place.id, is)
      if (place.drawn && samePose(was.pose, is.pose)) continue
      studio.draw(place.canvas, look, is.pose)
      place.drawn = true
    }
  }
  frame = requestAnimationFrame(step)
  return () => cancelAnimationFrame(frame)
}

/** `who`: said anew whenever someone comes, leaves, or changes their figure. */
export function useSeated(list: RefObject<HTMLElement | null>, table: Table, who: string) {
  const latest = useRef(table)
  useLayoutEffect(() => {
    latest.current = table
  })
  const lives = useRef(new Map<string, Living>())
  useEffect(() => {
    const [el, studio] = [list.current, who === '' ? null : figureStudio()]
    return el && studio ? sit(studio, el, () => latest.current, lives.current) : undefined
  }, [list, who])
}
