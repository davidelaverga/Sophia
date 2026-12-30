// Puts the Studio in its room (docs/plans/studio-room.md): reads it, gives it to the world, and says where on the page it is as
// the stage changes. Until it is read, and wherever there is no world to draw, the Studio is as it was.
import { useEffect, useRef } from 'react'
import { isClear, onRoomView, pulledTo } from '../room-view.ts'
import { haveRoom, roomNow, useWorld } from '../world/world.ts'
import { lookFrom, looking } from './look.ts'
import { onTable } from './lie.ts'
import { setSet, useSetPlace } from './now.ts'
import { OWN } from './office.ts'
import { layFor, placeIn, underTable, type SetPlace } from './place.ts'
import { officeOf, roomHere, useOffices } from './kept-office.ts'
import { nightNow } from '../../../app/night.ts'
import { neededFor } from './office.ts'
import { dayAgain, furnitureFor } from './solid.ts'
import type { Box } from '../map-layout.ts'
import './set.css'

const STAGE = '.room-stage'

function measured(el: Element): SetPlace | null {
  const { left, top, width, height } = el.getBoundingClientRect()
  return width > 0 && height > 0 ? placeIn({ x: left, y: top, w: width, h: height }) : null
}

/** What the Studio's stage says of itself: who is in it, and whether video, or the design being made, stands on it. */
const statesOf = (el: Element) => ({
  awake: el.hasAttribute('data-live'),
  behind: el.getAttribute('data-mode') !== 'light' || el.querySelector(':scope > .vt-root') !== null,
})

/** By its picture, from Home. */
const cameBy = () => document.querySelector('.hb-goes-in') !== null

/** Told to the page: what lies on the stage goes round it (set.css). */
const AIR = 20
function say(el: Element, place: SetPlace | null): void {
  if (!(el instanceof HTMLElement)) return
  if (!place) {
    el.removeAttribute('data-set')
    el.style.removeProperty('--set-under')
    return
  }
  el.dataset.set = place.which
  el.style.setProperty('--set-under', `${(underTable(place) + AIR).toFixed(1)}px`)
}

/** Office or clear, as the person has it, or as far as their hand has pulled it (room-view.ts). */
function bared(el: Element, how: 'goes' | 'is'): void {
  const [held, clear] = [pulledTo(), isClear()]
  el.toggleAttribute('data-clear', clear)
  roomNow()?.scene.bares(held ?? (clear ? 1 : 0), held === null ? how : 'is')
}

/** Come in by its picture, that is of it as they have it (seat.ts): it is so from the beginning. */
function asSaid(el: Element): () => void {
  bared(el, 'is')
  return onRoomView(() => bared(el, 'goes'))
}

interface Follows {
  /** What is on the table is another model, and lies otherwise on it: the room stays. */
  again: () => void
  stop: () => void
}

/** So often it is seen whether the sun has gone on: in that time it goes less than anyone sees (sun.ts). At night there is none. */
const SUN_EACH = 120_000
function sunGoesOn() {
  if (nightNow()) return
  for (const building of neededFor(officeOf(roomHere())))
    void dayAgain(building).then((day) => day && roomNow()?.scene.suns(day))
}

/** Follows the stage until told to stop; what it is seen as is asked for as it is needed, and shown once it is here. */
function follow(el: Element, box: () => Box): Follows {
  let live = true
  const look = () => {
    const [room, office] = [roomHere(), officeOf(roomHere())]
    void furnitureFor(office)
      .then((all) => {
        const [scene, is] = [roomNow()?.scene, measured(el)]
        if (!live || !scene || !is) return
        for (const one of all) scene.furnish(one)
        const lay = layFor(box())
        haveRoom(STAGE, {
          room,
          office,
          which: is.which,
          lie: onTable(lay),
          own: true,
          seen: cameBy(),
          ...statesOf(el),
        })
        setSet(is)
        say(el, is)
        if (el instanceof HTMLElement) {
          // What is written on the table is in ink or in chalk, by what the table is of (figure/gathered.css).
          el.dataset.wood = office.table
          lookFrom(el, is, lay)
        }
      })
      .catch(() => undefined)
  }
  look()
  sunGoesOn()
  const sun = setInterval(sunGoesOn, SUN_EACH)
  const still = el instanceof HTMLElement ? looking(el) : null
  const views = asSaid(el)
  const sizes = new ResizeObserver(look)
  sizes.observe(el)
  sizes.observe(document.body)
  const states = new MutationObserver(look)
  states.observe(el, { attributes: true, attributeFilter: ['data-live', 'data-mode'], childList: true })
  const stop = () => {
    live = false
    clearInterval(sun)
    sizes.disconnect()
    states.disconnect()
    still?.()
    views()
    el.removeAttribute('data-clear')
    setSet(null)
    say(el, null)
    haveRoom(STAGE, null)
  }
  return { again: look, stop }
}

/** The room while this is the Studio, with what is in `box` on its table. */
export function useSet(on: boolean, box: Box): SetPlace | null {
  const world = useWorld()
  const place = useSetPlace()
  const latest = useRef(box)
  const follows = useRef<Follows | null>(null)
  useEffect(() => {
    latest.current = box
  })
  useEffect(() => {
    const el = on && world && world !== 'none' ? document.querySelector(STAGE) : null
    if (!el) return undefined
    const { again, stop } = follow(el, () => latest.current)
    follows.current = { again, stop }
    return () => {
      follows.current = null
      stop()
    }
  }, [on, world])
  const furnished = useOffices()
  useEffect(() => follows.current?.again(), [box, furnished])
  return on ? place : null
}

/** Asks for the room before it is needed, once the page has nothing better to do; not where data is spared. */
const IDLE = 2600
export function useSetAhead(on: boolean): void {
  useEffect(() => {
    if (!on || window.matchMedia('(prefers-reduced-data: reduce)').matches) return undefined
    const timer = setTimeout(() => {
      furnitureFor(officeOf(roomHere() || OWN)).catch(() => undefined)
    }, IDLE)
    return () => clearTimeout(timer)
  }, [on])
}
