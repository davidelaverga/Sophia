// Home is one's own study (docs/plans/studio-room.md, set/desk.ts): one's desk, before the room everybody meets in. What waits
// on the person and what their day has are on the wall before them, Sophia's light is over the desk, and the door beside
// that stands open to the room. What is open is come nearer to; and going into the room is going through the door. Said to
// the page by variables, for where its words stand (next/home/home-room.css).
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { someFigure } from '../figure/kept.ts'
import { figureStudio } from '../figure/studio.ts'
import { onStage, type Camera, type View } from './camera.ts'
import type { Box } from './map-layout.ts'
import { useClear } from './room-view.ts'
import { AT_DESK, beforeDay, DAY, deskIn, DOOR, IN_DOOR, onDesk } from './set/desk.ts'
import { useAtDoor } from './set/door.ts'
import { officeOf, useOffices } from './set/kept-office.ts'
import { onMapFrom, onTable, type Lie } from './set/lie.ts'
import { OWN } from './set/office.ts'
import { HERS, layFor, lookOf, onSet, type Eye, type SetPlace } from './set/place.ts'
import { furnitureFor } from './set/solid.ts'
import { PHONE } from './table.ts'
import type { Look } from './use-camera.ts'
import { lampAgain } from './world/lamp.ts'
import { haveRoom, useWorld } from './world/world.ts'

const WHO = 'home'
/** So much the head goes with the pointer. */
const HEAD = 0.42

/** Nothing of the map is on the desk: how large it would be there. */
const NOTHING: Box = { left: 0, top: 0, right: 900, bottom: 340 }

/** The bar's height: the room is under it, as the Studio's stage is. */
const barOf = (page: Element | null) =>
  page?.querySelector('.places-bar, .vh-top')?.getBoundingClientRect().bottom ?? 64

/** So much of the stage the board takes once what is on it is open, how far down it is then, and which way one looks. */
const READ = { across: 0.8, down: 0.64, middle: 0.4, looks: 0.1 }

const eyeFor = (place: SetPlace, open: boolean, leaves: boolean): Eye =>
  leaves ? IN_DOOR : open ? beforeDay(place, READ) : AT_DESK

/** A board that is less tall than this has less room between one line and the next. */
const TIGHT = 300

/** Where on the page the board, her light and the door are, for one at the desk: the words don't sway with the eye. */
function sayWhere(page: HTMLElement, place: SetPlace) {
  const { day, her, door } = onDesk(place)
  const on = page.querySelector('.vh-page')?.getBoundingClientRect()
  const [left, top] = [on?.left ?? 0, place.stage.y - (on?.top ?? 0)]
  const near = onSet(place, { x: 0, y: DAY.y, z: DAY.z }, beforeDay(place, READ)).metre
  const px = {
    '--full-w': DAY.w * near,
    '--full-h': DAY.h * near,
    '--board-x': day.x + day.w / 2 - left,
    '--board-y': day.y + top,
    '--board-top': day.y + place.stage.y,
    '--page-top': on?.top ?? 0,
    '--board-w': day.w,
    '--board-h': day.h,
    '--her-at-x': her.x - left,
    '--her-at-y': her.y + top,
    '--door-x': door.x + door.w / 2 - left,
    '--door-y': door.y + top,
    '--door-foot': door.y + door.h + top,
  }
  for (const [name, n] of Object.entries(px)) page.style.setProperty(name, `${n.toFixed(1)}px`)
  page.dataset['room'] = ''
  page.toggleAttribute('data-tight', day.h < TIGHT)
  lampAgain()
}

const VARS = [
  '--board-top',
  '--page-top',
  '--full-w',
  '--full-h',
  '--board-x',
  '--board-y',
  '--board-w',
  '--board-h',
  '--her-at-x',
  '--her-at-y',
  '--door-x',
  '--door-y',
  '--door-foot',
]

