// The board of the room as it is seen from over it (docs/plans/map-from-above.md): Tasks' own cards, each where Tasks has it, in
// the colour of how it stands, as large as a board is from there: they are told apart, and not read. Its name is on it in ink.
import { useEffect, useRef } from 'react'
import { inksFrom, type AfarInks } from './afar-inks.ts'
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
/** Its name, on the line the columns have theirs on. */
const NAME = { x: 40, y: 58, size: 54 }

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

function drawn(islands: readonly Island[], inks: AfarInks): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = WIDE * FINE
  canvas.height = Math.round(HIGH * FINE)
  const on = canvas.getContext('2d')
  if (!on) return null
  on.scale(FINE, FINE)
  const asked = { open: null, narrow: false, changed: new Map(), lines: [], room: true, year: 0 }
  for (const { spots } of boardOf(islands, asked).lands) for (const spot of spots) cardOn(on, spot, inks)
  on.fillStyle = inks.ink
  on.font = `600 ${String(NAME.size)}px ${inks.family}`
  on.letterSpacing = '-0.8px'
  on.fillText('Tasks', NAME.x, NAME.y)
  return canvas
}

/** From the board itself one goes up first: until then it is too large to be only its name. */
const GOES_UP = 620

/** Writes it for as long as the room is seen so. */
export function useTasksAfar(on: boolean, islands: readonly Island[]): void {
  const world = useWorld()
  const written = useRef(false)
  useEffect(() => {
    if (!on || !world || world === 'none') return undefined
    let live = true
    const write = () => {
      written.current = true
      void document.fonts.ready.then(() => {
        if (live) roomNow()?.scene.writes(drawn(islands, inksFrom(document.documentElement)), 0)
      })
    }
    const timer = setTimeout(write, written.current ? 0 : GOES_UP)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [on, world, islands])
  useEffect(() => {
    if (!on) return undefined
    return () => {
      written.current = false
      roomNow()?.scene.writes(null)
    }
  }, [on])
}
