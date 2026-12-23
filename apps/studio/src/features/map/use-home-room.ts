// Home in the room (docs/plans/studio-room.md): your place at the table, before anyone else is there. What waits on you is
// written on the board, the project lies on the table before you, and Sophia's light is over it. It is seen from a little
// nearer than the Studio is, so going in there is people coming to sit down. The eye leans to the piece of what is said, and
// comes nearer to it once that is open. Said to the page by variables, for where its words stand (next/home/home-room.css).
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { someFigure } from '../figure/kept.ts'
import { figureStudio } from '../figure/studio.ts'
import { onStage, type Camera, type View } from './camera.ts'
import type { Box, Chart, Spot } from './map-layout.ts'
import { useClear } from './room-view.ts'
import { nearer } from './set/eye.ts'
import { BOARD, onMapFrom, onTable, type Lie } from './set/lie.ts'
import { HERS, layFor, lookOf, onSet, placeIn, SEATED, type Eye, type Lay, type SetPlace } from './set/place.ts'
import { solidRoom } from './set/solid.ts'
import { PHONE } from './table.ts'
import type { Look } from './use-camera.ts'
import { lampAgain } from './world/lamp.ts'
import { haveRoom, useWorld } from './world/world.ts'

const WHO = 'home'
/** So much nearer than one's seat in the Studio; how much it turns to a piece, and how much nearer it comes: said, or open. */
const NEARER = 0.42
const LEANS = { turn: 0.17, said: 0.14, open: 0.5, down: 0.015 }
/** How far down the page her light is, so that the board is clear of the bar; and how much the head goes with the pointer. */
const DOWN = 0.462
const HEAD = 0.42

/** With nothing on it yet the table is as large as with some. */
const NOTHING: Box = { left: 0, top: 0, right: 900, bottom: 340 }

/** The bar's height: the room is under it, as the Studio's stage is. */
const barOf = (page: Element | null) =>
  page?.querySelector('.places-bar, .vh-top')?.getBoundingClientRect().bottom ?? 64

const eyeFor = (lay: Lay, spot: Spot | null, open: boolean): Eye => {
  const seat = nearer(SEATED.wide, NEARER)
  if (!spot) return seat
  const [x, y] = [(spot.x - lay.x) / lay.metre, (lay.y - spot.y) / lay.metre]
  const turn = Math.atan2(x - seat.x, y - seat.y) * LEANS.turn * (open ? 1.6 : 1)
  return nearer({ ...seat, turn, down: seat.down + (open ? LEANS.down : 0) }, open ? LEANS.open : LEANS.said)
}

/** Where on the page the board and her light are, for one's own seat: the words don't sway with the eye. */
function sayWhere(page: HTMLElement, place: SetPlace, eye: Eye) {
  const at = (x: number, z: number) => onSet(place, { x, y: BOARD.y, z }, eye)
  const [w, h] = [BOARD.w / 2, BOARD.h / 2]
  const [corner, other, middle] = [at(-w, BOARD.z + h), at(w, BOARD.z - h), at(0, BOARD.z)]
  const her = onSet(place, HERS, eye)
  const on = page.querySelector('.vh-page')?.getBoundingClientRect()
  const px = {
    '--board-top': place.stage.y + corner.y,
    '--board-x': middle.x - (on?.left ?? 0),
    '--board-y': place.stage.y + corner.y - (on?.top ?? 0),
    '--board-w': other.x - corner.x,
    '--board-h': other.y - corner.y,
    '--her-at-x': her.x - (on?.left ?? 0),
    '--her-at-y': place.stage.y + her.y - (on?.top ?? 0),
  }
  for (const [name, n] of Object.entries(px)) page.style.setProperty(name, `${n.toFixed(1)}px`)
  page.dataset['room'] = ''
  lampAgain()
}

const VARS = ['--board-top', '--board-x', '--board-y', '--board-w', '--board-h', '--her-at-x', '--her-at-y']