/** Whether the room is here to be stood in; asked for once it is `wanted`. */
function useHere(wanted: boolean): boolean {
  const [world, furnished] = [useWorld(), useOffices()]
  const [here, setHere] = useState(false)
  useEffect(() => {
    if (!wanted || !world || world === 'none') return undefined
    let live = true
    void furnitureFor(officeOf(OWN))
      .then((all) => {
        if (!live) return
        for (const one of all) world.scene.furnish(one)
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
  }, [world, wanted, furnished])
  return here
}

const LAY = layFor(NOTHING)
const LIE = onTable(LAY)

/** Whether Home is the study here: on a phone, with the room clear, and where it can't be drawn, it is as it was. */
export function useStudy(): boolean {
  const [world, clear] = [useWorld(), useClear()]
  return world !== null && world !== 'none' && !clear && window.innerWidth > PHONE
}

/** Null until the study is here, and where there is none. */
export function useHomeRoom(
  stage: RefObject<HTMLElement | null>,
  view: View | null,
  open: boolean,
): { look: Look | null; sways: (c: Camera, view: View) => void } {
  const [w, h] = [view?.w ?? 0, view?.h ?? 0]
  const [clear, leaves] = [useClear(), useAtDoor()]
  const here = useHere(w > PHONE && !view?.flat && !clear)
  const furnished = useOffices()
  const [bar, setBar] = useState(64)
  useLayoutEffect(() => {
    const is = barOf(stage.current?.closest('[data-next]') ?? null)
    if (Math.abs(is - bar) > 0.5) setBar(is)
  }, [stage, bar, w, h])
  const on = useMemo(() => (here && w > 0 ? deskIn({ x: 0, y: bar, w, h: h - bar }) : null), [here, w, h, bar])
  const there = on !== null
  useEffect(() => {
    if (!there) return
    const is = { room: OWN, office: officeOf(OWN), which: 'wide', lie: LIE, own: false, awake: true } as const
    haveRoom(WHO, { ...is, behind: false })
  }, [there, furnished])
  useLayoutEffect(() => {
    const page = stage.current?.closest<HTMLElement>('[data-next]')
    if (!page || !on) return undefined
    sayWhere(page, on)
    return () => {
      delete page.dataset['room']
      page.removeAttribute('data-tight')
      for (const name of VARS) page.style.removeProperty(name)
    }
  }, [stage, on])
  useLayoutEffect(() => {
    stage.current?.closest('[data-next]')?.toggleAttribute('data-leaves', leaves)
  }, [stage, leaves])
  const look = useMemo(() => {
    if (!on) return null
    const { c, view: seen } = lookOf(on, eyeFor(on, open, leaves), LAY, { w, h })
    return { c, view: { ...seen, ...(seen.pose && { pose: { ...seen.pose, leans: leaves ? 0 : HEAD } }) } }
  }, [on, open, leaves, w, h])
  const sways = useCallback(
    (c: Camera, seen: View) => {
      const page = on && stage.current?.closest<HTMLElement>('[data-next]')?.querySelector<HTMLElement>('.vh-page')
      if (page) sway(page, on, LIE, { c, view: seen })
    },
    [stage, on],
  )
  return { look, sways }
}

/** What is on the board and her light go with the room, whatever way the head or the eye leans. */
function sway(page: HTMLElement, place: SetPlace, lie: Lie, { c, view }: Look) {
  const { x: left, y: top } = place.stage
  for (const [name, at] of [
    ['said', { x: 0, y: DAY.y, z: DAY.z }],
    ['her', HERS],
    ['door', { x: DOOR.x, y: DOOR.y, z: 1 }],
  ] as const) {
    const { z, ...on } = onMapFrom(lie, at)
    const [is, own] = [onStage(c, view, on, z), onSet(place, at, AT_DESK)]
    page.style.setProperty(`--${name}-dx`, `${(is.x - own.x - left).toFixed(1)}px`)
    page.style.setProperty(`--${name}-dy`, `${(is.y - own.y - top).toFixed(1)}px`)
  }
  // And the board as it is seen now, for what is open on it.
  const [from, to] = [-1, 1].map((n) => {
    const { z, ...at } = onMapFrom(lie, { x: (n * DAY.w) / 2, y: DAY.y, z: DAY.z - (n * DAY.h) / 2 })
    return onStage(c, view, at, z)
  })
  if (!from || !to) return lampAgain()
  page.style.setProperty('--open-x', `${((from.x + to.x) / 2).toFixed(1)}px`)
  page.style.setProperty('--open-y', `${((from.y + to.y) / 2).toFixed(1)}px`)
  const near = onSet(place, { x: 0, y: DAY.y, z: DAY.z }, beforeDay(place, READ)).metre
  page.style.setProperty('--open-k', ((to.x - from.x) / (DAY.w * near)).toFixed(4))
  lampAgain()
}
