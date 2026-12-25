// The board of the room as it is seen from over it (docs/plans/map-from-above.md): Tasks' own cards, each where Tasks has it, in
// the colour of how it stands, as large as a board is from there: they are told apart, and not read. Its name is on it in ink.
import { useEffect, useRef } from 'react'
import { inksFrom, type AfarInks } from './afar-inks.ts'
import { newTasks } from './afar-news.ts'
import type { Island } from '../map-model.ts'
import { boardOf } from '../order-board.ts'
import type { Spot } from '../map-layout.ts'
import { roomNow, useWorld } from '../world/world.ts'
import { BOARD } from './place.ts'

/** The board in the units it is laid out in (order-board.ts), and how many dots each of those has. */
const WIDE = 1360
const HIGH = (WIDE / BOARD.w) * BOARD.h
const FINE = 1.5
const CARD = { round: 13, side: 7 }
/** Its name, on the line the columns have theirs on; and after it how many of them are new. */
const NAME = { x: 40, y: 58, size: 54 }
const NEW = { after: 26, size: 46 }
/** On the corner of a card that is new, and what it has round it. */
const DOT = { r: 13, ring: 7, in: 11 }

function cardOn(on: CanvasRenderingContext2D, { x, y, w, h, piece }: Spot, inks: AfarInks) {
  const { top, side, glow } = inks.cards[piece.standing]
  const [left, up] = [x - w / 2, y - h / 2]
  const shape = (by: number) => {
    on.beginPath()
    on.roundRect(left, up + by, w, h, CARD.round)
    on.fill()
  }
  on.save()
  on.shadowColor = glow ?? inks.shade
  on.shadowBlur = glow ? 46 : 16
  on.shadowOffsetY = glow ? 0 : 9
  on.fillStyle = side
  shape(CARD.side)
  on.restore()
  on.fillStyle = top
  shape(0)
}

function dotOn(on: CanvasRenderingContext2D, { x, y, w, h }: Spot, inks: AfarInks) {
  const at = [x + w / 2 - DOT.in, y - h / 2 + DOT.in] as const
  for (const [r, ink] of [
    [DOT.r + DOT.ring, inks.paper],
    [DOT.r, inks.ink],
  ] as const) {
    on.fillStyle = ink
    on.beginPath()
    on.arc(...at, r, 0, 2 * Math.PI)
    on.fill()
  }
}

type Fresh = ReadonlyMap<string, string>
function drawn(islands: readonly Island[], fresh: Fresh, inks: AfarInks): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = WIDE * FINE
  canvas.height = Math.round(HIGH * FINE)
  const on = canvas.getContext('2d')
  if (!on) return null
  on.scale(FINE, FINE)
  const asked = { open: null, narrow: false, changed: new Map(), lines: [], room: true, year: 0 }
  const cards = boardOf(islands, asked).lands.flatMap(({ spots }) => spots)
  for (const card of cards) cardOn(on, card, inks)
  const isNew = cards.filter(({ piece }) => fresh.has(piece.key))
  for (const card of isNew) dotOn(on, card, inks)
  on.fillStyle = inks.ink
  on.font = `600 ${String(NAME.size)}px ${inks.family}`
  on.letterSpacing = '-0.8px'
  on.fillText('Tasks', NAME.x, NAME.y)
  if (isNew.length > 0) {
    const x = NAME.x + on.measureText('Tasks').width + NEW.after
    on.font = `500 ${String(NEW.size)}px ${inks.family}`
    on.fillText(newTasks(isNew.length), x, NAME.y)
  }
  return canvas
}

/** From the board itself one goes up first: until then it is too large to be only its name. */
const GOES_UP = 620

/** Writes it for as long as the room is seen so. */
export function useTasksAfar(on: boolean, islands: readonly Island[], fresh: Fresh): void {
  const world = useWorld()
  const written = useRef(false)
  useEffect(() => {
    if (!on || !world || world === 'none') return undefined
    let live = true
    const write = () => {
      written.current = true
      void document.fonts.ready.then(() => {
        if (live) roomNow()?.scene.writes(drawn(islands, fresh, inksFrom(document.documentElement)), 0)
      })
    }
    const timer = setTimeout(write, written.current ? 0 : GOES_UP)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [on, world, islands, fresh])
  useEffect(() => {
    if (!on) return undefined
    return () => {
      written.current = false
      roomNow()?.scene.writes(null)
    }
  }, [on])
}
