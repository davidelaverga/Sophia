// What goes over the sky in the room's windows (docs/plans/always-known.md): now and then a star falls, at night, while somebody has it before them;
// one falls for whoever presses the sky; and as a year begins there are fireworks over the town.
import { useEffect } from 'react'
import { nightNow } from '../../../app/night.ts'
import { isNewYear } from '../scene/moon.ts'
import { roomNow } from './world.ts'

const [LEAST, MORE] = [38_000, 60_000]
const FIRST = 7000
const LOOKS = 5000
/** Asked for, they last this long. */
const PARTY = 14_000
const seen = () => document.visibilityState === 'visible' && roomNow()?.scene.seesSky() === true
const falls = () => nightNow() && seen() && roomNow()?.scene.falls()

/** A press on what is only the room, in the upper part of the window: there it is the sky. */
const onSky = ({ target, clientY, button }: PointerEvent): boolean =>
  button === 0 &&
  target instanceof Element &&
  target.matches('.map, .ws, .vw canvas, .room-stage') &&
  clientY < window.innerHeight * 0.66

let asked = 0
/** For whoever looks for them among the commands (set/ModeSwitch.tsx). */
export function parties(): void {
  asked = performance.now() + PARTY
  roomNow()?.scene.parties(true)
  // They are seen from the windows, where the updates are.
  if (!seen()) document.querySelector<HTMLElement>('.view-nav a[href$="/updates"]')?.click()
}

/** Before the section keeps the press for itself. */
const HEARD = { capture: true, passive: true } as const

export function useHeavens(): void {
  useEffect(() => {
    let next = 0
    const again = (after: number) => {
      next = window.setTimeout(() => {
        falls()
        again(LEAST + Math.random() * MORE)
      }, after)
    }
    again(FIRST)
    const press = (e: PointerEvent) => onSky(e) && falls()
    const year = window.setInterval(() => {
      roomNow()?.scene.parties(isNewYear(new Date()) || performance.now() < asked)
    }, LOOKS)
    window.addEventListener('pointerdown', press, HEARD)
    return () => {
      clearTimeout(next)
      clearInterval(year)
      window.removeEventListener('pointerdown', press, HEARD)
    }
  }, [])
}
