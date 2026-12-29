// The room as night comes and goes: its light goes down, or comes up, all at once with the page's own colours (app/night.ts), and what
// stands in it is dyed as it does.
import { useEffect, useRef, type RefObject } from 'react'
import { useNight } from '../../../app/night.ts'
import { isTurning } from '../../../app/turn-light.ts'
import { lightAt } from '../scene/hour.ts'
import { paletteOf } from '../scene/palette.ts'
import { roomNow, setWorld, useWorld } from './world.ts'

/** How far into the evening it is, 0…1: what is written on the room goes darker with it (map-tokens.css). */
export const EVENING = '--room-evening'
const TAKES = 900
const eased = (t: number) => t * t * (3 - 2 * t)
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** What stands in it has the colours the page has now. */
function dye(at: Element): void {
  const palette = paletteOf(at)
  const world = roomNow()
  if (!palette || !world) return
  world.scene.dyes(palette)
  setWorld({ ...world, palette })
}

export function useRoomNight(place: RefObject<HTMLElement | null>): void {
  const world = useWorld()
  const night = useNight()
  const scene = world && world !== 'none' ? world.scene : null
  /** As far as it is, for the room that is there now: one that has just come is as it should be at once. */
  const at = useRef<{ of: unknown; is: number }>({ of: null, is: 0 })
  useEffect(() => {
    if (!scene) return undefined
    const to = night ? 1 : 0
    const from = at.current.of === scene ? at.current.is : to
    const goes = at.current.of === scene && from !== to
    const be = (is: number) => {
      at.current = { of: scene, is }
      scene.night(is)
      document.documentElement.style.setProperty(EVENING, lightAt(is).evening.toFixed(2))
    }
    if (goes && place.current) dye(place.current)
    if (!goes || calm() || isTurning()) {
      be(to)
      return undefined
    }
    const began = performance.now()
    let frame = 0
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / TAKES)
      be(from + (to - from) * eased(t))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [scene, night, place])
}
