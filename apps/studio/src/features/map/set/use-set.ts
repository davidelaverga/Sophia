// Puts the Studio in its set (docs/plans/studio-room.md): reads its pictures, gives them to the room, and says where on the
// page it is as the stage changes. Until they are read, and wherever there is no room to draw, the Studio is as it was.
import { useEffect } from 'react'
import { roomNow, useWorld } from '../world/world.ts'
import { lookFrom, looking } from './look.ts'
import { setSet, useSetPlace } from './now.ts'
import { placeIn, underTable, type SetPlace } from './place.ts'
import { platesOf } from './plates.ts'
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

/** Follows the stage until told to stop; what it is seen as is asked for as it is needed, and shown once it is here. */
function follow(el: Element): () => void {
  let live = true
  const look = () => {
    const place = measured(el)
    if (!place) return
    void platesOf(place.which)
      .then((plates) => {
        const scene = roomNow()?.scene
        // The stage may have changed while they were read: what is shown is what it is now.
        const is = measured(el)
        if (!live || !scene || is?.which !== place.which) return
        scene.furnish(place.which, plates)
        scene.hall({ place: is, ...statesOf(el) })
        setSet(is)
        say(el, is)
        if (el instanceof HTMLElement) lookFrom(el, is)
      })
      .catch(() => undefined)
  }
  look()
  const stop = el instanceof HTMLElement ? looking(el) : null
  const sizes = new ResizeObserver(look)
  sizes.observe(el)
  sizes.observe(document.body)
  const states = new MutationObserver(look)
  states.observe(el, { attributes: true, attributeFilter: ['data-live', 'data-mode'], childList: true })
  return () => {
    live = false
    sizes.disconnect()
    states.disconnect()
    stop?.()
    setSet(null)
    say(el, null)
    roomNow()?.scene.hall(null)
  }
}

/** The set while this is the Studio. */
export function useSet(on: boolean): SetPlace | null {
  const world = useWorld()
  const place = useSetPlace()
  useEffect(() => {
    const el = on && world && world !== 'none' ? document.querySelector(STAGE) : null
    return el ? follow(el) : undefined
  }, [on, world])
  return on ? place : null
}

/** Asks for the set before it is needed, once the page has nothing better to do; not where data is spared. */
const IDLE = 2600
export function useSetAhead(on: boolean): void {
  useEffect(() => {
    if (!on || window.matchMedia('(prefers-reduced-data: reduce)').matches) return undefined
    const timer = setTimeout(() => {
      const { which } = placeIn({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight })
      platesOf(which).catch(() => undefined)
    }, IDLE)
    return () => clearTimeout(timer)
  }, [on])
}
