// What someone brought to the room (goes-along.ts) goes to its place on the board, from where it was on the page one came from: it is one thing all the
// way, and there it is the board's.
import { useLayoutEffect } from 'react'
import type { Page, Size } from '../set/ink.ts'
import { BOARD } from '../set/place.ts'
import { roomNow } from '../world/world.ts'
import { alongNow, arrived } from './goes-along.ts'
import type { Making } from './making.ts'

const GOES = 1050
/** Slow as it leaves and as it comes. */
const gently = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

export function Arrives({ open, page, size }: { open: Making | null; page: Page | null; size: Size }) {
  const of = open?.id
  const picture = page?.pictures?.[0]
  const at = picture && JSON.stringify([picture.x + picture.w / 2, picture.y + picture.h / 2, picture.w])
  useLayoutEffect(() => {
    const along = alongNow()
    if (!at || !along || along.of !== of || size.w === 0) return undefined
    const [x = 0, y = 0, w = 0] = JSON.parse(at) as number[] // oxlint-disable-line typescript/no-unsafe-type-assertion
    const on = { x: (x / size.w - 0.5) * BOARD.w, y: BOARD.y, z: BOARD.z + (0.5 - y / size.h) * BOARD.h }
    const { el, from } = along
    const began = performance.now()
    let next = 0
    // The board is come up to meanwhile: it goes to where its place is by then.
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / GOES)
      const to = roomNow()?.scene.where(on)
      if (!to || t === 1) return arrived()
      const wide = (w / size.w) * BOARD.w * to.metre
      const by = gently(t)
      const between = (a: number, b: number) => a + (b - a) * by
      const k = between(1, wide / from.width)
      const [px, py] = [between(from.x + from.width / 2, to.x), between(from.y + from.height / 2, to.y)]
      el.style.transform = `translate(${String(px - (from.width * k) / 2)}px, ${String(py - (from.height * k) / 2)}px) scale(${String(k)})`
      next = requestAnimationFrame(step)
      return undefined
    }
    step()
    return () => cancelAnimationFrame(next)
  }, [of, at, size])
  return null
}
