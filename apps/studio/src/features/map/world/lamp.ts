// Where Sophia's light is on the page (docs/plans/project-map.md): each section keeps a place for it, and there is one light,
// so when a person goes from one to the next it is seen to go there too. The page having scrolled or been given another
// size, it is simply where its place is now. The room draws it (scene/); the place itself is empty.
import { useEffect } from 'react'
import { roomNow, useWorld } from './world.ts'
import type { Lamp } from '../scene/scene.ts'

let place: HTMLElement | null = null
/** How long the light waits for the next section's place before it goes out, in ms. */
const WAITS = 900
let out: ReturnType<typeof setTimeout> | undefined

/** The Studio's own light is as wide as its stage, and says where on it she is and how far she reaches (light/shape.ts): her
 * orb there is 0.6 of that across (app/theme.css), and the room's stands just inside it. */
const OF_STAGE = 0.29

/** Her orb swells by this much at her loudest (light/shape.ts): so much of it is so loud. */
const SWELLS = 0.24
const loudOf = (by: number) => Math.min(1, Math.max(0, (by - 1) / SWELLS))

function lampAt(el: HTMLElement): Lamp | null {
  const { left, top, width, height } = el.getBoundingClientRect()
  // Come nearer to in the Studio, its box is larger than it says (set/look.ts).
  const grown = width / (el.offsetWidth || width)
  // Stood back for something else on its stage, it isn't there (next/studio/studio-room.css).
  if (width === 0 || getComputedStyle(el).visibility === 'hidden') return null
  const [x, y, r, by] = ['--lx', '--ly', '--lr', '--ls'].map((name) => parseFloat(el.style.getPropertyValue(name)))
  if (x && y && r)
    return {
      x: left + x * grown,
      y: top + y * grown,
      r: r * grown * OF_STAGE * Math.min(1.2, by || 1),
      loud: loudOf(by || 1),
    }
  // The Studio's says so a moment after it is there: until then it is only its stage, and she is nowhere on it yet.
  if (el.matches('.light')) return null
  return { x: left + width / 2, y: top + height / 2, r: Math.min(width, height) / 2 }
}

/** Its place moved without a word of it: it is there. */
export function lampAgain(): void {
  if (place) roomNow()?.scene.lamp(lampAt(place), 'is')
}

function hold(el: HTMLElement): () => void {
  clearTimeout(out)
  place = el
  roomNow()?.scene.lamp(lampAt(el), 'goes')
  const again = () => {
    if (place === el) roomNow()?.scene.lamp(lampAt(el), 'is')
  }
  const says = new MutationObserver(again)
  says.observe(el, { attributes: true, attributeFilter: ['style'] })
  if (el.parentElement) says.observe(el.parentElement, { childList: true })
  const sizes = new ResizeObserver(again)
  sizes.observe(el)
  sizes.observe(document.body)
  window.addEventListener('scroll', again, { passive: true })
  window.addEventListener('resize', again)
  return () => {
    says.disconnect()
    sizes.disconnect()
    window.removeEventListener('scroll', again)
    window.removeEventListener('resize', again)
    if (place !== el) return
    place = null
    out = setTimeout(() => {
      if (place === null) roomNow()?.scene.lamp(null, 'goes')
    }, WAITS)
  }
}

/** Her light is where this is on the page, while the section that has it is. `on` is false while it is out of sight. */
export function useLampOf(selector: string, on = true): void {
  const world = useWorld()
  useEffect(() => {
    if (!on || !world || world === 'none') return undefined
    const el = document.querySelector<HTMLElement>(selector)
    return el ? hold(el) : undefined
  }, [world, selector, on])
}