/** Whether the room is here to be stood in; asked for once it is `wanted`. */
function useHere(wanted: boolean): boolean {
  const world = useWorld()
  const [here, setHere] = useState(false)
  useEffect(() => {
    if (!wanted || !world || world === 'none') return undefined
    let live = true
    void solidRoom()
      .then((room) => {
        if (!live) return
        world.scene.furnish(room)
        // One comes here from the Studio: who was at the table there goes from it.
        world.scene.seats([])
        setHere(true)
        // People are sat down next door: their figures get ready while one is here.
        if (someFigure()) figureStudio()
      })
      .catch(() => undefined)
    return () => {
      live = false
      setHere(false)
      haveRoom(WHO, null)
    }
  }, [world, wanted])
  return here
}

/** Null on a phone, where the room can't be drawn, and until it is here: Home is then as it was. */
export function useHomeRoom(
  stage: RefObject<HTMLElement | null>,
  chart: Chart,
  view: View | null,
  { spot, open }: { spot: Spot | null; open: boolean },
): { look: Look | null; sways: (c: Camera, view: View) => void } {
  const [w, h] = [view?.w ?? 0, view?.h ?? 0]
  const clear = useClear()
  const here = useHere(w > PHONE && !view?.flat && !clear)
  const box: Box = chart.lands.length > 0 ? chart.box : NOTHING
  const lay = useMemo(() => layFor(box), [box])
  const [bar, setBar] = useState(64)
  useLayoutEffect(() => {
    const is = barOf(stage.current?.closest('[data-next]') ?? null)
    if (Math.abs(is - bar) > 0.5) setBar(is)
  }, [stage, bar, w, h])
  const place = useMemo(
    () => (here && w > 0 ? placeIn({ x: 0, y: bar, w, h: h - bar }, DOWN) : null),
    [here, w, h, bar],
  )
  const on = place?.which === 'wide' ? place : null
  useEffect(() => {
    if (on) haveRoom(WHO, { which: 'wide', lie: onTable(lay), own: false, awake: true, behind: open })
  }, [on, lay, open])
  useLayoutEffect(() => {
    const page = stage.current?.closest<HTMLElement>('[data-next]')
    if (!page || !on) return undefined
    sayWhere(page, on, eyeFor(lay, null, false))
    return () => {
      delete page.dataset['room']
      for (const name of VARS) page.style.removeProperty(name)
    }
  }, [stage, on, lay])
  const look = useMemo(() => {
    if (!on) return null
    const { c, view: seen } = lookOf(on, eyeFor(lay, spot, open), lay, { w, h })
    return { c, view: { ...seen, ...(seen.pose && { pose: { ...seen.pose, leans: HEAD } }) } }
  }, [on, lay, spot, open, w, h])
  const sways = useCallback(
    (c: Camera, seen: View) => {
      const page = on && stage.current?.closest<HTMLElement>('[data-next]')?.querySelector<HTMLElement>('.vh-page')
      if (page) sway(page, on, onTable(lay), eyeFor(lay, null, false), { c, view: seen })
    },
    [stage, on, lay],
  )
  return { look, sways }
}

/** What is on the board and her light go with the room, whatever way the head or the eye leans. */
function sway(page: HTMLElement, place: SetPlace, lie: Lie, eye: Eye, { c, view }: Look) {
  const { x: left, y: top } = place.stage
  for (const [name, at] of [
    ['said', { x: 0, y: BOARD.y, z: BOARD.z }],
    ['her', HERS],
  ] as const) {
    const { z, ...on } = onMapFrom(lie, at)
    const [is, own] = [onStage(c, view, on, z), onSet(place, at, eye)]
    page.style.setProperty(`--${name}-dx`, `${(is.x - own.x - left).toFixed(1)}px`)
    page.style.setProperty(`--${name}-dy`, `${(is.y - own.y - top).toFixed(1)}px`)
  }
  lampAgain()
}
